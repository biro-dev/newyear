import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

import { getTerrainY, getCompanionSlot } from '/terrain.js';
import { createWorld } from '/world.js';
import {
  buildChibiAsta3D,
  buildDemonSlayerSword,
  buildCompanion3D,
} from '/asta.js';

/**
 * Post-OutputPass Makoto Shinkai cinematic color grade operating strictly in sRGB [0..1] space:
 * - Deep midnight-indigo shadow cool tint (multiplicative: preserves obsidian blacks)
 * - Subtle twilight-lavender midtone atmosphere
 * - Warm golden-amber highlight split-tone
 * - Gentle filmic S-curve + anti-banding dither + soft radial vignette
 */
const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignetteStrength: { value: 0.26 },
    uSplitAmount: { value: 0.12 },
    uContrast: { value: 1.055 },
    uHighlightTint: { value: new THREE.Color(0xffe1a6) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignetteStrength;
    uniform float uSplitAmount;
    uniform float uContrast;
    uniform vec3 uHighlightTint;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = clamp(texel.rgb, 0.0, 1.0);

      // Gentle filmic S-curve preserving dark hill texture & luminous star cores
      vec3 scurve = col * col * (3.0 - 2.0 * col);
      col = mix(col, scurve, 0.14);
      col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = smoothstep(0.45, 0.02, luma);
      float midMask = smoothstep(0.08, 0.36, luma) * smoothstep(0.74, 0.36, luma);
      float highlightMask = smoothstep(0.56, 0.96, luma);

      // Makoto Shinkai cool-indigo shadows (multiplicative so black sky never lifts)
      vec3 shadowMult = mix(vec3(1.0), vec3(0.88, 0.94, 1.13), shadowMask * uSplitAmount * 2.15);
      col *= shadowMult;

      // Subtle twilight periwinkle-indigo midtone sheen
      col *= mix(vec3(1.0), vec3(0.98, 0.99, 1.04), midMask * uSplitAmount * 1.1);

      // Warm golden-amber highlight split-tone for castle lights, lantern & fireworks
      vec3 warmHighlight = col * vec3(1.055, 1.01, 0.915) + uHighlightTint * 0.03;
      col = mix(col, warmHighlight, highlightMask * uSplitAmount * 1.45);

      // Clean saturation polish
      float satLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(satLuma), col, 1.06);

      // Soft cinematic radial vignette (keeps upper-left crescent moon crisp)
      vec2 centered = (vUv - 0.5) * vec2(1.10, 1.0);
      float distSq = dot(centered, centered);
      float vignette = 1.0 - smoothstep(0.30, 0.98, distSq) * uVignetteStrength;
      col *= vignette;

      // Ultra-subtle triangular dither to prevent 8-bit sky gradient banding
      float dither = (hash12(gl_FragCoord.xy) - 0.5) * (1.2 / 255.0);
      col += dither;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};

// Wider Makoto Shinkai hero framing: ~60% starry sky + ~40% valley & hillside
// (Crescent moon upper-left, Clover Kingdom castle mid-left, Chibi Asta lower-right, full oak canopy right)
const HERO_CAMERA_FOV = 48;
const HERO_CAMERA_POS = new THREE.Vector3(0.34, 2.18, 9.5);
const HERO_CONTROLS_TARGET = new THREE.Vector3(-0.35, 2.72, -4.5);

// Bulletproof OrbitControls + terrain clearance bounds (verified across full 360° orbit shell)
const CAMERA_MIN_DISTANCE = 2.6;
const CAMERA_MAX_DISTANCE = 16.5;
const CAMERA_MIN_POLAR = 0.24 * Math.PI;
const CAMERA_MAX_POLAR = 0.54 * Math.PI;
const CAMERA_TERRAIN_CLEARANCE = 0.88;
const CAMERA_SIGHTLINE_CLEARANCE = 0.45;

function getPortraitFactor(aspect) {
  return THREE.MathUtils.clamp((1.05 - aspect) / 0.6, 0, 1);
}

function getResponsiveHeroFov(aspect) {
  return HERO_CAMERA_FOV + getPortraitFactor(aspect) * 18;
}

function getResponsiveHeroPos(aspect) {
  const p = getPortraitFactor(aspect);
  return new THREE.Vector3(
    HERO_CAMERA_POS.x,
    HERO_CAMERA_POS.y + p * 0.48,
    HERO_CAMERA_POS.z + p * 3.1
  );
}

function getResponsiveMaxDistance(aspect) {
  return CAMERA_MAX_DISTANCE + getPortraitFactor(aspect) * 4.5;
}

const TRAIL_STEPS = 4; // 4-point parabolic curved spark ribbon per firework spark (3 segments)
const TRAIL_SAMPLE_INTERVAL = 0.032;

const FIREWORK_PALETTES = [
  [0xffd66b, 0xff9838, 0xfff5cc], // Brocade champagne gold & warm amber
  [0xff6ea8, 0xffcf70, 0xffd6e9], // Sakura rose & warm gold
  [0x60dcff, 0x9cb8ff, 0xe8f9ff], // Starlight cyan & periwinkle
  [0x66f2ad, 0xfff09e, 0xd4ffeb], // Clover emerald & champagne
  [0xc782ff, 0xff88c4, 0xf2e0ff], // Twilight amethyst & blossom
  [0xff8e4f, 0xffe26a, 0xffe4c7], // Lantern tangerine & gold
];

function createGlowSpriteTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2
  );
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(225, 240, 255, 0.85)');
  grad.addColorStop(0.54, 'rgba(135, 182, 255, 0.24)');
  grad.addColorStop(1.0, 'rgba(80, 130, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRingShockwaveTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, half * 0.48, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.55, 'rgba(255, 248, 225, 0.45)');
  grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(0.90, 'rgba(255, 232, 190, 0.32)');
  grad.addColorStop(1.0, 'rgba(255, 210, 160, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSparkPointsMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      uniform float uPixelRatio;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mvPosition.z);
        gl_PointSize = clamp(aSize * uPixelRatio * (210.0 / dist), 2.2, 26.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d2 = dot(uv, uv);
        if (d2 > 0.25) discard;

        float core = exp(-d2 * 48.0);
        float halo = exp(-d2 * 11.5) * 0.62;
        vec3 hotCore = mix(vColor, vec3(2.3, 2.25, 2.1), 0.52);
        vec3 rgb = vColor * halo + hotCore * core;
        float alpha = clamp((core + halo) * vAlpha, 0.0, 1.0);
        gl_FragColor = vec4(rgb * vAlpha, alpha);
      }
    `,
  });
}

function enableGroupShadows(group, excludeObjects = []) {
  const excluded = new Set(excludeObjects.filter(Boolean));
  group.traverse((obj) => {
    if (!obj.isMesh) return;
    if (excluded.has(obj) || obj.userData?.noShadow || obj.userData?.isLightPool) {
      obj.castShadow = false;
      return;
    }
    const mat = obj.material;
    const isTransparentDecal =
      mat &&
      !Array.isArray(mat) &&
      (mat.blending === THREE.AdditiveBlending ||
        (mat.transparent && typeof mat.opacity === 'number' && mat.opacity < 0.65));
    if (isTransparentDecal) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      return;
    }
    obj.castShadow = true;
    obj.receiveShadow = true;
  });
}

function findJarStarTarget(group) {
  const ud = group.userData || {};
  if (ud.starCore) return ud.starCore;
  if (ud.starMesh) return ud.starMesh;
  if (ud.innerStar) return ud.innerStar;
  if (ud.star) return ud.star;
  let found = null;
  group.traverse((child) => {
    if (found || child === group) return;
    const name = (child.name || '').toLowerCase();
    if (name.includes('star') || name.includes('core')) {
      found = child;
    }
  });
  return found;
}

function buildTailAnimationData(tails) {
  if (!Array.isArray(tails)) return [];
  const defaultTailRx = [0.24, 0.30];
  return tails
    .map((tail, idx) => {
      if (!tail) return null;
      const initX = tail.rotation.x;
      const baseRx =
        initX >= 0.14 && initX <= 0.55 ? initX : defaultTailRx[idx] ?? 0.27;
      tail.rotation.x = baseRx;
      return {
        mesh: tail,
        baseRx,
        baseRy: tail.rotation.y,
        baseRz: tail.rotation.z,
        phase: idx * 1.15,
      };
    })
    .filter(Boolean);
}

export class HillScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = {
      onHover: typeof callbacks.onHover === 'function' ? callbacks.onHover : null,
      onSelect: typeof callbacks.onSelect === 'function' ? callbacks.onSelect : null,
      onStatus: typeof callbacks.onStatus === 'function' ? callbacks.onStatus : null,
    };

    this.THREE = THREE;
    this.disposed = false;
    this.rafId = 0;

    this.clock = new THREE.Clock();
    this.elapsed = 0;

    this.sharedUniforms = {
      uTime: { value: 0 },
      time: { value: 0 },
      uWindStrength: { value: 1.0 },
    };

    this.messages = [];
    this.companionMap = new Map();
    this.hoveredId = null;

    this.fireworksActive = false;
    this.fireworkLaunchCooldown = 0;
    this.rockets = [];
    this.bursts = [];
    this.fireworkLights = [];

    this.shootingStars = [];
    this.nextShootingStarIn = 1.8;

    // Camera drift & pointer interaction state
    this.idleDriftEnabled = true;
    this.userInteracting = false;
    this.interactionCooldown = 0;
    this._prevDriftX = 0;
    this._prevDriftY = 0;
    this._lastCamPos = new THREE.Vector3();

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.pointerDownInfo = null;
    this.isPointerDragging = false;

    this._glowTexture = createGlowSpriteTexture();
    this._shockwaveTexture = createRingShockwaveTexture();

    try {
      this._initRendererAndScene();
      this._initLighting();
      this._initPostProcessing();
      this._initWorldAndCharacters();
      this._alignMoonlightToWorld();
      this._initFireworkLights();
      this._initEvents();

      this._lastCamPos.copy(this.camera.position);

      // Debug / visual verification hook
      window.__hillScene = this;

      this.callbacks.onStatus?.('ready');
      this._animate();
    } catch (err) {
      console.error('[HillScene] Initialization failed:', err);
      this.callbacks.onStatus?.('WebGL could not initialize on this device.');
    }
  }

  _getSize() {
    const width = Math.max(1, this.container?.clientWidth || window.innerWidth || 1280);
    const height = Math.max(1, this.container?.clientHeight || window.innerHeight || 720);
    return { width, height };
  }

  _initRendererAndScene() {
    const { width, height } = this._getSize();
    const aspect = width / height;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060d20);
    // Exponential twilight fog for valley & mountain aerial perspective
    this.scene.fog = new THREE.FogExp2(0x0c1736, 0.0092);

    this.camera = new THREE.PerspectiveCamera(getResponsiveHeroFov(aspect), aspect, 0.1, 400);
    this.camera.position.copy(getResponsiveHeroPos(aspect));

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(HERO_CONTROLS_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.screenSpacePanning = false;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: null,
    };
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };
    this.controls.rotateSpeed = 0.62;
    this.controls.zoomSpeed = 0.82;
    this.controls.minDistance = CAMERA_MIN_DISTANCE;
    this.controls.maxDistance = getResponsiveMaxDistance(aspect);
    this.controls.minPolarAngle = CAMERA_MIN_POLAR;
    this.controls.maxPolarAngle = CAMERA_MAX_POLAR;
    this.controls.update();
    this._enforceCameraBounds();

    this._onControlsStart = () => {
      this.userInteracting = true;
      this.interactionCooldown = 2.4;
    };
    this._onControlsEnd = () => {
      this.userInteracting = false;
      this.interactionCooldown = 2.4;
    };
    this.controls.addEventListener('start', this._onControlsStart);
    this.controls.addEventListener('end', this._onControlsEnd);
  }

  _initLighting() {
    // Deep indigo sky / nocturnal moss ground hemisphere fill (luminous shadows, never flat)
    this.hemiLight = new THREE.HemisphereLight(0x7aa4ea, 0x162436, 0.92);
    this.scene.add(this.hemiLight);

    // Shadow-casting cool silver-blue lunar key light from upper-left
    this.moonLight = new THREE.DirectionalLight(0xbcd8ff, 1.18);
    this.moonLight.position.set(-15, 24, 10);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(2048, 2048);
    this.moonLight.shadow.camera.near = 4;
    this.moonLight.shadow.camera.far = 75;
    const shadowHalf = 14;
    this.moonLight.shadow.camera.left = -shadowHalf;
    this.moonLight.shadow.camera.right = shadowHalf;
    this.moonLight.shadow.camera.top = shadowHalf;
    this.moonLight.shadow.camera.bottom = -shadowHalf;
    this.moonLight.shadow.bias = -0.0004;
    this.moonLight.shadow.normalBias = 0.022;
    this.moonLight.shadow.radius = 3.0;
    this.scene.add(this.moonLight);

    // Makoto Shinkai silver-blue crescent moon rim light (sculpts hair, capelet, sword bevels, rocks & oak)
    this.rimLight = new THREE.DirectionalLight(0x9ec5ff, 1.48);
    this.rimLight.position.set(-17, 19, -28);
    this.scene.add(this.rimLight);
  }

  _alignMoonlightToWorld() {
    const moonPos = this.world?.moonPos;
    if (
      moonPos &&
      typeof moonPos.x === 'number' &&
      typeof moonPos.y === 'number' &&
      typeof moonPos.z === 'number'
    ) {
      const dir = new THREE.Vector3(moonPos.x, moonPos.y, moonPos.z).normalize();
      // Aim silver-blue rim light straight from the crescent moon in the upper-left sky
      this.rimLight.position.set(
        dir.x * 38,
        Math.max(14, dir.y * 44),
        dir.z * 38
      );
      // Harmonize shadow-casting key light azimuth on the same upper-left lunar side
      this.moonLight.position.set(
        THREE.MathUtils.clamp(dir.x * 36, -24, -10),
        24,
        10
      );
    }
    this.lanternLight =
      this.world?.lanternLight || this.world?.warmPostLight || null;
  }

  _initPostProcessing() {
    const { width, height } = this._getSize();

    // Three.js r170 EffectComposer defaults cleanly to HalfFloat HDR across GPUs/ANGLE
    this.composer = new EffectComposer(this.renderer);

    // 1) Scene render pass (linear HDR)
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    // 2) Selective high-threshold HDR bloom: blooms moon, bright stars, castle windows,
    //    lantern core & fireworks — NEVER blows out Asta's warm ash-silver hair!
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.36,
      0.48,
      0.94
    );
    this.composer.addPass(this.bloomPass);

    // 3) ACESFilmic tone-mapping & Linear -> sRGB conversion
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // 4) Makoto Shinkai cinematic color grade AFTER OutputPass (strictly sRGB [0..1])
    this.gradePass = new ShaderPass(CinematicGradeShader);
    this.composer.addPass(this.gradePass);

    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
  }

  _initWorldAndCharacters() {
    // 1) World environment (sky, clouds, moon, stars, terrain, valley lake, meadow, oak, lantern, castle)
    this.world = createWorld(this.scene, this.sharedUniforms);

    // 2) Chibi Asta seated on the hillside gazing toward Clover Kingdom castle & crescent moon
    this.asta = buildChibiAsta3D();
    const astaX = 1.55;
    const astaZ = 0.45;
    this.astaBaseY = getTerrainY(astaX, astaZ) + 0.04;
    this.asta.position.set(astaX, this.astaBaseY, astaZ);
    this.asta.rotation.set(0, 0.34, 0);
    enableGroupShadows(this.asta);
    this.scene.add(this.asta);

    // Cache Asta's head & headband tail base orientations for subtle idle motion
    const headGroup = this.asta.userData?.headGroup || null;
    this.astaHeadGroup = headGroup;
    this.astaHeadBaseRot = headGroup ? headGroup.rotation.clone() : new THREE.Euler();
    this.astaTailData = buildTailAnimationData(this.asta.userData?.headbandTails);

    // 3) Demon-Slayer Broadsword resting diagonally on the grass beside Asta
    this.sword = buildDemonSlayerSword();
    const swordX = 2.42;
    const swordZ = 0.7;
    this.sword.position.set(swordX, getTerrainY(swordX, swordZ) + 0.08, swordZ);
    this.sword.rotation.set(0.1, -0.78, -0.14);
    enableGroupShadows(this.sword);
    this.scene.add(this.sword);

    // 4) Containers for keepsake companions, shooting stars, and fireworks
    this.companionsGroup = new THREE.Group();
    this.companionsGroup.name = 'CompanionsGroup';
    this.scene.add(this.companionsGroup);

    this.skyFxGroup = new THREE.Group();
    this.skyFxGroup.name = 'SkyEffectsGroup';
    this.scene.add(this.skyFxGroup);
  }

  _initFireworkLights() {
    // Pre-allocate 3 pooled PointLights so firework bursts illuminate the scene with zero shader hitches
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffd66b, 0, 72, 1.35);
      light.position.set(0, 14, -30);
      this.scene.add(light);
      this.fireworkLights.push({ light, intensity: 0 });
    }
  }

  _initEvents() {
    const dom = this.renderer.domElement;

    this._onResize = () => this.resize();
    this._onPointerDown = (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.pointerDownInfo = {
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
        pointerId: e.pointerId,
      };
      this.isPointerDragging = false;
    };

    this._onPointerMove = (e) => {
      if (this.pointerDownInfo) {
        const dist = Math.hypot(
          e.clientX - this.pointerDownInfo.x,
          e.clientY - this.pointerDownInfo.y
        );
        if (dist >= 6) {
          this.isPointerDragging = true;
        }
      }

      if (this.isPointerDragging) {
        if (this.hoveredId !== null) {
          this.hoveredId = null;
          dom.style.cursor = '';
          this.callbacks.onHover?.(null, e.clientX, e.clientY);
        }
        return;
      }

      const hit = this._raycastCompanion(e.clientX, e.clientY);
      const nextId = hit ? hit.message.id : null;
      const changed = nextId !== this.hoveredId;
      this.hoveredId = nextId;
      dom.style.cursor = hit ? 'pointer' : '';

      if (hit) {
        this.callbacks.onHover?.(hit.message, e.clientX, e.clientY);
      } else if (changed) {
        this.callbacks.onHover?.(null, e.clientX, e.clientY);
      }
    };

    this._onPointerUp = (e) => {
      if (!this.pointerDownInfo) return;
      const down = this.pointerDownInfo;
      this.pointerDownInfo = null;

      const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const wasDragging = this.isPointerDragging || dist >= 6;
      this.isPointerDragging = false;

      if (!wasDragging && (e.button === 0 || e.pointerType !== 'mouse')) {
        const hit = this._raycastCompanion(e.clientX, e.clientY);
        if (hit) {
          this.callbacks.onSelect?.(hit.message);
        }
      }
    };

    this._onPointerLeave = () => {
      this.pointerDownInfo = null;
      this.isPointerDragging = false;
      if (this.hoveredId !== null) {
        this.hoveredId = null;
        dom.style.cursor = '';
        this.callbacks.onHover?.(null, 0, 0);
      }
    };

    window.addEventListener('resize', this._onResize);
    dom.addEventListener('pointerdown', this._onPointerDown);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('pointerup', this._onPointerUp);
    dom.addEventListener('pointerleave', this._onPointerLeave);

    if (typeof ResizeObserver !== 'undefined' && this.container) {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.container);
    }
  }

  resize() {
    if (this.disposed) return;
    const { width, height } = this._getSize();
    const aspect = width / height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.camera.fov = getResponsiveHeroFov(aspect);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    if (this.controls) {
      this.controls.maxDistance = getResponsiveMaxDistance(aspect);
    }
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);

    for (const b of this.bursts) {
      if (b.points?.material?.uniforms?.uPixelRatio) {
        b.points.material.uniforms.uPixelRatio.value = dpr;
      }
    }
  }

  /**
   * Syncs 3D keepsake companions on the hill with the current public messages list.
   * @param {Array<{id: string, authorName: string, markerType: string, color?: string, markerColor?: string, createdAt?: string}>} messages
   * @param {string|null} animateNewId
   */
  syncMessages(messages, animateNewId = null) {
    const list = Array.isArray(messages) ? messages : [];
    this.messages = list;

    const incomingIds = new Set(list.map((m) => m.id));

    // Detach deleted keepsakes cleanly without disposing potentially cached module textures
    for (const [id, entry] of this.companionMap.entries()) {
      if (!incomingIds.has(id)) {
        this.companionsGroup.remove(entry.group);
        this.companionMap.delete(id);
        if (this.hoveredId === id) {
          this.hoveredId = null;
          this.renderer.domElement.style.cursor = '';
          this.callbacks.onHover?.(null, 0, 0);
        }
      }
    }

    list.forEach((msg, index) => {
      const slot = getCompanionSlot(index);
      const slotX = slot.x;
      const slotZ = slot.z;
      const slotY = typeof slot.y === 'number' ? slot.y : getTerrainY(slotX, slotZ);
      const colorHex = msg.color || msg.markerColor || '#f5c451';
      const existing = this.companionMap.get(msg.id);

      // Orient gently toward the Clover Kingdom castle & moonlit valley
      const targetX = -9.5;
      const targetZ = -25.0;
      const organicOffset = (((index * 0.6180339) % 1) - 0.5) * 0.24;
      const baseYaw = Math.atan2(-(targetX - slotX), -(targetZ - slotZ)) + organicOffset;

      if (
        existing &&
        existing.markerType === msg.markerType &&
        existing.color === colorHex
      ) {
        existing.message = msg;
        existing.slotIndex = index;
        existing.basePos.set(slotX, slotY, slotZ);
        existing.baseYaw = baseYaw;
        existing.group.position.copy(existing.basePos);
        existing.group.rotation.y = baseYaw;
        return;
      }

      if (existing) {
        this.companionsGroup.remove(existing.group);
        this.companionMap.delete(msg.id);
      }

      const group = buildCompanion3D(msg.markerType, colorHex);
      group.position.set(slotX, slotY, slotZ);
      group.rotation.set(0, baseYaw, 0);

      const baseScale = group.scale.clone();
      const hoverRing = group.userData?.hoverRing || null;
      enableGroupShadows(group, [hoverRing]);

      let hoverRingBaseOpacity = 0.85;
      if (hoverRing) {
        hoverRing.userData.isHoverRing = true;
        if (hoverRing.material) {
          hoverRing.material.transparent = true;
          hoverRingBaseOpacity = Math.max(0.55, hoverRing.material.opacity || 0.85);
          hoverRing.material.opacity = 0;
          hoverRing.material.depthWrite = false;
        }
        hoverRing.visible = false;
      }

      group.userData.companionId = msg.id;
      group.traverse((child) => {
        child.userData.companionId = msg.id;
      });

      const floatBob =
        Boolean(group.userData?.floatBob) || msg.markerType === 'lantern';
      const floatTarget =
        group.userData?.lanternBody ||
        group.userData?.floatTarget ||
        group.userData?.bodyGroup ||
        null;
      const floatTargetBaseY = floatTarget ? floatTarget.position.y : 0;

      const starTarget =
        msg.markerType === 'jar' ? findJarStarTarget(group) : null;
      const starBaseY = starTarget ? starTarget.position.y : 0;

      const shouldAnimatePop = Boolean(animateNewId && msg.id === animateNewId);
      if (shouldAnimatePop) {
        group.scale.setScalar(0.001);
      }

      this.companionsGroup.add(group);

      this.companionMap.set(msg.id, {
        id: msg.id,
        message: msg,
        markerType: msg.markerType,
        color: colorHex,
        slotIndex: index,
        group,
        basePos: new THREE.Vector3(slotX, slotY, slotZ),
        baseScale,
        baseYaw,
        phase: index * 1.37 + 0.4,
        hoverRing,
        hoverRingBaseOpacity,
        hoverAmount: 0,
        floatBob,
        floatTarget,
        floatTargetBaseY,
        starTarget,
        starBaseY,
        popProgress: shouldAnimatePop ? 0 : 1,
        isPopping: shouldAnimatePop,
      });
    });
  }

  /**
   * Enables or disables continuous midnight multi-stage fireworks over the valley & lake.
   * @param {boolean} active
   */
  setFireworksActive(active) {
    const next = Boolean(active);
    if (next === this.fireworksActive) return;
    this.fireworksActive = next;

    if (next) {
      // Immediate dramatic multi-burst celebration opening (kept clear of upper-left crescent moon)
      this._spawnFireworkBurst(
        new THREE.Vector3(-2.8, 12.0, -31.5),
        FIREWORK_PALETTES[0],
        'willow'
      );
      this._spawnFireworkBurst(
        new THREE.Vector3(7.4, 13.0, -28.5),
        FIREWORK_PALETTES[1],
        'doubleRing'
      );
      this._spawnFireworkRocket(-10.5, -33.5, 9.6, 0.34);
      this._spawnFireworkRocket(2.2, -35.0, 14.2, 0.56);
      this.fireworkLaunchCooldown = 0.62;
    }
  }

  /**
   * Computes minimum safe camera Y at (cx, cz) so neither the camera nor its near-clipping plane
   * nor its sightline toward controls.target can dip below or clip through the hillside mesh.
   */
  _getMinCameraY(cx, cz, tx, ty, tz) {
    let maxLocalGroundY = getTerrainY(cx, cz);

    // 8-point inner safety ring (r = 0.65m) guards the camera body & near plane on steep slopes
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const gy = getTerrainY(cx + Math.cos(a) * 0.65, cz + Math.sin(a) * 0.65);
      if (gy > maxLocalGroundY) maxLocalGroundY = gy;
    }

    // 4-point diagonal outer ring (r = 1.15m) prevents clipping steep approaching crests
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const gy = getTerrainY(cx + Math.cos(a) * 1.15, cz + Math.sin(a) * 1.15);
      if (gy > maxLocalGroundY) maxLocalGroundY = gy;
    }

    // Forward look-direction samples ahead of the camera near plane
    const dx = tx - cx;
    const dz = tz - cz;
    const hLen = Math.hypot(dx, dz) || 1;
    const fx = dx / hLen;
    const fz = dz / hLen;
    const fwd1 = getTerrainY(cx + fx * 0.7, cz + fz * 0.7);
    const fwd2 = getTerrainY(cx + fx * 1.4, cz + fz * 1.4);
    if (fwd1 > maxLocalGroundY) maxLocalGroundY = fwd1;
    if (fwd2 > maxLocalGroundY) maxLocalGroundY = fwd2;

    let minCamY = maxLocalGroundY + CAMERA_TERRAIN_CLEARANCE;

    // Sightline crest clearance at 25% and 50% toward controls.target
    for (const s of [0.25, 0.5]) {
      const sx = cx + dx * s;
      const sz = cz + dz * s;
      const groundAtMid = getTerrainY(sx, sz);
      const neededCamY = (groundAtMid + CAMERA_SIGHTLINE_CLEARANCE - ty * s) / (1 - s);
      if (neededCamY > minCamY) minCamY = neededCamY;
    }

    return minCamY;
  }

  /**
   * Per-frame terrain clearance floor clamp.
   * Slides camera smoothly along its constant-radius orbit sphere whenever terrain rises above
   * the desired camera altitude, preventing any underside hill clipping with zero jitter or zoom drift.
   */
  _enforceCameraBounds() {
    const cam = this.camera.position;
    const tgt = this.controls.target;

    // Run up to 2 passes in case horizontal adjustment along the orbit sphere encounters higher terrain
    let clamped = false;
    for (let pass = 0; pass < 2; pass++) {
      const minY = this._getMinCameraY(cam.x, cam.z, tgt.x, tgt.y, tgt.z);
      if (cam.y >= minY) break;

      clamped = true;
      const ox = cam.x - tgt.x;
      const oy = cam.y - tgt.y;
      const oz = cam.z - tgt.z;
      const radius = Math.max(
        this.controls.minDistance,
        Math.hypot(ox, oy, oz)
      );

      // Keep vertical elevation valid inside the orbit sphere while respecting minPolarAngle
      const maxDy = radius * Math.cos(this.controls.minPolarAngle);
      const targetDy = Math.min(maxDy, minY - tgt.y);
      const horizLen = Math.hypot(ox, oz);
      const newHoriz = Math.sqrt(Math.max(0.01, radius * radius - targetDy * targetDy));

      if (horizLen > 1e-4) {
        const scale = newHoriz / horizLen;
        cam.x = tgt.x + ox * scale;
        cam.z = tgt.z + oz * scale;
      }
      cam.y = Math.max(minY, tgt.y + targetDy);
    }

    if (clamped) {
      this.camera.lookAt(tgt);
    }
  }

  /**
   * Programmatic camera helper for debug / visual verification angles.
   */
  setCamera(pos, target, options = {}) {
    const { disableDrift = true, clampTerrain = true } = options;
    if (disableDrift) {
      this.idleDriftEnabled = false;
    }
    const p = Array.isArray(pos) ? new THREE.Vector3(...pos) : pos.clone();
    const t = Array.isArray(target) ? new THREE.Vector3(...target) : target.clone();
    const dist = p.distanceTo(t);
    if (dist < this.controls.minDistance) {
      this.controls.minDistance = Math.max(0.4, dist * 0.8);
    }
    const prevDamping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.camera.position.copy(p);
    this.controls.target.copy(t);
    this.controls.update();
    if (clampTerrain) {
      this._enforceCameraBounds();
    }
    this.controls.enableDamping = prevDamping;
    this._lastCamPos.copy(this.camera.position);
    this.composer.render();
  }

  /**
   * Restores the default hero hillside vista and standard OrbitControls bounds.
   */
  resetHeroView() {
    this.controls.minDistance = CAMERA_MIN_DISTANCE;
    this.controls.maxDistance = getResponsiveMaxDistance(aspect);
    this.controls.minPolarAngle = CAMERA_MIN_POLAR;
    this.controls.maxPolarAngle = CAMERA_MAX_POLAR;
    this.controls.enablePan = false;
    this.setCamera(HERO_CAMERA_POS, HERO_CONTROLS_TARGET, { disableDrift: false });
    this.idleDriftEnabled = true;
  }

  /**
   * Manually triggers an immediate valley firework burst (useful for inspection).
   */
  triggerFireworkBurst() {
    const palette =
      FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
    const pos = this._pickFireworkApex();
    this._spawnFireworkBurst(pos, palette);
  }

  _pickFireworkApex() {
    let x = THREE.MathUtils.randFloat(-13.5, 13.0);
    let y = THREE.MathUtils.randFloat(8.6, 15.2);
    const z = THREE.MathUtils.randFloat(-38.0, -24.5);
    // Keep upper-left crescent moon sky quadrant unobstructed
    if (x < -7.5 && y > 11.2) {
      x += 7.5;
    }
    return new THREE.Vector3(x, y, z);
  }

  _raycastCompanion(clientX, clientY) {
    if (this.companionMap.size === 0) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.companionsGroup.children, true);

    for (const hit of hits) {
      const obj = hit.object;
      if (!obj.visible || obj.userData?.isHoverRing || obj.userData?.isLightPool) {
        continue;
      }
      let curr = obj;
      while (curr && !curr.userData?.companionId) {
        curr = curr.parent;
      }
      const id = curr?.userData?.companionId;
      if (id && this.companionMap.has(id)) {
        return this.companionMap.get(id);
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Razor-Thin Fast Diagonal Shooting Stars (Makoto Shinkai Reference Style)
  // ---------------------------------------------------------------------------

  _spawnShootingStar() {
    const startX = THREE.MathUtils.randFloat(-2, 48);
    const startY = THREE.MathUtils.randFloat(25, 44);
    const startZ = THREE.MathUtils.randFloat(-106, -76);

    const speed = THREE.MathUtils.randFloat(42, 58);
    const dir = new THREE.Vector3(
      -THREE.MathUtils.randFloat(0.78, 0.88),
      -THREE.MathUtils.randFloat(0.42, 0.54),
      THREE.MathUtils.randFloat(-0.06, 0.06)
    ).normalize();

    const segments = 16;
    const positions = new Float32Array(segments * 3);
    const colors = new Float32Array(segments * 3);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });

    const line = new THREE.Line(geom, mat);
    line.frustumCulled = false;

    // Crisp pinpoint star tip (delicate needle glint, never an oversized orb)
    const headMat = new THREE.SpriteMaterial({
      map: this._glowTexture,
      color: new THREE.Color(2.4, 2.8, 3.6),
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const headSprite = new THREE.Sprite(headMat);
    headSprite.scale.set(0.42, 0.42, 1);

    this.skyFxGroup.add(line);
    this.skyFxGroup.add(headSprite);

    this.shootingStars.push({
      line,
      headSprite,
      origin: new THREE.Vector3(startX, startY, startZ),
      vel: dir.multiplyScalar(speed),
      trailLength: THREE.MathUtils.randFloat(14.5, 22.0),
      age: 0,
      duration: THREE.MathUtils.randFloat(0.52, 0.82),
      segments,
    });
  }

  _updateShootingStars(dt) {
    this.nextShootingStarIn -= dt;
    if (this.nextShootingStarIn <= 0 && this.shootingStars.length < 3) {
      this._spawnShootingStar();
      this.nextShootingStarIn = THREE.MathUtils.randFloat(2.6, 5.2);
    }

    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const s = this.shootingStars[i];
      s.age += dt;
      const t = s.age / s.duration;
      if (t >= 1) {
        this.skyFxGroup.remove(s.line);
        this.skyFxGroup.remove(s.headSprite);
        s.line.geometry.dispose();
        s.line.material.dispose();
        s.headSprite.material.dispose();
        this.shootingStars.splice(i, 1);
        continue;
      }

      const fade =
        Math.sin(Math.min(1, t / 0.14) * (Math.PI * 0.5)) *
        Math.pow(1 - t, 0.85);
      const headX = s.origin.x + s.vel.x * s.age;
      const headY = s.origin.y + s.vel.y * s.age;
      const headZ = s.origin.z + s.vel.z * s.age;

      const velLen = s.vel.length() || 1;
      const backX = -s.vel.x / velLen;
      const backY = -s.vel.y / velLen;
      const backZ = -s.vel.z / velLen;

      const posAttr = s.line.geometry.attributes.position;
      const colAttr = s.line.geometry.attributes.color;
      const curTrail = s.trailLength * Math.min(1, s.age * 6.5);

      for (let j = 0; j < s.segments; j++) {
        const frac = j / (s.segments - 1);
        const dist = frac * curTrail;
        posAttr.setXYZ(
          j,
          headX + backX * dist,
          headY + backY * dist,
          headZ + backZ * dist
        );
        const falloff = Math.pow(1 - frac, 2.4) * fade;
        colAttr.setXYZ(
          j,
          falloff * (2.6 - frac * 1.5),
          falloff * (2.9 - frac * 0.9),
          falloff * 3.8
        );
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;

      s.headSprite.position.set(headX, headY, headZ);
      s.headSprite.material.opacity = fade;
      const headScale = 0.24 + fade * 0.28;
      s.headSprite.scale.set(headScale, headScale, 1);
    }
  }

  // ---------------------------------------------------------------------------
  // Multi-Stage 3D Fireworks:
  //   1) Curved comet launch
  //   2) Core bloom flash + sky glow + expanding shockwave ring + PointLight pulse
  //   3) Multi-segment drooping willow/chrysanthemum parabolic trails
  //   4) Radiant glowing ember Points + crackling glitter tips
  // ---------------------------------------------------------------------------

  _triggerFireworkFlash(position, hexColor) {
    if (this.fireworkLights.length === 0) return;
    let chosen = this.fireworkLights[0];
    for (const slot of this.fireworkLights) {
      if (slot.intensity < chosen.intensity) {
        chosen = slot;
      }
    }
    chosen.light.position.copy(position);
    chosen.light.color.setHex(hexColor);
    chosen.intensity = THREE.MathUtils.randFloat(26, 36);
    chosen.light.intensity = chosen.intensity;
  }

  _spawnFireworkRocket(
    targetX = null,
    targetZ = null,
    targetY = null,
    flightDuration = THREE.MathUtils.randFloat(0.62, 0.92)
  ) {
    const apex =
      targetX !== null && targetY !== null && targetZ !== null
        ? new THREE.Vector3(targetX, targetY, targetZ)
        : this._pickFireworkApex();

    const startPos = new THREE.Vector3(
      apex.x + THREE.MathUtils.randFloat(-1.8, 1.8),
      -5.2,
      apex.z + THREE.MathUtils.randFloat(-1.4, 1.4)
    );
    const palette =
      FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];

    const tailSegments = 8;
    const positions = new Float32Array(tailSegments * 3);
    const colors = new Float32Array(tailSegments * 3);
    const headCol = new THREE.Color(palette[2]);

    for (let i = 0; i < tailSegments; i++) {
      positions[i * 3] = startPos.x;
      positions[i * 3 + 1] = startPos.y;
      positions[i * 3 + 2] = startPos.z;
      const frac = i / (tailSegments - 1);
      const gain = Math.pow(1 - frac, 1.9);
      colors[i * 3] = headCol.r * 2.7 * gain;
      colors[i * 3 + 1] = headCol.g * 2.35 * gain;
      colors[i * 3 + 2] = headCol.b * 1.45 * gain;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });

    const line = new THREE.Line(geom, mat);
    line.frustumCulled = false;
    this.skyFxGroup.add(line);

    const headMat = new THREE.SpriteMaterial({
      map: this._glowTexture,
      color: new THREE.Color(2.6, 2.3, 1.65),
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const headSprite = new THREE.Sprite(headMat);
    headSprite.scale.set(0.76, 0.76, 1);
    this.skyFxGroup.add(headSprite);

    this.rockets.push({
      line,
      headSprite,
      tailSegments,
      startPos,
      targetPos: apex,
      curveArcX: THREE.MathUtils.randFloat(-0.9, 0.9),
      palette,
      age: 0,
      duration: flightDuration,
      sampleAcc: 0,
    });
  }

  _spawnFireworkBurst(origin, palette, styleOverride = null) {
    const styles = ['willow', 'chrysanthemum', 'doubleRing', 'brocade'];
    const style =
      styleOverride || styles[Math.floor(Math.random() * styles.length)];

    const count = style === 'doubleRing' ? 142 : 124;
    const segsPerSpark = TRAIL_STEPS - 1; // 3 connected curved ribbon segments per spark
    const lineVertexCount = count * segsPerSpark * 2;

    const linePositions = new Float32Array(lineVertexCount * 3);
    const lineColors = new Float32Array(lineVertexCount * 3);
    const trailHistory = new Float32Array(count * TRAIL_STEPS * 3);

    const pointPositions = new Float32Array(count * 3);
    const pointColors = new Float32Array(count * 3);
    const pointSizes = new Float32Array(count);
    const pointAlphas = new Float32Array(count);

    const velocities = new Float32Array(count * 3);
    const baseColors = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    const cPrimary = new THREE.Color(palette[0]);
    const cSecondary = new THREE.Color(palette[1]);
    const cCore = new THREE.Color(palette[2]);

    const burstScale =
      style === 'willow'
        ? THREE.MathUtils.randFloat(6.2, 8.2)
        : THREE.MathUtils.randFloat(6.8, 9.2);

    const tiltAxis = new THREE.Vector3(
      THREE.MathUtils.randFloat(-0.55, 0.55),
      THREE.MathUtils.randFloat(0.65, 1.0),
      THREE.MathUtils.randFloat(-0.55, 0.55)
    ).normalize();
    const tiltQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      tiltAxis
    );

    const tmpDir = new THREE.Vector3();
    const tmpCol = new THREE.Color();

    for (let i = 0; i < count; i++) {
      let speed = burstScale;
      if (style === 'doubleRing' && i < 44) {
        const angle = (i / 44) * Math.PI * 2;
        tmpDir
          .set(Math.cos(angle), THREE.MathUtils.randFloat(-0.07, 0.07), Math.sin(angle))
          .normalize()
          .applyQuaternion(tiltQuat);
        speed = burstScale * 0.58 * THREE.MathUtils.randFloat(0.94, 1.06);
        tmpCol.copy(cCore);
        pointSizes[i] = THREE.MathUtils.randFloat(14.5, 19.0);
      } else {
        // Uniform golden-angle Fibonacci sphere + organic scatter
        const u = (i + 0.5) / count;
        const phi = Math.acos(1 - 2 * u) + THREE.MathUtils.randFloat(-0.08, 0.08);
        const theta = i * 2.3999632 + THREE.MathUtils.randFloat(-0.18, 0.18);
        tmpDir.set(
          Math.sin(phi) * Math.cos(theta),
          Math.cos(phi),
          Math.sin(phi) * Math.sin(theta)
        );
        const spread =
          style === 'brocade'
            ? THREE.MathUtils.randFloat(0.55, 1.15)
            : THREE.MathUtils.randFloat(0.84, 1.12);
        speed = burstScale * spread;
        tmpCol.copy(Math.random() < 0.62 ? cPrimary : cSecondary);
        if (Math.random() < 0.18) tmpCol.lerp(cCore, 0.65);
        pointSizes[i] =
          style === 'willow'
            ? THREE.MathUtils.randFloat(11.5, 16.5)
            : THREE.MathUtils.randFloat(13.0, 19.5);
      }

      const i3 = i * 3;
      velocities[i3] = tmpDir.x * speed;
      velocities[i3 + 1] = tmpDir.y * speed;
      velocities[i3 + 2] = tmpDir.z * speed;

      // HDR-boosted colors cleanly cross bloom threshold (0.94) for luminous blossoms
      const hdrBoost = style === 'willow' ? 2.4 : 2.8;
      baseColors[i3] = tmpCol.r * hdrBoost;
      baseColors[i3 + 1] = tmpCol.g * hdrBoost;
      baseColors[i3 + 2] = tmpCol.b * hdrBoost;

      pointColors[i3] = baseColors[i3];
      pointColors[i3 + 1] = baseColors[i3 + 1];
      pointColors[i3 + 2] = baseColors[i3 + 2];
      pointPositions[i3] = origin.x;
      pointPositions[i3 + 1] = origin.y;
      pointPositions[i3 + 2] = origin.z;
      pointAlphas[i] = 1.0;

      seeds[i] = Math.random() * Math.PI * 2;

      // Seed all 4 trail history steps at origin
      const histBase = i * TRAIL_STEPS * 3;
      for (let step = 0; step < TRAIL_STEPS; step++) {
        trailHistory[histBase + step * 3] = origin.x;
        trailHistory[histBase + step * 3 + 1] = origin.y;
        trailHistory[histBase + step * 3 + 2] = origin.z;
      }
    }

    // 1) Multi-segment curved trailing ribbons
    const lineGeom = new THREE.BufferGeometry();
    lineGeom.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    lineGeom.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const lines = new THREE.LineSegments(lineGeom, lineMat);
    lines.frustumCulled = false;
    this.skyFxGroup.add(lines);

    // 2) Radiant glowing ember spark heads (ShaderMaterial Points)
    const pointGeom = new THREE.BufferGeometry();
    pointGeom.setAttribute('position', new THREE.BufferAttribute(pointPositions, 3));
    pointGeom.setAttribute('aColor', new THREE.BufferAttribute(pointColors, 3));
    pointGeom.setAttribute('aSize', new THREE.BufferAttribute(pointSizes, 1));
    pointGeom.setAttribute('aAlpha', new THREE.BufferAttribute(pointAlphas, 1));
    const pointMat = createSparkPointsMaterial();
    const points = new THREE.Points(pointGeom, pointMat);
    points.frustumCulled = false;
    this.skyFxGroup.add(points);

    // 3) Core detonation bloom flash sprite
    const flashMat = new THREE.SpriteMaterial({
      map: this._glowTexture,
      color: new THREE.Color(cCore.r * 2.8, cCore.g * 2.8, cCore.b * 2.8),
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const flashSprite = new THREE.Sprite(flashMat);
    flashSprite.position.copy(origin);
    flashSprite.scale.set(2.8, 2.8, 1);
    this.skyFxGroup.add(flashSprite);

    // 4) Soft atmospheric sky illumination halo around burst
    const skyGlowMat = new THREE.SpriteMaterial({
      map: this._glowTexture,
      color: new THREE.Color(cPrimary.r * 1.15, cPrimary.g * 1.15, cPrimary.b * 1.15),
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const skyGlowSprite = new THREE.Sprite(skyGlowMat);
    skyGlowSprite.position.copy(origin);
    skyGlowSprite.scale.set(5.5, 5.5, 1);
    this.skyFxGroup.add(skyGlowSprite);

    // 5) Crisp expanding shockwave ring flash
    const ringMat = new THREE.SpriteMaterial({
      map: this._shockwaveTexture,
      color: new THREE.Color(cCore.r * 2.1, cCore.g * 2.1, cCore.b * 2.1),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const ringSprite = new THREE.Sprite(ringMat);
    ringSprite.position.copy(origin);
    ringSprite.scale.set(1.2, 1.2, 1);
    this.skyFxGroup.add(ringSprite);

    this._triggerFireworkFlash(origin, palette[0]);

    this.bursts.push({
      lines,
      points,
      flashSprite,
      skyGlowSprite,
      ringSprite,
      count,
      trailHistory,
      velocities,
      baseColors,
      seeds,
      style,
      gravity: style === 'willow' ? -4.1 : style === 'brocade' ? -3.4 : -2.8,
      drag: style === 'willow' ? 0.962 : 0.955,
      age: 0,
      sampleAcc: 0,
      duration: style === 'willow' ? 2.65 : 2.15,
    });
  }

  _updateFireworks(dt) {
    if (this.fireworksActive) {
      this.fireworkLaunchCooldown -= dt;
      if (this.fireworkLaunchCooldown <= 0 && this.bursts.length + this.rockets.length < 7) {
        this._spawnFireworkRocket();
        if (Math.random() < 0.30 && this.bursts.length + this.rockets.length < 6) {
          this._spawnFireworkRocket();
        }
        this.fireworkLaunchCooldown = THREE.MathUtils.randFloat(0.55, 1.15);
      }
    }

    // Stage 1: Rising comets with curved glowing trails
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.age += dt;
      r.sampleAcc += dt;
      const t = Math.min(1, r.age / r.duration);
      const easeY = 1 - Math.pow(1 - t, 2.2);
      const curX =
        THREE.MathUtils.lerp(r.startPos.x, r.targetPos.x, t) +
        Math.sin(t * Math.PI) * r.curveArcX;
      const curY = THREE.MathUtils.lerp(r.startPos.y, r.targetPos.y, easeY);
      const curZ = THREE.MathUtils.lerp(r.startPos.z, r.targetPos.z, t);

      const posAttr = r.line.geometry.attributes.position;
      const arr = posAttr.array;

      if (r.sampleAcc >= 0.022) {
        r.sampleAcc = 0;
        for (let k = r.tailSegments - 1; k >= 1; k--) {
          arr[k * 3] = arr[(k - 1) * 3];
          arr[k * 3 + 1] = arr[(k - 1) * 3 + 1];
          arr[k * 3 + 2] = arr[(k - 1) * 3 + 2];
        }
      }
      arr[0] = curX;
      arr[1] = curY;
      arr[2] = curZ;
      posAttr.needsUpdate = true;

      r.headSprite.position.set(curX, curY, curZ);

      if (t >= 1) {
        this._spawnFireworkBurst(r.targetPos, r.palette);
        this.skyFxGroup.remove(r.line);
        this.skyFxGroup.remove(r.headSprite);
        r.line.geometry.dispose();
        r.line.material.dispose();
        r.headSprite.material.dispose();
        this.rockets.splice(i, 1);
      }
    }

    // Stages 2-4: Detonation flash, curved drooping trails & radiant glowing spark heads
    const dragStepScale = dt * 60;
    const segsPerSpark = TRAIL_STEPS - 1;
    const segFadeWeights = [1.0, 0.56, 0.22, 0.02];

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      b.sampleAcc += dt;
      const t = b.age / b.duration;

      if (t >= 1) {
        this.skyFxGroup.remove(b.lines);
        this.skyFxGroup.remove(b.points);
        this.skyFxGroup.remove(b.flashSprite);
        this.skyFxGroup.remove(b.skyGlowSprite);
        this.skyFxGroup.remove(b.ringSprite);
        b.lines.geometry.dispose();
        b.lines.material.dispose();
        b.points.geometry.dispose();
        b.points.material.dispose();
        b.flashSprite.material.dispose();
        b.skyGlowSprite.material.dispose();
        b.ringSprite.material.dispose();
        this.bursts.splice(i, 1);
        continue;
      }

      // Stage 2: Core bloom flash, sky illumination halo & shockwave ring
      const flashAlpha = Math.max(0, 1 - b.age / 0.34);
      b.flashSprite.material.opacity = flashAlpha * flashAlpha;
      const flashSize = 2.4 + (1 - flashAlpha) * 4.6;
      b.flashSprite.scale.set(flashSize, flashSize, 1);

      const glowAlpha = Math.max(0, 1 - b.age / 0.85);
      b.skyGlowSprite.material.opacity = 0.34 * glowAlpha * glowAlpha;
      const glowSize = 5.0 + (1 - glowAlpha) * 11.5;
      b.skyGlowSprite.scale.set(glowSize, glowSize, 1);

      const ringAlpha = Math.max(0, 1 - b.age / 0.38);
      b.ringSprite.material.opacity = 0.68 * ringAlpha * ringAlpha;
      const ringSize = 1.4 + (1 - ringAlpha) * 8.2;
      b.ringSprite.scale.set(ringSize, ringSize, 1);

      // Shift trail ring buffer at fixed cadence for smooth parabolic drooping curves
      const shouldShiftTrail = b.sampleAcc >= TRAIL_SAMPLE_INTERVAL;
      if (shouldShiftTrail) {
        b.sampleAcc %= TRAIL_SAMPLE_INTERVAL;
      }

      const hist = b.trailHistory;
      const velArr = b.velocities;
      const baseColArr = b.baseColors;

      const linePosAttr = b.lines.geometry.attributes.position;
      const lineColAttr = b.lines.geometry.attributes.color;
      const linePosArr = linePosAttr.array;
      const lineColArr = lineColAttr.array;

      const ptPosAttr = b.points.geometry.attributes.position;
      const ptAlphaAttr = b.points.geometry.attributes.aAlpha;
      const ptPosArr = ptPosAttr.array;
      const ptAlphaArr = ptAlphaAttr.array;

      const dragFactor = Math.pow(b.drag, dragStepScale);
      const fadeEnvelope = Math.pow(1 - t, 1.25);

      for (let j = 0; j < b.count; j++) {
        const j3 = j * 3;
        const hBase = j * TRAIL_STEPS * 3;

        if (shouldShiftTrail) {
          for (let step = TRAIL_STEPS - 1; step >= 1; step--) {
            const dst = hBase + step * 3;
            const src = hBase + (step - 1) * 3;
            hist[dst] = hist[src];
            hist[dst + 1] = hist[src + 1];
            hist[dst + 2] = hist[src + 2];
          }
        }

        // Integrate physics with aerodynamic drag + graceful weeping gravity
        velArr[j3] *= dragFactor;
        velArr[j3 + 1] = velArr[j3 + 1] * dragFactor + b.gravity * dt;
        velArr[j3 + 2] *= dragFactor;

        const hx = hist[hBase] + velArr[j3] * dt;
        const hy = hist[hBase + 1] + velArr[j3 + 1] * dt;
        const hz = hist[hBase + 2] + velArr[j3 + 2] * dt;

        hist[hBase] = hx;
        hist[hBase + 1] = hy;
        hist[hBase + 2] = hz;

        // Update glowing ember spark head position & crackle glitter twinkle
        ptPosArr[j3] = hx;
        ptPosArr[j3 + 1] = hy;
        ptPosArr[j3 + 2] = hz;

        const crackle =
          t > 0.46
            ? 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(b.age * 26 + b.seeds[j]), 2.0)
            : 1.0;
        ptAlphaArr[j] = fadeEnvelope * crackle;

        // Emit 3 connected curved trail segments per spark
        const r = baseColArr[j3];
        const g = baseColArr[j3 + 1];
        const bl = baseColArr[j3 + 2];
        const segBaseIdx = j * segsPerSpark * 6;

        for (let seg = 0; seg < segsPerSpark; seg++) {
          const pA = hBase + seg * 3;
          const pB = hBase + (seg + 1) * 3;
          const out = segBaseIdx + seg * 6;

          linePosArr[out] = hist[pA];
          linePosArr[out + 1] = hist[pA + 1];
          linePosArr[out + 2] = hist[pA + 2];

          linePosArr[out + 3] = hist[pB];
          linePosArr[out + 4] = hist[pB + 1];
          linePosArr[out + 5] = hist[pB + 2];

          const wA = segFadeWeights[seg] * fadeEnvelope * (seg === 0 ? crackle : 0.85);
          const wB = segFadeWeights[seg + 1] * fadeEnvelope * 0.72;

          // Subtle warm golden ember shift along trailing willow tail
          lineColArr[out] = r * wA;
          lineColArr[out + 1] = g * wA;
          lineColArr[out + 2] = bl * wA;

          lineColArr[out + 3] = (r * 0.82 + 0.45) * wB;
          lineColArr[out + 4] = (g * 0.74 + 0.24) * wB;
          lineColArr[out + 5] = bl * 0.55 * wB;
        }
      }

      linePosAttr.needsUpdate = true;
      lineColAttr.needsUpdate = true;
      ptPosAttr.needsUpdate = true;
      ptAlphaAttr.needsUpdate = true;
    }

    // Decay pooled PointLight flashes
    const decay = Math.exp(-dt * 4.2);
    for (const slot of this.fireworkLights) {
      if (slot.intensity > 0.02) {
        slot.intensity *= decay;
        slot.light.intensity = slot.intensity;
      } else if (slot.intensity !== 0) {
        slot.intensity = 0;
        slot.light.intensity = 0;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Character, Companion & Camera Idle Motion
  // ---------------------------------------------------------------------------

  _updateAsta(elapsed) {
    if (!this.asta) return;

    const breath = Math.sin(elapsed * 1.45);
    this.asta.scale.set(
      1 - breath * 0.0045,
      1 + breath * 0.011,
      1 - breath * 0.0045
    );

    if (this.astaHeadGroup) {
      this.astaHeadGroup.rotation.x =
        this.astaHeadBaseRot.x + Math.sin(elapsed * 0.68) * 0.032;
      this.astaHeadGroup.rotation.y =
        this.astaHeadBaseRot.y + Math.sin(elapsed * 0.45 + 0.7) * 0.052;
      this.astaHeadGroup.rotation.z =
        this.astaHeadBaseRot.z + Math.cos(elapsed * 0.54) * 0.018;
    }

    for (const t of this.astaTailData) {
      t.mesh.rotation.x =
        t.baseRx +
        Math.sin(elapsed * 2.05 + t.phase) * 0.06 +
        Math.sin(elapsed * 3.7 + t.phase) * 0.022;
      t.mesh.rotation.z =
        t.baseRz + Math.cos(elapsed * 1.65 + t.phase) * 0.042;
    }
  }

  _updateCompanions(dt, elapsed) {
    for (const entry of this.companionMap.values()) {
      const { group, basePos, baseScale, phase } = entry;

      // 1) Spring pop-in animation for newly submitted messages
      let popScale = 1;
      let popLift = 0;
      if (entry.isPopping) {
        entry.popProgress += dt;
        const norm = Math.min(1, entry.popProgress / 0.68);
        if (norm >= 1) {
          entry.isPopping = false;
          entry.popProgress = 1;
          popScale = 1;
        } else {
          popScale = Math.max(
            0.001,
            1 - Math.exp(-6.2 * norm) * Math.cos(norm * Math.PI * 2.55)
          );
          popLift = Math.sin(norm * Math.PI) * 0.14 * (1 - norm);
        }
      }

      // 2) Smooth hover feedback & glowing hoverRing pulse
      const isHovered = this.hoveredId === entry.id;
      const hoverTarget = isHovered ? 1 : 0;
      entry.hoverAmount += (hoverTarget - entry.hoverAmount) * Math.min(1, dt * 10);

      if (entry.hoverRing) {
        if (entry.hoverAmount > 0.01) {
          entry.hoverRing.visible = true;
          const pulse = 0.84 + 0.16 * Math.sin(elapsed * 4.4 + phase);
          if (entry.hoverRing.material) {
            entry.hoverRing.material.opacity =
              entry.hoverAmount * entry.hoverRingBaseOpacity * pulse;
          }
          const ringScale =
            1 +
            entry.hoverAmount * 0.09 +
            Math.sin(elapsed * 3.6) * 0.025 * entry.hoverAmount;
          entry.hoverRing.scale.set(ringScale, ringScale, ringScale);
          entry.hoverRing.rotation.z += dt * 0.75;
        } else {
          entry.hoverRing.visible = false;
        }
      }

      // 3) Per-type ambient animations
      let groupOffsetY = popLift + entry.hoverAmount * 0.028;
      if (entry.floatBob) {
        const bob = Math.sin(elapsed * 1.5 + phase) * 0.065;
        if (entry.floatTarget) {
          entry.floatTarget.position.y = entry.floatTargetBaseY + bob;
          entry.floatTarget.rotation.z = Math.sin(elapsed * 0.95 + phase) * 0.045;
        } else {
          groupOffsetY += bob;
        }
        group.rotation.y = entry.baseYaw + Math.sin(elapsed * 0.58 + phase) * 0.09;
      } else if (entry.markerType === 'companion' || entry.markerType === 'doll') {
        group.rotation.z = Math.sin(elapsed * 1.15 + phase) * 0.016;
      }

      if (entry.starTarget) {
        entry.starTarget.rotation.y += dt * 1.25;
        entry.starTarget.position.y =
          entry.starBaseY + Math.sin(elapsed * 2.1 + phase) * 0.014;
      }

      group.position.set(basePos.x, basePos.y + groupOffsetY, basePos.z);

      const finalScale = popScale * (1 + entry.hoverAmount * 0.055);
      group.scale.set(
        baseScale.x * finalScale,
        baseScale.y * finalScale,
        baseScale.z * finalScale
      );
    }
  }

  _updateCameraDrift(dt, elapsed) {
    const camMovedExternally =
      this.camera.position.distanceToSquared(this._lastCamPos) > 0.004;

    const driftX = Math.sin(elapsed * 0.22) * 0.12;
    const driftY = Math.sin(elapsed * 0.34) * 0.036;

    if (this.interactionCooldown > 0) {
      this.interactionCooldown = Math.max(0, this.interactionCooldown - dt);
    }

    const camDist = this.camera.position.distanceTo(this.controls.target);
    const shouldDrift =
      this.idleDriftEnabled &&
      !this.userInteracting &&
      this.interactionCooldown <= 0 &&
      !camMovedExternally &&
      camDist > 6.0;

    if (shouldDrift) {
      this.camera.position.x += driftX - this._prevDriftX;
      this.camera.position.y += driftY - this._prevDriftY;
    }

    this._prevDriftX = driftX;
    this._prevDriftY = driftY;

    this.controls.update();
    this._enforceCameraBounds();
    this._lastCamPos.copy(this.camera.position);
  }

  _animate() {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(() => this._animate());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    this.sharedUniforms.uTime.value = this.elapsed;
    this.sharedUniforms.time.value = this.elapsed;

    if (this.world && typeof this.world.update === 'function') {
      this.world.update(dt, this.elapsed);
    }

    this._updateAsta(this.elapsed);
    this._updateCompanions(dt, this.elapsed);
    this._updateShootingStars(dt);
    this._updateFireworks(dt);
    this._updateCameraDrift(dt, this.elapsed);

    this.composer.render();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);

    const dom = this.renderer?.domElement;
    window.removeEventListener('resize', this._onResize);
    if (dom) {
      dom.removeEventListener('pointerdown', this._onPointerDown);
      dom.removeEventListener('pointermove', this._onPointerMove);
      dom.removeEventListener('pointerup', this._onPointerUp);
      dom.removeEventListener('pointerleave', this._onPointerLeave);
    }
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
    }
    if (this.controls) {
      this.controls.removeEventListener('start', this._onControlsStart);
      this.controls.removeEventListener('end', this._onControlsEnd);
      this.controls.dispose();
    }

    // Dispose active shooting stars and firework buffers
    for (const s of this.shootingStars) {
      s.line.geometry.dispose();
      s.line.material.dispose();
      s.headSprite.material.dispose();
    }
    this.shootingStars = [];
    for (const r of this.rockets) {
      r.line.geometry.dispose();
      r.line.material.dispose();
      r.headSprite.material.dispose();
    }
    this.rockets = [];
    for (const b of this.bursts) {
      b.lines.geometry.dispose();
      b.lines.material.dispose();
      b.points.geometry.dispose();
      b.points.material.dispose();
      b.flashSprite.material.dispose();
      b.skyGlowSprite.material.dispose();
      b.ringSprite.material.dispose();
    }
    this.bursts = [];

    this._glowTexture?.dispose();
    this._shockwaveTexture?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
    if (dom && dom.parentNode) {
      dom.parentNode.removeChild(dom);
    }
    if (window.__hillScene === this) {
      delete window.__hillScene;
    }
  }
}
