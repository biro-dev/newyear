import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { getTerrainY } from '/terrain.js';

// Deterministic Mulberry32 PRNG for reproducible cinematic world dressing
function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Canonical upper-left Crescent Moon world coordinates (shared by sky, clouds, oak rim & scene.js light!)
// Projects to ~24% X, ~81% Y under the hero 2/3-sky camera framing!
const MOON_POS = new THREE.Vector3(-66.0, 52.5, -134.0);
const MOON_DIR = MOON_POS.clone().normalize();

// Low cozy wrought-iron ground lantern tucked beside the left edge of Asta's picnic blanket
// (leaves the entire central Makoto Shinkai valley vista & lake completely unobstructed!)
const LANTERN_X = 0.68;
const LANTERN_Z = 0.14;

// Shared winding dirt footpath centerline across the foreground hill
function getFootpathCenterX(z) {
  return (
    0.15 +
    0.58 * Math.sin((z - 0.1) * 0.42) -
    0.22 * smoothstep(2.4, -1.5, z) +
    0.32 * smoothstep(1.2, 4.5, z) * Math.sin(z * 0.35)
  );
}

function getFootpathDist(x, z) {
  if (z < -2.4 || z > 8.6) return 99;
  const cx = getFootpathCenterX(z);
  const dx = Math.abs(x - cx);
  const endFade = smoothstep(-2.4, -1.1, z) * smoothstep(8.6, 6.4, z);
  return endFade > 0.01 ? dx / Math.max(0.25, endFade) : 99;
}

function getTerrainNormal(x, z) {
  const eps = 0.12;
  const hL = getTerrainY(x - eps, z);
  const hR = getTerrainY(x + eps, z);
  const hD = getTerrainY(x, z - eps);
  const hU = getTerrainY(x, z + eps);
  return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
}

// ============================================================================
// a) DEEP MIDNIGHT SKY DOME — MAKOTO SHINKAI CLOUDS & SLENDER CRISP MILKY WAY
//    (STRICT LINEAR RGB FOR RenderPass -> UnrealBloomPass -> OutputPass!)
// ============================================================================
function createSkyDome(uTime) {
  const geo = new THREE.SphereGeometry(195, 64, 42);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime,
      uMoonDir: { value: MOON_DIR.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uMoonDir;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 5; i++) {
          v += amp * noise2(p);
          p = rot * p * 2.04 + vec2(17.1, 31.7);
          amp *= 0.5;
        }
        return v;
      }

      // Billowy cumulus noise for painterly Makoto Shinkai anime clouds
      float cumulusFbm(vec2 p) {
        float v = 0.0;
        float amp = 0.52;
        mat2 rot = mat2(0.82, -0.57, 0.57, 0.82);
        for (int i = 0; i < 5; i++) {
          float n = noise2(p);
          // Rounded puff lobes instead of wispy static
          n = 1.0 - abs(n * 2.0 - 1.0) * 0.45;
          v += amp * n;
          p = rot * p * 2.12 + vec2(9.4, -14.2);
          amp *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = dir.y;
        float az = atan(dir.x, -dir.z); // 0 = looking straight ahead toward -z

        // Strict linear RGB deep obsidian-midnight sky palette
        vec3 colZenith   = vec3(0.0005, 0.0014, 0.0072); // obsidian-sapphire zenith
        vec3 colMid      = vec3(0.0019, 0.0054, 0.0235); // deep midnight navy
        vec3 colLow      = vec3(0.0078, 0.0155, 0.0520); // twilight indigo
        vec3 colHorizon  = vec3(0.0280, 0.0360, 0.1020); // luminous twilight blue horizon
        vec3 colLavPass  = vec3(0.0720, 0.0560, 0.1250); // Makoto Shinkai lavender-rose pass glow

        float hMid = smoothstep(-0.07, 0.22, elev);
        float hTop = smoothstep(0.14, 0.60, elev);
        vec3 sky = mix(colLow, colMid, hMid);
        sky = mix(sky, colZenith, hTop);

        // Luminous lavender-blue twilight band hugging the distant valley pass behind Clover Castle
        float horizonBand = exp(-pow((elev + 0.018) / 0.072, 2.0));
        float passFocus = exp(-pow((az + 0.14) / 0.46, 2.0));
        sky += colHorizon * horizonBand * 0.72;
        sky += colLavPass * horizonBand * passFocus * 0.62;

        // Subtle tight lunar scatter right behind upper-left Crescent Moon
        float moonDot = max(dot(dir, uMoonDir), 0.0);
        sky += vec3(0.005, 0.011, 0.032) * pow(moonDot, 18.0);
        sky += vec3(0.012, 0.024, 0.056) * pow(moonDot, 72.0);

        // SLENDER CRISP DIAGONAL MILKY WAY RIVER (high-frequency star-dust filaments, NOT a fat blue blob!)
        vec3 mwNormal = normalize(vec3(0.706, -0.662, -0.251));
        vec3 mwU = normalize(cross(vec3(0.0, 1.0, 0.0), mwNormal));
        vec3 mwV = cross(mwNormal, mwU);
        float mwDist = dot(dir, mwNormal);
        vec2 mwUV = vec2(dot(dir, mwU), dot(dir, mwV));

        float aboveHorizon = smoothstep(-0.03, 0.09, elev);
        // Subtle meandering warp along the cosmic river
        float warp = (fbm(mwUV * 3.8 + vec2(1.2, 4.7)) - 0.5) * 0.036;
        float mwD = mwDist + warp;

        float bandCore = exp(-pow(mwD / 0.048, 2.0));
        float bandHalo = exp(-pow(mwD / 0.112, 2.0));

        float dustMacro = fbm(mwUV * 7.5 + vec2(mwD * 4.5, 1.1));
        float dustFine  = fbm(mwUV * 19.0 - vec2(mwD * 8.0, 3.4));
        float darkRift  = smoothstep(0.42, 0.72, fbm(mwUV * 10.5 + vec2(2.7, -mwD * 6.5)));

        float mwDust = (bandHalo * 0.18 + bandCore * (0.34 + 0.88 * dustMacro)) * aboveHorizon;
        mwDust *= (1.0 - 0.58 * darkRift * bandCore);
        float starKnots = pow(dustFine, 2.5) * bandCore * aboveHorizon;

        // Electric cobalt & delicate ice-sapphire cosmic dust (focused, preserves obsidian dark sky!)
        sky += vec3(0.009, 0.025, 0.105) * mwDust;
        sky += vec3(0.038, 0.088, 0.275) * starKnots * 1.15;

        // Whisper-soft aurora hint in upper sky
        float auWave = sin(az * 2.6 + uTime * 0.14) * 0.036 + cos(az * 4.9 - uTime * 0.09) * 0.018;
        float auElev = elev - (0.22 + auWave);
        float auBand = exp(-pow(auElev / 0.055, 2.0));
        float auMask = smoothstep(-0.90, -0.25, az) * (1.0 - smoothstep(0.25, 1.10, az));
        float auCurtain = fbm(vec2(az * 6.2 + uTime * 0.03, elev * 9.5 - uTime * 0.05));
        float auStreak = smoothstep(0.42, 0.86, auCurtain) * auBand * auMask * aboveHorizon;
        sky += vec3(0.005, 0.024, 0.042) * auStreak * 0.34;

        // ===================================================================
        // LAYERED MAKOTO SHINKAI ANIME CUMULUS & STRATUS CLOUD BANDS
        // All smoothstep bounds strictly lo < hi (valid GLSL ES) and cleanly capped
        // well before az = +-PI so 360-degree camera orbits NEVER see a seam or box cutoff!
        // ===================================================================
        float drift = uTime * 0.0022;

        // Band 1: Mid-low flanking cumulus banks hugging left (above castle) & right (above oak)
        float leftBank  = smoothstep(-1.45, -0.75, az) * (1.0 - smoothstep(-0.52, -0.14, az));
        float rightBank = smoothstep(0.14, 0.48, az) * (1.0 - smoothstep(0.72, 1.45, az));
        float lowSpan   = smoothstep(-0.02, 0.028, elev) * (1.0 - smoothstep(0.09, 0.24, elev));
        float highRight = smoothstep(0.32, 0.68, az) * (1.0 - smoothstep(1.05, 1.55, az))
                        * smoothstep(0.12, 0.18, elev) * (1.0 - smoothstep(0.24, 0.38, elev));

        vec2 cUV1 = vec2(az * 3.8 + drift, elev * 13.5);
        vec2 warp1 = vec2(fbm(cUV1 * 1.4 + vec2(3.1, 1.7)), fbm(cUV1 * 1.4 - vec2(2.4, 4.3))) - 0.5;
        float cNoise1 = cumulusFbm(cUV1 + warp1 * 0.75);

        // Tight threshold (0.54..0.615) gives crisp painterly anime cloud billows!
        float mask1 = max((leftBank + rightBank) * lowSpan, highRight * 0.92);
        float density1 = cNoise1 * (0.62 + 0.52 * mask1);
        float cloudAlpha1 = smoothstep(0.54, 0.615, density1) * smoothstep(0.05, 0.25, mask1);

        // Directional light sample toward upper-left Crescent Moon for crisp periwinkle cloud top rims!
        vec2 toMoon2D = normalize(vec2(-0.46 - az, 0.35 - elev) + vec2(0.0001));
        float litSample1 = cumulusFbm((cUV1 + warp1 * 0.75) + toMoon2D * vec2(0.18, 0.26));
        float rim1 = clamp((cNoise1 - litSample1) * 3.6 + 0.18, 0.0, 1.0);
        float edgeRim1 = smoothstep(0.54, 0.64, density1) * (1.0 - smoothstep(0.62, 0.76, density1));

        // Band 2: Delicate lower horizon stratus streaks fading smoothly before |az| = 2.5 (zero rear seam!)
        vec2 cUV2 = vec2(az * 5.6 - drift * 1.4, elev * 24.0);
        float cNoise2 = fbm(cUV2 + vec2(fbm(cUV2 * 1.6) * 0.5, 0.0));
        float stratusBand = smoothstep(0.005, 0.032, elev)
                          * (1.0 - smoothstep(0.048, 0.115, elev))
                          * (1.0 - smoothstep(1.55, 2.45, abs(az)));
        float cloudAlpha2 = smoothstep(0.56, 0.65, cNoise2) * stratusBand * 0.78;

        // Strict linear RGB Makoto Shinkai slate-indigo cloud palette
        vec3 cloudBelly = vec3(0.0024, 0.0050, 0.0175); // dark navy underside
        vec3 cloudMid   = vec3(0.0095, 0.0185, 0.0540); // slate-indigo body
        vec3 cloudRim   = vec3(0.0340, 0.0560, 0.1380); // crisp cool periwinkle moonlit rim

        // Composite stratus first (further back), then main sculpted cumulus banks
        vec3 stratusCol = mix(cloudMid * 0.85, cloudRim * 0.9, smoothstep(0.02, 0.08, elev));
        sky = mix(sky, stratusCol, cloudAlpha2 * 0.72);

        vec3 cumCol = mix(cloudBelly, cloudMid, smoothstep(0.02, 0.18, elev) * 0.65 + rim1 * 0.35);
        cumCol += cloudRim * (edgeRim1 * 0.85 + pow(rim1, 2.0) * 0.45);
        sky = mix(sky, cumCol, cloudAlpha1 * 0.90);

        // Seamless below-horizon floor for lake reflections
        float belowMask = 1.0 - smoothstep(-0.14, -0.025, elev);
        sky = mix(sky, vec3(0.0018, 0.0044, 0.0145), belowMask);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'MidnightSkyDome';
  mesh.renderOrder = -10;
  return mesh;
}

// ============================================================================
// b) 7,200 CRISP PINPRICK STARS + RAZOR-SHARP CRATERED CRESCENT MOON
// ============================================================================
function createStarfield(uTime, rng) {
  const totalCount = 7200;
  const positions = new Float32Array(totalCount * 3);
  const colors = new Float32Array(totalCount * 3);
  const sizes = new Float32Array(totalCount);
  const phases = new Float32Array(totalCount);
  const speeds = new Float32Array(totalCount);
  const sparkles = new Float32Array(totalCount);

  const mwNormal = new THREE.Vector3(0.706, -0.662, -0.251).normalize();
  const mwU = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), mwNormal).normalize();
  const mwV = new THREE.Vector3().crossVectors(mwNormal, mwU).normalize();
  const tmpDir = new THREE.Vector3();

  // Crisp linear stellar hues (pure starlight white, ice-blue, electric sapphire, pale champagne)
  const palette = [
    [0.94, 0.97, 1.0],
    [0.64, 0.84, 1.0],
    [0.40, 0.68, 1.0],
    [1.0, 0.95, 0.86],
    [0.80, 0.90, 1.0],
  ];

  for (let i = 0; i < totalCount; i++) {
    let isMilkyWay = false;
    let isHero = false;

    if (i < 3600) {
      // Ultra-dense slender pinprick star river along the diagonal Milky Way!
      isMilkyWay = true;
      const angle = rng() * Math.PI * 2;
      const spread = (rng() + rng() + rng() - 1.5) * 0.078;
      tmpDir
        .set(0, 0, 0)
        .addScaledVector(mwU, Math.cos(angle))
        .addScaledVector(mwV, Math.sin(angle))
        .addScaledVector(mwNormal, spread)
        .normalize();
      if (tmpDir.y < -0.04) tmpDir.negate();
    } else {
      // Dense crisp pinprick stars across entire obsidian hemisphere
      const u = rng();
      const v = rng();
      const theta = u * Math.PI * 2;
      const y = -0.02 + v * 1.02;
      const rHoriz = Math.sqrt(Math.max(0, 1 - y * y));
      tmpDir.set(Math.cos(theta) * rHoriz, y, Math.sin(theta) * rHoriz).normalize();
    }

    const radius = 158 + rng() * 18;
    positions[i * 3] = tmpDir.x * radius;
    positions[i * 3 + 1] = tmpDir.y * radius;
    positions[i * 3 + 2] = tmpDir.z * radius;

    const sizeRoll = rng();
    let size;
    if (sizeRoll > 0.976) {
      isHero = true;
      size = 5.2 + rng() * 3.8;
    } else if (sizeRoll > 0.80) {
      size = 2.4 + rng() * 1.6;
    } else {
      size = 1.25 + rng() * 1.35;
    }

    const cPick = isMilkyWay && rng() < 0.72
      ? palette[rng() < 0.55 ? 1 : 2]
      : palette[Math.floor(rng() * palette.length)];

    const boost = isHero
      ? 1.50 + rng() * 0.55
      : isMilkyWay
      ? 0.85 + rng() * 0.90
      : 0.70 + rng() * 0.72;

    colors[i * 3] = cPick[0] * boost;
    colors[i * 3 + 1] = cPick[1] * boost;
    colors[i * 3 + 2] = cPick[2] * boost;

    sizes[i] = size;
    phases[i] = rng() * Math.PI * 2;
    speeds[i] = 1.1 + rng() * 2.9;
    sparkles[i] = isHero ? 1.0 : 0.0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  geo.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime,
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aSpeed;
      attribute float aSparkle;
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vSparkle;

      void main() {
        vColor = aColor;
        vSparkle = aSparkle;
        float tw = 0.72 + 0.28 * sin(uTime * aSpeed + aPhase) * cos(uTime * aSpeed * 0.47 + aPhase * 1.7);
        vTwinkle = tw;

        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(aSize * uPixelRatio * (0.88 + 0.20 * tw), 1.35, 20.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vSparkle;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        // Razor-sharp pinprick star core (not fuzzy dots!)
        float core = exp(-d * d * 20.0);
        float halo = exp(-d * 6.8) * 0.36;

        // Crisp anime 4-point diamond diffraction glint on hero stars
        float crossSpike = 0.0;
        if (vSparkle > 0.5) {
          float sx = exp(-abs(uv.y) * 30.0) * exp(-abs(uv.x) * 4.4);
          float sy = exp(-abs(uv.x) * 30.0) * exp(-abs(uv.y) * 4.4);
          crossSpike = (sx + sy) * 0.70;
        }

        float intensity = (core + halo + crossSpike) * vTwinkle;
        gl_FragColor = vec4(vColor * intensity, clamp(intensity, 0.0, 1.0));
      }
    `,
  });

  const stars = new THREE.Points(geo, mat);
  stars.name = 'TwinklingStarfield';
  stars.frustumCulled = false;
  return stars;
}

function createCrescentMoon(rng) {
  const group = new THREE.Group();
  group.name = 'CrescentMoonGroup';
  group.position.copy(MOON_POS);

  // Crisp 512x512 slender silver crescent with subtle crater detail and ZERO cloudy dark-disc puff!
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const discCanvas = document.createElement('canvas');
  discCanvas.width = size;
  discCanvas.height = size;
  const dctx = discCanvas.getContext('2d');

  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * 0.37;

  // Cool silver-white lunar surface
  const grad = dctx.createRadialGradient(cx - r * 0.35, cy + r * 0.14, r * 0.06, cx, cy, r);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.62, '#edf4ff');
  grad.addColorStop(0.90, '#c8dfff');
  grad.addColorStop(1.0, '#a8cbfc');
  dctx.fillStyle = grad;
  dctx.beginPath();
  dctx.arc(cx, cy, r, 0, Math.PI * 2);
  dctx.fill();

  // Subtle lunar maria craters inside the thin illuminated arc
  dctx.save();
  dctx.beginPath();
  dctx.arc(cx, cy, r, 0, Math.PI * 2);
  dctx.clip();
  for (let i = 0; i < 28; i++) {
    const cr = r * (0.04 + rng() * 0.12);
    const ang = rng() * Math.PI * 2;
    const dist = rng() * r * 0.88;
    const x = cx + Math.cos(ang) * dist;
    const y = cy + Math.sin(ang) * dist;
    const cGrad = dctx.createRadialGradient(x, y, cr * 0.1, x, y, cr);
    cGrad.addColorStop(0, 'rgba(130, 158, 205, 0.22)');
    cGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    dctx.fillStyle = cGrad;
    dctx.beginPath();
    dctx.arc(x, y, cr, 0, Math.PI * 2);
    dctx.fill();
  }

  // Sharp, clean shadow cutout producing razor-crisp needle-horned crescent (matching reference!)
  dctx.globalCompositeOperation = 'destination-out';
  dctx.fillStyle = '#000000';
  dctx.beginPath();
  dctx.arc(cx + r * 0.27, cy - r * 0.16, r * 0.90, 0, Math.PI * 2);
  dctx.fill();
  dctx.restore();

  // Hair-thin tight crescent silver outer glow ONLY around the lit rim (no cloudy center orb!)
  ctx.save();
  ctx.shadowColor = 'rgba(165, 208, 255, 0.72)';
  ctx.shadowBlur = 18;
  ctx.drawImage(discCanvas, 0, 0);
  ctx.shadowBlur = 0;
  ctx.drawImage(discCanvas, 0, 0);
  ctx.restore();

  const moonTex = new THREE.CanvasTexture(canvas);
  moonTex.colorSpace = THREE.SRGBColorSpace;

  const moonMat = new THREE.SpriteMaterial({
    map: moonTex,
    color: new THREE.Color(1.24, 1.36, 1.62),
    transparent: true,
    depthWrite: false,
    fog: false,
  });

  // Refined smaller crescent scale matching the delicate reference painting moon!
  const moonSprite = new THREE.Sprite(moonMat);
  moonSprite.scale.set(9.4, 9.4, 1);
  group.add(moonSprite);

  // Subtle whisper-light lunar halo (never cloudy)
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 256;
  haloCanvas.height = 256;
  const hctx = haloCanvas.getContext('2d');
  const hGrad = hctx.createRadialGradient(128, 128, 6, 128, 128, 124);
  hGrad.addColorStop(0.0, 'rgba(155, 196, 255, 0.11)');
  hGrad.addColorStop(0.4, 'rgba(90, 140, 232, 0.04)');
  hGrad.addColorStop(1.0, 'rgba(20, 45, 120, 0.0)');
  hctx.fillStyle = hGrad;
  hctx.fillRect(0, 0, 256, 256);

  const haloTex = new THREE.CanvasTexture(haloCanvas);
  haloTex.colorSpace = THREE.SRGBColorSpace;
  const haloSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    })
  );
  haloSprite.scale.set(20, 20, 1);
  group.add(haloSprite);

  return group;
}

// ============================================================================
// c) SCULPTED 3D TERRAIN + PATCHWORK FIELDS + ANGULAR ROCKS + DRY-STONE WALL
// ============================================================================
function createTerrainTextures(rng) {
  const size = 2048;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  const toPx = (x) => ((x + 65) / 130) * size;
  const toPy = (z) => ((z + 65) / 130) * size;

  // 1) Rich dark nocturnal meadow base
  ctx.fillStyle = '#192a22';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const rad = 28 + rng() * 115;
    const tones = ['#16261f', '#203428', '#15231f', '#243829', '#192a25'];
    ctx.fillStyle = tones[Math.floor(rng() * tones.length)];
    ctx.globalAlpha = 0.24 + rng() * 0.26;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;

  // 2) Medieval Patchwork Valley Farm Fields & Hedgerows (richer subtle moonlit contrast!)
  ctx.save();
  const fieldColors = ['#1d3126', '#24382b', '#162522', '#283d2e', '#1c2b28', '#223125'];
  const gridCols = 15;
  const gridRows = 10;
  const xMin = -46;
  const xMax = 28;
  const zMin = -48;
  const zMax = -9.0;
  const dxStep = (xMax - xMin) / gridCols;
  const dzStep = (zMax - zMin) / gridRows;

  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      const fx = xMin + c * dxStep + (rng() - 0.5) * 0.7;
      const fz = zMin + r * dzStep + (rng() - 0.5) * 0.65;
      const cx = fx + dxStep * 0.5;
      const cz = fz + dzStep * 0.5;

      if (Math.hypot((cx + 13.5) / 6.5, (cz + 26.5) / 5.5) < 1.05) continue;
      if (Math.hypot((cx - 2.4) / 9.2, (cz + 27.6) / 6.0) < 1.05) continue;

      const p0x = toPx(fx);
      const p0y = toPy(fz);
      const pw = (dxStep / 130) * size;
      const ph = (dzStep / 130) * size;

      ctx.save();
      ctx.translate(p0x + pw * 0.5, p0y + ph * 0.5);
      ctx.rotate((rng() - 0.5) * 0.14);
      ctx.fillStyle = fieldColors[Math.floor(rng() * fieldColors.length)];
      ctx.globalAlpha = 0.76;
      ctx.fillRect(-pw * 0.48, -ph * 0.48, pw * 0.96, ph * 0.96);

      // Subtle moonlit plowed furrow striations
      ctx.strokeStyle = 'rgba(12, 22, 20, 0.36)';
      ctx.lineWidth = 1.4;
      const horiz = rng() > 0.5;
      for (let k = -4; k <= 4; k++) {
        ctx.beginPath();
        if (horiz) {
          ctx.moveTo(-pw * 0.45, k * ph * 0.1);
          ctx.lineTo(pw * 0.45, k * ph * 0.1);
        } else {
          ctx.moveTo(k * pw * 0.1, -ph * 0.45);
          ctx.lineTo(k * pw * 0.1, ph * 0.45);
        }
        ctx.stroke();
      }

      // Dark hedgerow borders + subtle pale path dividers matching reference patchwork
      ctx.strokeStyle = 'rgba(10, 18, 17, 0.84)';
      ctx.lineWidth = 3.4;
      ctx.strokeRect(-pw * 0.48, -ph * 0.48, pw * 0.96, ph * 0.96);
      ctx.restore();
    }
  }
  ctx.restore();

  // 3) Winding moonlit valley country roads leading to Clover Kingdom Castle & farm plots
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const drawRoad = (pts, width, color, alpha) => {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(toPx(pts[0][0]), toPy(pts[0][1]));
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(toPx(pts[i][0]), toPy(pts[i][1]));
    }
    ctx.stroke();
  };

  const castleRoad = [
    [-26, -11.5], [-21.5, -15.2], [-16.8, -17.4], [-14.2, -20.5], [-13.5, -23.2],
  ];
  const eastRoad = [
    [-16.8, -17.4], [-11.0, -16.6], [-5.8, -19.0], [-4.4, -24.5], [-6.8, -31.8], [-12.5, -36.5],
  ];
  const southLane = [
    [-19.5, -13.2], [-15.2, -13.8], [-10.5, -14.8], [-7.2, -17.6],
  ];

  drawRoad(castleRoad, 11, '#263038', 0.68);
  drawRoad(castleRoad, 5.2, '#434f5a', 0.62);
  drawRoad(eastRoad, 9, '#232d35', 0.58);
  drawRoad(eastRoad, 4.2, '#3d4955', 0.50);
  drawRoad(southLane, 6.5, '#252f37', 0.52);
  drawRoad(southLane, 3.0, '#3e4a56', 0.46);
  ctx.restore();

  // 4) Carved dark silt & pebbled shoreline for the valley lake around (2.4, -27.6)
  ctx.save();
  const lx = toPx(2.4);
  const ly = toPy(-27.6);
  const lrx = (10.0 / 130) * size;
  const lry = (6.4 / 130) * size;
  ctx.translate(lx, ly);
  ctx.scale(1, lry / lrx);
  const lakeGrad = ctx.createRadialGradient(0, 0, lrx * 0.25, 0, 0, lrx * 1.15);
  lakeGrad.addColorStop(0.0, '#09121e');
  lakeGrad.addColorStop(0.72, '#0f1b26');
  lakeGrad.addColorStop(0.90, '#1b2b28');
  lakeGrad.addColorStop(1.0, 'rgba(25, 42, 34, 0)');
  ctx.fillStyle = lakeGrad;
  ctx.beginPath();
  ctx.arc(0, 0, lrx * 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 5) Lush moonlit foreground hill meadow base
  ctx.save();
  const hillCx = toPx(0.8);
  const hillCy = toPy(1.0);
  const hillR = (14.5 / 130) * size;
  const hillGrad = ctx.createRadialGradient(hillCx, hillCy, hillR * 0.1, hillCx, hillCy, hillR);
  hillGrad.addColorStop(0, 'rgba(42, 66, 46, 0.58)');
  hillGrad.addColorStop(0.6, 'rgba(30, 50, 37, 0.34)');
  hillGrad.addColorStop(1, 'rgba(22, 38, 30, 0.0)');
  ctx.fillStyle = hillGrad;
  ctx.beginPath();
  ctx.arc(hillCx, hillCy, hillR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 6) Winding dirt footpath across foreground hill matching reference painting
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const pathPts = [];
  for (let z = 8.2; z >= -2.3; z -= 0.25) {
    pathPts.push([getFootpathCenterX(z), z]);
  }
  const drawPath = (w, col, alpha) => {
    ctx.strokeStyle = col;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(toPx(pathPts[0][0]), toPy(pathPts[0][1]));
    for (let i = 1; i < pathPts.length; i++) {
      ctx.lineTo(toPx(pathPts[i][0]), toPy(pathPts[i][1]));
    }
    ctx.stroke();
  };
  drawPath(24, '#222820', 0.65);
  drawPath(15, '#3b342d', 0.85);
  drawPath(8, '#4c433a', 0.72);

  ctx.globalAlpha = 0.45;
  for (let i = 0; i < 115; i++) {
    const z = -1.9 + rng() * 9.6;
    const x = getFootpathCenterX(z) + (rng() - 0.5) * 0.65;
    ctx.fillStyle = rng() > 0.5 ? '#5a5046' : '#28221c';
    ctx.beginPath();
    ctx.arc(toPx(x), toPy(z), 1.0 + rng() * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 7) Subtle intimate warm glow touch right under the low ground lantern beside Asta's blanket
  ctx.save();
  const lxPx = toPx(LANTERN_X + 0.15);
  const lyPx = toPy(LANTERN_Z + 0.10);
  const lPoolR = (2.1 / 130) * size;
  const lanternGrad = ctx.createRadialGradient(lxPx, lyPx, 2, lxPx, lyPx, lPoolR);
  lanternGrad.addColorStop(0, 'rgba(165, 118, 52, 0.22)');
  lanternGrad.addColorStop(0.55, 'rgba(118, 80, 34, 0.08)');
  lanternGrad.addColorStop(1, 'rgba(90, 60, 20, 0.0)');
  ctx.fillStyle = lanternGrad;
  ctx.beginPath();
  ctx.arc(lxPx, lyPx, lPoolR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Fine organic grass-grain noise
  ctx.save();
  for (let i = 0; i < 7000; i++) {
    const px = rng() * size;
    const py = rng() * size;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(65, 92, 68, 0.12)' : 'rgba(10, 18, 16, 0.16)';
    ctx.fillRect(px, py, 2, 2);
  }
  ctx.restore();

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.anisotropy = 8;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bctx = bumpCanvas.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4000; i++) {
    const v = 90 + Math.floor(rng() * 75);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(rng() * 512, rng() * 512, 2 + rng() * 4, 2 + rng() * 4);
  }
  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.repeat.set(16, 16);

  return { colorTex, bumpTex };
}

function createTerrainMesh(rng) {
  const geo = new THREE.PlaneGeometry(130, 130, 180, 180);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getTerrainY(x, z));
  }
  geo.computeVertexNormals();

  const { colorTex, bumpTex } = createTerrainTextures(rng);
  const mat = new THREE.MeshStandardMaterial({
    map: colorTex,
    bumpMap: bumpTex,
    bumpScale: 0.06,
    roughness: 0.94,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'SculptedTerrain';
  mesh.receiveShadow = true;
  return mesh;
}

function createMossyRockTexture(rng) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  // Cool moonlit slate-stone gradient (brighter silver-grey upper edge, deep shadow base)
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, '#5a6678');
  g.addColorStop(0.35, '#3c4656');
  g.addColorStop(1.0, '#232a36');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 380; i++) {
    const tones = ['#2a3240', '#4d586a', '#343e4e', '#667387'];
    ctx.fillStyle = tones[Math.floor(rng() * tones.length)];
    ctx.globalAlpha = 0.34;
    ctx.fillRect(rng() * 256, rng() * 256, 6 + rng() * 22, 3 + rng() * 12);
  }
  // Weathered rock fissures
  ctx.strokeStyle = 'rgba(14, 18, 26, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = 0.65;
  for (let i = 0; i < 24; i++) {
    const sx = rng() * 256;
    const sy = rng() * 256;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (rng() - 0.5) * 48, sy + (rng() - 0.5) * 28);
    ctx.stroke();
  }
  // Subtle mossy patches near upper cracks
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = rng() > 0.4 ? '#263e2c' : '#355339';
    ctx.globalAlpha = 0.36;
    ctx.beginPath();
    ctx.arc(rng() * 256, rng() * 110, 3 + rng() * 11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Angular chiseled rock geometry with flat-ish weathered planes & crisp moonlit rim bevels!
function createAngularRockGeo(sx, sy, sz, seed) {
  // Low-to-mid subdivision with planar clipping creates authentic angular chiseled fieldstones (not round blobs!)
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);
    const n =
      1.0 +
      0.18 * Math.sin(vx * 3.4 + seed) * Math.cos(vz * 3.1 - seed * 0.7) +
      0.14 * Math.cos(vy * 4.2 + vx * 2.5 + seed);
    vx *= n;
    vy *= n;
    vz *= n;
    // Slight chiseled flat top ledge & firmly grounded flat base
    if (vy > 0.58) vy = 0.58 + (vy - 0.58) * 0.35;
    if (vy < -0.22) vy *= 0.55;
    pos.setXYZ(i, vx * sx, vy * sy, vz * sz);
  }
  geo.computeVertexNormals();
  return geo;
}

// Flat, irregular weathered dry-stone slab block (for the historic right-crest field wall!)
function createFlatDryStoneBlockGeo(w, h, d, rng) {
  const geo = new THREE.BoxGeometry(w, h, d, 3, 2, 2);
  const pos = geo.attributes.position;
  const p1 = rng() * 10;
  const p2 = rng() * 10;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Subtle natural chiseled taper toward top & slight edge beveling (flat slab, NOT round pebble!)
    const nx = x / (w * 0.5);
    const ny = y / (h * 0.5);
    const nz = z / (d * 0.5);
    const cornerChamfer = 1.0 - 0.08 * Math.max(0, Math.abs(nx) * Math.abs(nz) - 0.5);
    const topPinch = ny > 0.3 ? 0.94 : 1.0;
    const chip =
      0.012 * Math.sin(x * 16.0 + p1) * Math.cos(z * 14.0 + p2) +
      0.008 * Math.cos(y * 18.0 + p1);
    pos.setXYZ(
      i,
      x * cornerChamfer * topPinch + chip,
      y + chip * 0.5,
      z * cornerChamfer * topPinch + chip
    );
  }
  geo.computeVertexNormals();
  return geo;
}

function createBouldersAndStoneWall(rng) {
  const group = new THREE.Group();
  group.name = 'BouldersAndStoneWall';

  const rockTex = createMossyRockTexture(rng);
  const rockMat = new THREE.MeshStandardMaterial({
    map: rockTex,
    roughness: 0.93,
    metalness: 0.05,
    // Subtle cool moonlit rim lift so angular boulder faces pop against dark meadow grass
    emissive: 0x0b1322,
    emissiveIntensity: 0.35,
  });

  const wallMatA = new THREE.MeshStandardMaterial({
    map: rockTex,
    color: 0x9aa6b8,
    roughness: 0.95,
    metalness: 0.04,
    emissive: 0x0a1120,
    emissiveIntensity: 0.32,
  });
  const wallMatB = new THREE.MeshStandardMaterial({
    map: rockTex,
    color: 0x7a8598,
    roughness: 0.96,
    metalness: 0.04,
    emissive: 0x080e1a,
    emissiveIntensity: 0.28,
  });

  // Angular chiseled mossy hillside boulders matching reference painting foreground rocks
  const boulderSpecs = [
    { x: -1.65, z: 2.35, sx: 0.62, sy: 0.30, sz: 0.44, ry: 0.42 },
    { x: -3.15, z: -0.82, sx: 0.52, sy: 0.28, sz: 0.38, ry: 1.18 },
    { x: 0.85, z: 2.75, sx: 0.46, sy: 0.22, sz: 0.36, ry: -0.52 },
    { x: 3.45, z: 2.15, sx: 0.66, sy: 0.31, sz: 0.48, ry: 0.85 },
    { x: 3.92, z: -0.18, sx: 0.44, sy: 0.22, sz: 0.34, ry: 2.05 },
    { x: -0.78, z: -1.62, sx: 0.48, sy: 0.24, sz: 0.36, ry: -1.08 },
    { x: 4.38, z: 0.88, sx: 0.40, sy: 0.20, sz: 0.30, ry: 0.32 },
    { x: -4.25, z: 0.65, sx: 0.58, sy: 0.29, sz: 0.42, ry: 1.68 },
  ];

  for (let b = 0; b < boulderSpecs.length; b++) {
    const spec = boulderSpecs[b];
    const geo = createAngularRockGeo(spec.sx, spec.sy, spec.sz, b * 3.17 + 0.6);
    const mesh = new THREE.Mesh(geo, rockMat);
    const groundY = getTerrainY(spec.x, spec.z);
    mesh.position.set(spec.x, groundY + spec.sy * 0.28, spec.z);
    mesh.rotation.y = spec.ry;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Flat, irregular weathered dry-stone field wall curving along the right hill crest near the Oak Tree
  const wallGroup = new THREE.Group();
  wallGroup.name = 'WeatheredDryStoneWall';

  const wallStart = new THREE.Vector2(2.98, -1.02);
  const wallEnd = new THREE.Vector2(4.72, -1.38);
  const wallAngle = Math.atan2(wallEnd.y - wallStart.y, wallEnd.x - wallStart.x);

  const courses = 4;
  for (let row = 0; row < courses; row++) {
    // Tighter irregular running-bond stone slabs (wider flat slabs, flatter capstones on top!)
    const isCapstone = row === courses - 1;
    let cursor = row % 2 === 0 ? 0.0 : 0.06;
    while (cursor < 0.96) {
      const span = (isCapstone ? 0.14 : 0.11) + rng() * 0.08;
      const t = Math.min(0.98, cursor + span * 0.5);
      cursor += span + 0.008;

      // Occasional weathered gap on top capstone course for medieval authenticity
      if (isCapstone && rng() < 0.16) continue;

      const wx = wallStart.x + (wallEnd.x - wallStart.x) * t + (rng() - 0.5) * 0.025;
      const wz = wallStart.y + (wallEnd.y - wallStart.y) * t + Math.sin(t * Math.PI) * 0.14 + (rng() - 0.5) * 0.025;
      const courseH = isCapstone ? 0.082 : 0.105;
      const wy = getTerrainY(wx, wz) + row * 0.102 + courseH * 0.42;

      const sw = span * 1.72;
      const sh = courseH * (0.85 + rng() * 0.25);
      const sd = (isCapstone ? 0.30 : 0.27) + (rng() - 0.5) * 0.05;

      const blockGeo = createFlatDryStoneBlockGeo(sw, sh, sd, rng);
      const stone = new THREE.Mesh(blockGeo, rng() > 0.45 ? wallMatA : wallMatB);
      stone.position.set(wx, wy, wz);
      stone.rotation.set(
        (rng() - 0.5) * 0.06,
        -wallAngle + (rng() - 0.5) * 0.10,
        (rng() - 0.5) * 0.07
      );
      stone.castShadow = true;
      stone.receiveShadow = true;
      wallGroup.add(stone);
    }
  }
  group.add(wallGroup);

  return group;
}

// ============================================================================
// d) CALM PLANAR-REFLECTION VALLEY LAKE AT (2.4, -5.55, -27.6)
// ============================================================================
function createValleyLake(uTime) {
  const group = new THREE.Group();
  group.name = 'MoonlitValleyLake';

  const lakeGeo = new THREE.CircleGeometry(12.2, 48);
  const reflector = new Reflector(lakeGeo, {
    clipBias: 0.004,
    textureWidth: 512,
    textureHeight: 512,
    color: 0x2e4260,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(2.4, -5.55, -27.6);
  reflector.name = 'ValleyLakeReflector';
  group.add(reflector);

  const overlayGeo = new THREE.CircleGeometry(12.2, 48);
  const overlayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        float r1 = sin(vWorldPos.x * 1.45 + uTime * 0.85) * cos(vWorldPos.z * 1.85 - uTime * 0.65);
        float r2 = sin((vWorldPos.x - vWorldPos.z) * 2.4 + uTime * 1.25);
        float ripple = (r1 * 0.6 + r2 * 0.4) * 0.5 + 0.5;

        vec3 baseWater = vec3(0.0028, 0.0076, 0.0235);
        vec3 moonSheen = vec3(0.026, 0.045, 0.092) * pow(ripple, 3.4) * 0.40;
        vec3 col = baseWater + moonSheen;

        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(0.0092 * dist, 2.0));
        col = mix(col, vec3(0.0038, 0.0092, 0.038), clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.52);
      }
    `,
  });

  const waterOverlay = new THREE.Mesh(overlayGeo, overlayMat);
  waterOverlay.rotation.x = -Math.PI / 2;
  waterOverlay.position.set(2.4, -5.532, -27.6);
  waterOverlay.renderOrder = 1;
  group.add(waterOverlay);

  return group;
}

// ============================================================================
// e) LUSH GPU-INSTANCED MEADOW: 7,600 GRASS BLADES + 340 READABLE 5-PETAL
//    WHITE & PALE-BLUE WILDFLOWERS (NO HARSH GLOWING DOT-ORBS!)
// ============================================================================
function createCurvedGrassBladeGeometry() {
  const segments = 4;
  const baseWidth = 0.030;
  const height = 0.23;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const w = baseWidth * (1 - t * 0.92);
    const y = t * height;
    const archZ = t * t * 0.062;

    if (i < segments) {
      positions.push(-w * 0.5, y, archZ);
      uvs.push(0, t);
      positions.push(w * 0.5, y, archZ);
      uvs.push(1, t);
    } else {
      positions.push(0, y, archZ + 0.010);
      uvs.push(0.5, 1);
    }
  }

  for (let i = 0; i < segments - 1; i++) {
    const row = i * 2;
    indices.push(row, row + 1, row + 2);
    indices.push(row + 1, row + 3, row + 2);
  }
  const topRow = (segments - 1) * 2;
  indices.push(topRow, topRow + 1, topRow + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Crisp, clearly readable 5-petal rounded anime meadow wildflower blossom!
function createFivePetalFlowerGeometry() {
  const positions = [];
  const normals = [];
  const indices = [];
  const petals = 5;
  let vertOffset = 0;

  for (let p = 0; p < petals; p++) {
    const ang = (p / petals) * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const tx = -sa;
    const tz = ca;

    const rInner = 0.014;
    const rMid = 0.044;
    const rOuter = 0.068;
    const rTip = 0.078;
    const halfW = 0.022;
    const tipW = 0.014;

    // 5-vertex rounded obovate petal tilted gently up in an open cup
    const pts = [
      [ca * rInner, 0.002, sa * rInner],
      [ca * rMid - tx * halfW, 0.010, sa * rMid - tz * halfW],
      [ca * rOuter - tx * tipW, 0.014, sa * rOuter - tz * tipW],
      [ca * rTip, 0.014, sa * rTip],
      [ca * rOuter + tx * tipW, 0.014, sa * rOuter + tz * tipW],
      [ca * rMid + tx * halfW, 0.010, sa * rMid + tz * halfW],
    ];

    for (const pt of pts) {
      positions.push(pt[0], pt[1], pt[2]);
      normals.push(0, 1, 0);
    }
    // Fan triangles from petal base
    indices.push(vertOffset, vertOffset + 1, vertOffset + 2);
    indices.push(vertOffset, vertOffset + 2, vertOffset + 3);
    indices.push(vertOffset, vertOffset + 3, vertOffset + 4);
    indices.push(vertOffset, vertOffset + 4, vertOffset + 5);
    vertOffset += 6;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function createInstancedMeadow(uTime, uLanternFlicker, rng) {
  const group = new THREE.Group();
  group.name = 'InstancedMeadow';

  // --- 1) 8,400 Dense Wind-Swaying Curved Nocturnal Grass Blades (1 draw call!) ---
  const grassCount = 8400;
  const bladeGeo = createCurvedGrassBladeGeometry();
  const seeds = new Float32Array(grassCount * 4);
  const dummy = new THREE.Object3D();

  const grassMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime,
      uLanternFlicker,
      uLanternPos: { value: new THREE.Vector3(LANTERN_X, getTerrainY(LANTERN_X, LANTERN_Z) + 0.25, LANTERN_Z) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec4 aSeed; // x: phase, y: tint, z: scaleH, w: windAmp
      varying float vHeight;
      varying float vTint;
      varying vec3 vWorldPos;

      void main() {
        vHeight = uv.y;
        vTint = aSeed.y;

        vec3 localPos = position;
        vec4 instWorldOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);

        // Sweeping midnight hillside breeze anchored at grass root
        float wave1 = sin(uTime * 1.48 + instWorldOrigin.x * 0.68 + instWorldOrigin.z * 0.54 + aSeed.x);
        float wave2 = cos(uTime * 2.35 + instWorldOrigin.x * 1.28 - instWorldOrigin.z * 0.88 + aSeed.x * 1.6);
        float sway = (wave1 * 0.060 + wave2 * 0.024) * aSeed.w * (uv.y * uv.y);

        localPos.x += sway;
        localPos.z += sway * 0.58;

        vec4 worldPos = modelMatrix * instanceMatrix * vec4(localPos, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLanternFlicker;
      uniform vec3 uLanternPos;
      varying float vHeight;
      varying float vTint;
      varying vec3 vWorldPos;

      void main() {
        // STRICT LINEAR RGB velvety nocturnal forest-moss greens
        vec3 rootCol = vec3(0.0040, 0.0105, 0.0082);
        vec3 midCol  = vec3(0.0115, 0.0295, 0.0190);
        vec3 tipCol  = vec3(0.0235, 0.0530, 0.0310);

        vec3 col = mix(rootCol, midCol, smoothstep(0.0, 0.55, vHeight));
        col = mix(col, tipCol, smoothstep(0.42, 1.0, vHeight));
        col *= (0.76 + 0.46 * vTint);

        // Cool Makoto Shinkai silver-blue moonlight rim kiss on upper grass tips
        col += vec3(0.0085, 0.0155, 0.0280) * pow(vHeight, 2.0);

        // Soft intimate warm lantern glow localized beside Asta's blanket (never harsh orange!)
        float dLantern = length(vWorldPos.xz - uLanternPos.xz);
        float lanternPool = exp(-dLantern * dLantern * 0.52) * uLanternFlicker;
        col += vec3(0.052, 0.028, 0.007) * lanternPool * (0.30 + 0.70 * vHeight);

        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(0.0092 * dist, 2.0));
        col = mix(col, vec3(0.0038, 0.0092, 0.038), clamp(fogF, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
  grassMesh.name = 'InstancedGrassMeadow';
  grassMesh.frustumCulled = false;

  let placed = 0;
  let attempts = 0;
  while (placed < grassCount && attempts < grassCount * 6) {
    attempts++;
    const angle = rng() * Math.PI * 2;
    const normR = Math.pow(rng(), 0.60);
    const rx = 8.8;
    const rz = 6.8;
    const x = 0.55 + Math.cos(angle) * normR * rx;
    const z = 1.55 + Math.sin(angle) * normR * rz;

    const pathD = getFootpathDist(x, z);
    if (pathD < 0.34 + rng() * 0.16) continue;
    if (Math.hypot(x - 1.55, z - 0.45) < 0.66) continue;
    if (Math.hypot(x - 4.9, z + 1.6) < 0.44) continue;

    const y = getTerrainY(x, z);
    const edgeFade = smoothstep(1.02, 0.66, normR);
    const pathFade = smoothstep(0.32, 0.66, pathD);
    const hScale = (0.68 + rng() * 0.64) * (0.45 + 0.55 * edgeFade) * (0.55 + 0.45 * pathFade);
    const wScale = 0.80 + rng() * 0.48;

    dummy.position.set(x, y - 0.015, z);
    dummy.rotation.set(
      (rng() - 0.5) * 0.30,
      rng() * Math.PI * 2,
      (rng() - 0.5) * 0.30
    );
    dummy.scale.set(wScale, hScale, wScale);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(placed, dummy.matrix);

    seeds[placed * 4] = rng() * Math.PI * 2;
    seeds[placed * 4 + 1] = rng();
    seeds[placed * 4 + 2] = hScale;
    seeds[placed * 4 + 3] = 0.65 + rng() * 0.72;
    placed++;
  }

  for (let i = placed; i < grassCount; i++) {
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
  }
  bladeGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  grassMesh.instanceMatrix.needsUpdate = true;
  group.add(grassMesh);

  // --- 2) 380 Crisp Readable 5-Petal White & Pale Moonlit-Blue Meadow Wildflowers ---
  const daisyCount = 380;
  const petalGeo = createFivePetalFlowerGeometry();
  const petalMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x2a3b58,
    emissiveIntensity: 0.36,
    roughness: 0.66,
    side: THREE.DoubleSide,
  });

  const centerGeo = new THREE.SphereGeometry(0.019, 8, 6);
  centerGeo.scale(1, 0.55, 1);
  const centerMat = new THREE.MeshStandardMaterial({
    color: 0xf4c44e,
    emissive: 0x5c3c0a,
    emissiveIntensity: 0.42,
    roughness: 0.72,
  });

  const stemGeo = new THREE.CylinderGeometry(0.0045, 0.006, 0.16, 4);
  stemGeo.translate(0, -0.08, 0);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x1b3322, roughness: 0.92 });

  const petalMesh = new THREE.InstancedMesh(petalGeo, petalMat, daisyCount);
  const centerMesh = new THREE.InstancedMesh(centerGeo, centerMat, daisyCount);
  const stemMesh = new THREE.InstancedMesh(stemGeo, stemMat, daisyCount);
  petalMesh.name = 'MeadowWildflowerPetals';
  centerMesh.name = 'MeadowWildflowerCenters';
  stemMesh.name = 'MeadowWildflowerStems';

  // White & pale moonlit periwinkle-blue flower tones matching reference painting's foreground daisies!
  const flowerTints = [
    new THREE.Color(0xf2f6ff), // crisp moonlit white
    new THREE.Color(0xdbe8ff), // pale moonlit sky-blue
    new THREE.Color(0xe6eeff), // cool pearl white
    new THREE.Color(0xc8dcff), // soft periwinkle wildflower
  ];

  const upVec = new THREE.Vector3(0, 1, 0);
  const qAlign = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();

  let dPlaced = 0;
  attempts = 0;
  while (dPlaced < daisyCount && attempts < daisyCount * 8) {
    attempts++;
    const angle = rng() * Math.PI * 2;
    const normR = Math.pow(rng(), 0.56);
    const x = 0.5 + Math.cos(angle) * normR * 7.6;
    const z = 2.05 + Math.sin(angle) * normR * 5.6;

    if (getFootpathDist(x, z) < 0.44) continue;
    if (Math.hypot(x - 1.55, z - 0.45) < 0.78) continue;
    if (Math.hypot(x - 4.9, z + 1.6) < 0.65) continue;

    const y = getTerrainY(x, z);
    const stemH = 0.08 + rng() * 0.085;
    // Slightly fuller blossoms in near foreground for crisp 5-petal legibility
    const fgBoost = 1.0 + 0.26 * smoothstep(1.2, 4.4, z);
    const s = (0.82 + rng() * 0.58) * fgBoost;

    const normal = getTerrainNormal(x, z);
    // Tilt gently toward camera/sky so the 5-petal blossom face reads crisply!
    normal.lerp(new THREE.Vector3(0, 0.92, 0.39), 0.52).normalize();
    qAlign.setFromUnitVectors(upVec, normal);
    qSpin.setFromAxisAngle(upVec, rng() * Math.PI * 2);

    dummy.position.set(x, y + stemH, z);
    dummy.quaternion.copy(qAlign).multiply(qSpin);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();

    petalMesh.setMatrixAt(dPlaced, dummy.matrix);
    petalMesh.setColorAt(dPlaced, flowerTints[Math.floor(rng() * flowerTints.length)]);
    centerMesh.setMatrixAt(dPlaced, dummy.matrix);
    stemMesh.setMatrixAt(dPlaced, dummy.matrix);
    dPlaced++;
  }
  petalMesh.instanceMatrix.needsUpdate = true;
  if (petalMesh.instanceColor) petalMesh.instanceColor.needsUpdate = true;
  centerMesh.instanceMatrix.needsUpdate = true;
  stemMesh.instanceMatrix.needsUpdate = true;
  group.add(petalMesh, centerMesh, stemMesh);

  return group;
}

// ============================================================================
// f) HERO SCULPTED NIGHT OAK TREE (x=4.9, z=-1.6) — ARTICULATED BRANCHES +
//    AIRY ALPHA-CUTOUT OAK LEAF CLUSTERS WITH SKY PEEK-THROUGH & MOONLIT RIM!
// ============================================================================
function createBarkTexture(rng) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#332b2c';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 140; i++) {
    const x = rng() * 256;
    ctx.strokeStyle = rng() > 0.45 ? '#1c1718' : '#4a4042';
    ctx.lineWidth = 1.5 + rng() * 3.0;
    ctx.globalAlpha = 0.58;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rng() - 0.5) * 14, 85, x + (rng() - 0.5) * 14, 170, x + (rng() - 0.5) * 8, 256);
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 4);
  return tex;
}

// Procedural 512x512 serrated oak leaf-sprig cluster texture with crisp open sky peek-through gaps!
function createOakLeafSprigTexture(rng) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Draw 26 organic overlapping lobed oak leaves arranged in an airy botanical spray
  const drawOakLeaf = (x, y, rot, len, wid, shade) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = shade;

    // 5-lobed organic oak leaf silhouette
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-wid * 0.4, -len * 0.18, -wid * 0.95, -len * 0.25, -wid * 0.65, -len * 0.42);
    ctx.bezierCurveTo(-wid * 1.08, -len * 0.55, -wid * 0.85, -len * 0.78, -wid * 0.42, -len * 0.82);
    ctx.bezierCurveTo(-wid * 0.28, -len * 1.02, wid * 0.28, -len * 1.02, wid * 0.42, -len * 0.82);
    ctx.bezierCurveTo(wid * 0.85, -len * 0.78, wid * 1.08, -len * 0.55, wid * 0.65, -len * 0.42);
    ctx.bezierCurveTo(wid * 0.95, -len * 0.25, wid * 0.4, -len * 0.18, 0, 0);
    ctx.closePath();
    ctx.fill();

    // Faint leaf vein highlight
    ctx.strokeStyle = 'rgba(210, 235, 220, 0.18)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.08);
    ctx.lineTo(0, -len * 0.85);
    ctx.stroke();
    ctx.restore();
  };

  // Delicate dark twigs radiating inside the leaf cluster
  ctx.strokeStyle = '#3b3738';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 430);
  ctx.quadraticCurveTo(252, 310, 256, 190);
  ctx.moveTo(255, 340);
  ctx.lineTo(155, 240);
  ctx.moveTo(255, 330);
  ctx.lineTo(360, 235);
  ctx.stroke();

  // Outer airy ring of leaves (leaves real negative space around perimeter for sky peek-through!)
  const shades = ['#92a896', '#a8bfa8', '#bcd2ba', '#7f9686', '#cddfc9'];
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const rad = 42 + rng() * 112;
    const lx = 256 + Math.cos(ang) * rad;
    const ly = 260 + Math.sin(ang) * rad * 0.86;
    const leafRot = ang + Math.PI * 0.5 + (rng() - 0.5) * 0.55;
    const len = 72 + rng() * 52;
    const wid = 34 + rng() * 20;
    drawOakLeaf(lx, ly, leafRot, len, wid, shades[Math.floor(rng() * shades.length)]);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Crossed curved 2-card botanical sprig geometry (looks full & airy from EVERY orbit angle!)
function createCrossedSprigCardGeo() {
  const positions = [];
  const uvs = [];
  const indices = [];

  const cards = [
    { rotY: 0, tiltX: 0.14 },
    { rotY: Math.PI * 0.52, tiltX: -0.12 },
  ];

  let vOff = 0;
  for (const card of cards) {
    const cy = Math.cos(card.rotY);
    const sy = Math.sin(card.rotY);
    const pts = [
      [-0.5, -0.45, 0.06],
      [0.5, -0.45, 0.06],
      [0.5, 0.55, -0.04],
      [-0.5, 0.55, -0.04],
    ];
    const uvPts = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (let i = 0; i < 4; i++) {
      const [lx, ly, lz] = pts[i];
      const rx = lx * cy + lz * sy;
      const rz = -lx * sy + lz * cy;
      positions.push(rx, ly + lz * card.tiltX, rz);
      uvs.push(uvPts[i][0], uvPts[i][1]);
    }
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createTaperedBranchGeometry(points, rStart, rEnd, tubularSegments = 14, radialSegments = 8) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const pt = new THREE.Vector3();
  const nrm = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const u = i / tubularSegments;
    curve.getPointAt(u, pt);
    const flare = u < 0.15 ? 1.0 + 0.32 * Math.pow(1 - u / 0.15, 2) : 1.0;
    const radius = (rStart * (1 - u) + rEnd * u) * flare;

    const N = frames.normals[i];
    const B = frames.binormals[i];

    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);

      nrm.set(
        cos * N.x + sin * B.x,
        cos * N.y + sin * B.y,
        cos * N.z + sin * B.z
      ).normalize();

      positions.push(pt.x + radius * nrm.x, pt.y + radius * nrm.y, pt.z + radius * nrm.z);
      normals.push(nrm.x, nrm.y, nrm.z);
      uvs.push(j / radialSegments, u);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = (i + 1) * (radialSegments + 1) + j;
      const c = (i + 1) * (radialSegments + 1) + (j + 1);
      const d = i * (radialSegments + 1) + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createNightOakTree(uTime, rng) {
  const tree = new THREE.Group();
  tree.name = 'SculptedNightOakTree';

  const tx = 4.9;
  const tz = -1.6;
  const ty = getTerrainY(tx, tz);
  tree.position.set(tx, ty - 0.08, tz);

  // Moonlit cool-rim bark material (never a flat pitch-black silhouette!)
  const barkMat = new THREE.MeshStandardMaterial({
    map: createBarkTexture(rng),
    roughness: 0.90,
    metalness: 0.03,
    emissive: 0x0b1018,
    emissiveIntensity: 0.25,
  });

  // 1) Gnarled curving main trunk + exposed flared hillside roots
  const trunkPts = [
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(-0.07, 0.55, 0.04),
    new THREE.Vector3(-0.15, 1.15, -0.02),
    new THREE.Vector3(-0.08, 1.72, -0.06),
  ];
  const trunk = new THREE.Mesh(createTaperedBranchGeometry(trunkPts, 0.23, 0.125, 16, 10), barkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  const rootDirs = [
    [-0.56, -0.14, 0.32], [0.48, -0.10, 0.36], [-0.38, -0.16, -0.45], [0.46, -0.12, -0.40],
  ];
  for (const [rx, ry, rz] of rootDirs) {
    const rPts = [
      new THREE.Vector3(rx * 0.18, 0.28, rz * 0.18),
      new THREE.Vector3(rx * 0.58, 0.06, rz * 0.58),
      new THREE.Vector3(rx, ry, rz),
    ];
    const rootMesh = new THREE.Mesh(createTaperedBranchGeometry(rPts, 0.092, 0.026, 8, 6), barkMat);
    rootMesh.castShadow = true;
    rootMesh.receiveShadow = true;
    tree.add(rootMesh);
  }

  // 2) Articulated spreading primary boughs + visible secondary forked limbs!
  const boughSpecs = [
    // Sweeping iconic left-facing bough reaching out over the stone wall & meadow
    { pts: [[-0.10, 1.38, -0.02], [-0.66, 1.70, 0.14], [-1.32, 1.88, 0.22], [-1.82, 2.02, 0.14]], r0: 0.10, r1: 0.022 },
    // Secondary fork off left bough
    { pts: [[-0.76, 1.72, 0.15], [-1.18, 2.18, -0.16], [-1.58, 2.48, -0.34]], r0: 0.055, r1: 0.016 },
    { pts: [[-1.12, 1.84, 0.20], [-1.42, 1.94, 0.62], [-1.68, 2.06, 0.82]], r0: 0.048, r1: 0.015 },
    // Upper-left arching crown bough + sub-fork
    { pts: [[-0.10, 1.64, -0.05], [-0.56, 2.22, -0.18], [-1.06, 2.72, -0.22], [-1.38, 3.04, -0.14]], r0: 0.092, r1: 0.020 },
    { pts: [[-0.64, 2.30, -0.19], [-0.88, 2.86, 0.18], [-1.05, 3.20, 0.34]], r0: 0.050, r1: 0.014 },
    // Central-top crown leader + twin forks
    { pts: [[-0.08, 1.66, -0.06], [0.06, 2.32, -0.04], [-0.08, 2.94, 0.05], [0.06, 3.38, 0.02]], r0: 0.096, r1: 0.020 },
    { pts: [[0.02, 2.48, -0.02], [-0.40, 3.02, -0.08], [-0.62, 3.42, -0.06]], r0: 0.052, r1: 0.015 },
    { pts: [[0.00, 2.66, 0.01], [0.46, 3.06, 0.16], [0.72, 3.28, 0.22]], r0: 0.048, r1: 0.014 },
    // Right spreading boughs + fork
    { pts: [[-0.04, 1.48, -0.04], [0.58, 1.84, 0.12], [1.18, 2.08, 0.18], [1.58, 2.22, 0.10]], r0: 0.092, r1: 0.020 },
    { pts: [[0.68, 1.88, 0.14], [1.06, 2.42, -0.18], [1.34, 2.74, -0.38]], r0: 0.052, r1: 0.015 },
    // Depth boughs (back-left, front-right, back-right)
    { pts: [[-0.08, 1.54, -0.06], [-0.48, 2.02, -0.62], [-0.92, 2.42, -1.08]], r0: 0.080, r1: 0.018 },
    { pts: [[-0.04, 1.45, 0.02], [0.40, 1.88, 0.58], [0.80, 2.28, 0.98]], r0: 0.078, r1: 0.018 },
    { pts: [[-0.04, 1.60, -0.08], [0.44, 2.18, -0.58], [0.90, 2.66, -0.96]], r0: 0.078, r1: 0.018 },
  ];

  for (const b of boughSpecs) {
    const pts = b.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const mesh = new THREE.Mesh(createTaperedBranchGeometry(pts, b.r0, b.r1, 10, 7), barkMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    tree.add(mesh);
  }

  // 3) AIRY LAYERED OAK LEAF CLUSTERS (380 GPU-instanced alpha-cutout serrated oak sprigs!)
  // Real starry sky peek-through + Makoto Shinkai moonlit cool-silver top-left rim highlights!
  const canopyGroup = new THREE.Group();
  canopyGroup.name = 'OakCanopy';

  const sprigTex = createOakLeafSprigTexture(rng);
  const sprigGeo = createCrossedSprigCardGeo();

  // Canopy shelf anchor centers (clustered organically along the 13 branch tips & shelves with open gaps!)
  const shelfCenters = [
    // Sweeping lower-left shelf reaching over dry-stone wall
    [-1.82, 2.12, 0.14, 0.72], [-1.36, 2.04, 0.36, 0.68], [-1.10, 2.06, -0.20, 0.62],
    [-1.62, 2.14, 0.72, 0.58], [-1.54, 2.52, -0.28, 0.66],
    // Mid-left & upper-left moonlit boughs
    [-1.32, 2.98, -0.10, 0.68], [-0.98, 2.62, 0.32, 0.65], [-0.92, 2.48, -0.82, 0.66],
    [-1.02, 3.22, 0.24, 0.62], [-0.62, 3.38, -0.06, 0.66],
    // Crown summit (airy undulating oak dome)
    [-0.08, 3.52, 0.04, 0.70], [0.42, 3.32, 0.10, 0.64], [0.06, 3.16, -0.44, 0.62],
    [-0.24, 2.74, 0.16, 0.66], [0.22, 2.66, -0.24, 0.66],
    // Right spreading & back boughs
    [0.86, 2.24, 0.20, 0.68], [1.46, 2.34, 0.08, 0.66], [1.26, 2.76, -0.34, 0.64],
    [0.82, 2.34, 0.90, 0.60], [0.84, 2.72, -0.88, 0.62], [0.32, 2.36, 0.74, 0.58],
    [-0.44, 2.38, -0.92, 0.60],
  ];

  const sprigCount = 380;
  const sprigSeeds = new Float32Array(sprigCount * 4); // x: phase, y: crownLift(0..1), z: moonExposure(0..1), w: toneJitter
  const dummy = new THREE.Object3D();

  const foliageMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime,
      uMap: { value: sprigTex },
      uMoonDir: { value: MOON_DIR.clone() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec4 aSeed;
      varying vec2 vUv;
      varying vec4 vSeed;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec3 pos = position;

        // Gentle midnight leaf-cluster breeze flutter
        float flutter = sin(uTime * 1.45 + aSeed.x + pos.x * 2.5) * 0.024 * (0.4 + uv.y * 0.6);
        pos.x += flutter;
        pos.z += flutter * 0.6;

        vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec4 vSeed;
      varying vec3 vWorldPos;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        // Alpha-cutout serrated oak leaf silhouettes -> REAL starry sky peek-through!
        if (tex.a < 0.42) discard;

        float crownLift = vSeed.y;
        float moonExp   = vSeed.z;
        float jitter    = vSeed.w;

        // Strict linear RGB nocturnal oak canopy palette (shadow interior -> moonlit forest -> silver-blue rim!)
        vec3 shadowCol  = vec3(0.0045, 0.0110, 0.0085);
        vec3 midCol     = vec3(0.0155, 0.0325, 0.0205);
        vec3 moonTopCol = vec3(0.0280, 0.0520, 0.0345);
        vec3 moonRimCol = vec3(0.0380, 0.0640, 0.0920); // cool silver-periwinkle Makoto Shinkai moonlight rim!

        float shade = clamp(crownLift * 0.62 + vUv.y * 0.38, 0.0, 1.0);
        vec3 col = mix(shadowCol, midCol, smoothstep(0.08, 0.65, shade));
        col = mix(col, moonTopCol, smoothstep(0.45, 1.0, moonExp) * 0.85);
        col *= (0.78 + 0.42 * jitter) * (0.72 + 0.42 * tex.g);

        // Crisp cool silver-blue moonlight highlight along upper-left facing oak crown edges!
        float rimMask = smoothstep(0.55, 1.0, moonExp) * smoothstep(0.42, 0.98, vUv.y);
        col += moonRimCol * rimMask * 0.78;

        // Match exponential night fog
        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(0.0092 * dist, 2.0));
        col = mix(col, vec3(0.0038, 0.0092, 0.038), clamp(fogF, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const foliageMesh = new THREE.InstancedMesh(sprigGeo, foliageMat, sprigCount);
  foliageMesh.name = 'AiryOakFoliage';
  foliageMesh.castShadow = true;
  foliageMesh.customDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: sprigTex,
    alphaTest: 0.42,
  });
  foliageMesh.frustumCulled = false;

  for (let i = 0; i < sprigCount; i++) {
    const shelf = shelfCenters[i % shelfCenters.length];
    const [sx, sy, sz, sr] = shelf;

    // Scatter sprigs organically around each branch shelf tip
    const u = rng() * Math.PI * 2;
    const v = (rng() - 0.5) * 2.0;
    const rr = Math.pow(rng(), 0.55) * sr;
    const px = sx + Math.cos(u) * rr * 1.15;
    const py = sy + v * sr * 0.56;
    const pz = sz + Math.sin(u) * rr * 1.05;

    const scale = 0.44 + rng() * 0.34;
    dummy.position.set(px, py, pz);
    dummy.rotation.set(
      (rng() - 0.5) * 0.7,
      rng() * Math.PI * 2,
      (rng() - 0.5) * 0.7
    );
    dummy.scale.set(scale, scale * (0.85 + rng() * 0.25), scale);
    dummy.updateMatrix();
    foliageMesh.setMatrixAt(i, dummy.matrix);

    // Compute canopy height factor & directional exposure toward upper-left Crescent Moon (-x, +y, -z)
    const crownLift = clamp((py - 1.75) / 1.85, 0, 1);
    const localNorm = new THREE.Vector3(px, (py - 2.35) * 1.4, pz).normalize();
    const moonDot = clamp(localNorm.dot(MOON_DIR) * 0.65 + 0.55, 0, 1);
    const moonExp = clamp(moonDot * (0.45 + 0.55 * crownLift), 0, 1);

    sprigSeeds[i * 4] = rng() * Math.PI * 2;
    sprigSeeds[i * 4 + 1] = crownLift;
    sprigSeeds[i * 4 + 2] = moonExp;
    sprigSeeds[i * 4 + 3] = rng();
  }
  sprigGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(sprigSeeds, 4));
  foliageMesh.instanceMatrix.needsUpdate = true;
  canopyGroup.add(foliageMesh);

  tree.add(canopyGroup);
  return { tree, canopyGroup };
}

// Painterly valley broadleaf groves & organic hedgerow strips (ZERO sharp black cones or smooth marbles!)
function createValleyGrovesAndMist(uTime, rng) {
  const group = new THREE.Group();
  group.name = 'ValleyGrovesAndMist';

  // Irregular bumpy tree-crown cluster geometry (natural silhouette, never smooth marbles or black cones!)
  const crownGeo = new THREE.SphereGeometry(0.65, 10, 8);
  const pos = crownGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const bump = 1.0 + 0.24 * Math.sin(vx * 5.2) * Math.cos(vz * 4.8) + 0.14 * Math.sin(vy * 6.0);
    pos.setXYZ(i, vx * 1.28 * bump, (vy < 0 ? vy * 0.60 : vy * 0.85) * bump, vz * 1.18 * bump);
  }
  crownGeo.computeVertexNormals();

  const groveMatDark = new THREE.MeshStandardMaterial({ color: 0x13231d, roughness: 0.95, metalness: 0.0 });
  const groveMatMid = new THREE.MeshStandardMaterial({ color: 0x1b3025, roughness: 0.92, metalness: 0.0 });

  const groveSpecs = [
    // Soft valley woodland clusters tucked cleanly along patchwork farmland borders
    [-23.2, -13.2, 1.05], [-19.4, -12.4, 0.86], [-11.5, -13.8, 0.80],
    [-25.5, -16.8, 1.05], [-8.8, -15.4, 0.76], [-6.0, -17.8, 0.78],
    [-24.0, -21.2, 0.96], [-27.2, -25.0, 1.12], [-20.0, -26.8, 0.88],
    [-7.6, -28.6, 0.82], [-18.4, -32.6, 0.92], [-11.8, -35.0, 0.88],
    [-4.6, -33.6, 0.84], [1.8, -34.2, 0.88], [9.6, -32.2, 0.94],
    [14.2, -25.8, 0.96], [16.0, -19.5, 1.05], [11.4, -14.8, 0.92],
    [-29.5, -31.2, 1.18], [-22.2, -36.5, 1.04], [6.2, -36.2, 0.92],
    [18.2, -30.2, 1.08], [-15.2, -12.6, 0.72], [-3.2, -14.2, 0.70],
    // Far left & right valley woodline clusters replacing intrusive black cone pines
    [-33.5, -20.0, 1.35], [-36.0, -28.5, 1.45], [-32.0, -37.0, 1.38],
    [21.5, -20.0, 1.32], [24.5, -28.5, 1.42], [22.0, -36.5, 1.35],
  ];

  const totalPuffs = groveSpecs.length * 4;
  const meshDark = new THREE.InstancedMesh(crownGeo, groveMatDark, totalPuffs);
  const meshMid = new THREE.InstancedMesh(crownGeo, groveMatMid, groveSpecs.length);
  const dummy = new THREE.Object3D();

  let idx = 0;
  for (let i = 0; i < groveSpecs.length; i++) {
    const [gx, gz, gs] = groveSpecs[i];
    const gy = getTerrainY(gx, gz);
    for (let k = 0; k < 4; k++) {
      const ang = (k / 4) * Math.PI * 2 + rng() * 0.9;
      const rad = 0.52 * gs * (0.55 + rng() * 0.65);
      const px = gx + Math.cos(ang) * rad;
      const pz = gz + Math.sin(ang) * rad;
      const py = getTerrainY(px, pz) + 0.28 * gs;
      const s = gs * (0.62 + rng() * 0.48);
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(s * 1.12, s * (0.72 + rng() * 0.30), s);
      dummy.updateMatrix();
      meshDark.setMatrixAt(idx++, dummy.matrix);
    }
    dummy.position.set(gx, gy + 0.52 * gs, gz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(gs * 0.88, gs * 0.76, gs * 0.88);
    dummy.updateMatrix();
    meshMid.setMatrixAt(i, dummy.matrix);
  }
  meshDark.instanceMatrix.needsUpdate = true;
  meshMid.instanceMatrix.needsUpdate = true;
  group.add(meshDark, meshMid);

  // Subtle low Makoto Shinkai valley mist blanket softening the Clover Kingdom town & far farm fields
  const mistGeo = new THREE.PlaneGeometry(92, 42, 1, 1);
  mistGeo.rotateX(-Math.PI / 2);
  const mistMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        // Soft edge fade around the valley basin (valid GLSL ES lo < hi smoothstep bounds!)
        float edgeX = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
        float edgeY = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.25, 1.0, vUv.y));
        float drift = noise2(vec2(vUv.x * 5.0 + uTime * 0.012, vUv.y * 3.5)) * 0.65 +
                      noise2(vec2(vUv.x * 11.0 - uTime * 0.008, vUv.y * 7.0)) * 0.35;
        float alpha = edgeX * edgeY * (0.45 + 0.55 * drift) * 0.20;
        // Strict linear RGB misty indigo-lavender valley veil
        vec3 col = vec3(0.015, 0.025, 0.068);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const mistMesh = new THREE.Mesh(mistGeo, mistMat);
  mistMesh.position.set(-4, -4.45, -31.5);
  mistMesh.renderOrder = 2;
  group.add(mistMesh);

  return group;
}

// ============================================================================
// g) LOW COZY WROUGHT-IRON GROUND LANTERN BESIDE ASTA'S BLANKET (0.68, 0.14)
//    (UNOBSTRUCTED MAKOTO SHINKAI VALLEY VISTA + SOFT INTIMATE WARM GLOW!)
// ============================================================================
function createWoodGrainTexture(rng) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4a3222';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 140; i++) {
    const x = rng() * 256;
    ctx.strokeStyle = rng() > 0.45 ? '#352216' : '#5e402c';
    ctx.lineWidth = 1 + rng() * 2.5;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (rng() - 0.5) * 6, 256);
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createCozyGroundLantern(rng) {
  const group = new THREE.Group();
  group.name = 'CozyGroundLantern';

  const py = getTerrainY(LANTERN_X, LANTERN_Z);
  group.position.set(LANTERN_X, py - 0.02, LANTERN_Z);
  group.rotation.y = 0.42;

  const woodMat = new THREE.MeshStandardMaterial({
    map: createWoodGrainTexture(rng),
    roughness: 0.88,
    metalness: 0.04,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x1e222b,
    roughness: 0.46,
    metalness: 0.72,
  });

  // Low weathered cedar stump plinth (keeps lantern cozy & low — never blocks the valley vista!)
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.12, 12), woodMat);
  plinth.position.y = 0.06;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Sculpted portable wrought-iron camp lantern sitting snugly atop plinth (total height ~0.39m)
  const lanternBody = new THREE.Group();
  lanternBody.position.y = 0.12;
  group.add(lanternBody);

  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.028, 6), ironMat);
  basePlate.position.y = 0.014;
  basePlate.castShadow = true;
  lanternBody.add(basePlate);

  // 4 thin wrought-iron mullions
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.17, 5), ironMat);
    bar.position.set(Math.cos(a) * 0.076, 0.11, Math.sin(a) * 0.076);
    lanternBody.add(bar);
  }

  // Flared hexagonal iron lantern hood + carry bail handle
  const roofRim = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.108, 0.020, 6), ironMat);
  roofRim.position.y = 0.20;
  lanternBody.add(roofRim);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.112, 0.075, 6), ironMat);
  roof.position.y = 0.245;
  roof.castShadow = true;
  lanternBody.add(roof);

  const handleRing = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 6, 12), ironMat);
  handleRing.position.y = 0.295;
  lanternBody.add(handleRing);

  // Frosted warm amber glass panes
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xffd896,
    emissive: 0xff9e3c,
    emissiveIntensity: 0.95,
    transparent: true,
    opacity: 0.54,
    roughness: 0.26,
  });
  const glassChamber = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.062, 0.165, 6), glassMat);
  glassChamber.position.y = 0.11;
  lanternBody.add(glassChamber);

  // Glowing candle core (selective bloom!)
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff8de,
    emissive: 0xffb84a,
    emissiveIntensity: 2.8,
    roughness: 0.2,
  });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), bulbMat);
  bulb.scale.set(0.85, 1.35, 0.85);
  bulb.position.y = 0.105;
  lanternBody.add(bulb);

  // Soft intimate flickering warm PointLight (kisses Asta & blanket gently without washing out the valley!)
  const warmPostLight = new THREE.PointLight(0xffad4e, 1.25, 4.8, 1.75);
  warmPostLight.position.set(0, 0.24, 0);
  group.add(warmPostLight);

  // Subtle radial warm ground light pool hugging the lantern & blanket edge
  const poolCanvas = document.createElement('canvas');
  poolCanvas.width = 256;
  poolCanvas.height = 256;
  const pctx = poolCanvas.getContext('2d');
  const pGrad = pctx.createRadialGradient(128, 128, 4, 128, 128, 124);
  pGrad.addColorStop(0.0, 'rgba(255, 196, 98, 0.48)');
  pGrad.addColorStop(0.38, 'rgba(235, 152, 54, 0.20)');
  pGrad.addColorStop(0.72, 'rgba(175, 98, 32, 0.06)');
  pGrad.addColorStop(1.0, 'rgba(120, 62, 18, 0.0)');
  pctx.fillStyle = pGrad;
  pctx.fillRect(0, 0, 256, 256);

  const poolTex = new THREE.CanvasTexture(poolCanvas);
  poolTex.colorSpace = THREE.SRGBColorSpace;

  const poolGeo = new THREE.PlaneGeometry(3.4, 3.2, 18, 18);
  poolGeo.rotateX(-Math.PI / 2);
  const poolPos = poolGeo.attributes.position;
  for (let i = 0; i < poolPos.count; i++) {
    const wx = poolPos.getX(i) + LANTERN_X + 0.12;
    const wz = poolPos.getZ(i) + LANTERN_Z + 0.08;
    poolPos.setXYZ(i, wx, getTerrainY(wx, wz) + 0.020, wz);
  }
  poolGeo.computeVertexNormals();

  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lightPoolMesh = new THREE.Mesh(poolGeo, poolMat);
  lightPoolMesh.name = 'LanternBakedLightPool';
  lightPoolMesh.renderOrder = 2;

  return { lanternGroup: group, warmPostLight, bulbMat, lightPoolMesh };
}

// ============================================================================
// h) COZY WOVEN PLAID PICNIC BLANKET UNDER CHIBI ASTA AT (1.55, 0.45)
// ============================================================================
function createPicnicBlanket() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#532129';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = 'rgba(22, 30, 48, 0.72)';
  const bandStep = 64;
  for (let i = 0; i < size; i += bandStep) {
    ctx.fillRect(i, 0, 22, size);
    ctx.fillRect(0, i, size, 22);
  }
  ctx.fillStyle = 'rgba(26, 48, 36, 0.48)';
  for (let i = 34; i < size; i += bandStep) {
    ctx.fillRect(i, 0, 10, size);
    ctx.fillRect(0, i, size, 10);
  }
  ctx.fillStyle = 'rgba(218, 174, 96, 0.78)';
  for (let i = 10; i < size; i += bandStep) {
    ctx.fillRect(i, 0, 2.5, size);
    ctx.fillRect(0, i, size, 2.5);
  }
  ctx.fillStyle = 'rgba(235, 222, 198, 0.58)';
  for (let i = 38; i < size; i += bandStep) {
    ctx.fillRect(i, 0, 2.0, size);
    ctx.fillRect(0, i, size, 2.0);
  }
  ctx.strokeStyle = 'rgba(255, 245, 230, 0.06)';
  ctx.lineWidth = 1;
  for (let i = -size; i < size * 2; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(215, 178, 114, 0.65)';
  ctx.lineWidth = 5;
  ctx.strokeRect(14, 14, size - 28, size - 28);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const w = 1.48;
  const d = 1.32;
  const geo = new THREE.PlaneGeometry(w, d, 18, 18);
  geo.rotateX(-Math.PI / 2);

  const cx = 1.55;
  const cz = 0.45;
  const rotY = 0.28;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const wx = cx + lx * cosR - lz * sinR;
    const wz = cz + lx * sinR + lz * cosR;
    const edge = Math.max(Math.abs(lx) / (w * 0.5), Math.abs(lz) / (d * 0.5));
    const ripple = 0.008 * Math.sin(lx * 6.5 + lz * 5.2) * edge;
    pos.setXYZ(i, wx, getTerrainY(wx, wz) + 0.024 + ripple, wz);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.94,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const blanket = new THREE.Mesh(geo, mat);
  blanket.name = 'PlaidPicnicBlanket';
  blanket.receiveShadow = true;
  return blanket;
}

// ============================================================================
// i) REFINED 3D CLOVER KINGDOM CASTLE (-13.5, -26.5) + 16 VALLEY COTTAGES
// ============================================================================
function createCloverCastleAndCottages(rng) {
  const group = new THREE.Group();
  group.name = 'CloverKingdomAndValleyVillage';

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x3f506c,
    roughness: 0.88,
    metalness: 0.06,
  });
  const stoneDarkMat = new THREE.MeshStandardMaterial({
    color: 0x29364c,
    roughness: 0.90,
    metalness: 0.05,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x18243d,
    roughness: 0.82,
    metalness: 0.08,
  });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xffebb8,
    emissive: 0xffb344,
    emissiveIntensity: 2.05,
    roughness: 0.28,
  });
  const winSoftMat = new THREE.MeshStandardMaterial({
    color: 0xffd584,
    emissive: 0xee9232,
    emissiveIntensity: 1.50,
    roughness: 0.32,
  });

  // --- CLOVER KINGDOM CASTLE ON LEFT VALLEY KNOLL (-13.5, -26.5) ---
  const castle = new THREE.Group();
  castle.name = 'CloverKingdomCastle';
  const cx = -13.5;
  const cz = -26.5;
  const cy = getTerrainY(cx, cz);
  castle.position.set(cx, cy - 0.16, cz);
  castle.rotation.y = 0.22;
  castle.scale.setScalar(0.94);

  const hillSkirtMat = new THREE.MeshStandardMaterial({ color: 0x172820, roughness: 0.94 });

  // Steeply battered stone foundation sunk deeply into the knoll slope
  const keepBase = new THREE.Mesh(new THREE.CylinderGeometry(2.10, 3.55, 2.05, 9), stoneDarkMat);
  keepBase.position.y = 0.04;
  castle.add(keepBase);

  // Irregular stepped curtain wall segments & buttresses
  const wallAngles = [0.22, 0.92, 1.72, 2.52, 3.42, 4.32, 5.22];
  for (let i = 0; i < wallAngles.length; i++) {
    const a = wallAngles[i];
    const r = 2.42 + (i % 2) * 0.34;
    const h = 0.92 + (i % 3) * 0.24;
    const seg = new THREE.Mesh(new THREE.BoxGeometry(1.42, h, 0.56), i % 2 === 0 ? stoneMat : stoneDarkMat);
    seg.position.set(Math.cos(a) * r, h * 0.38 - 0.16, Math.sin(a) * r);
    seg.rotation.y = -a + Math.PI / 2;
    castle.add(seg);
  }

  // Multi-tiered royal keep & pitched Gothic nave wings
  const keepLower = new THREE.Mesh(new THREE.BoxGeometry(2.22, 1.52, 1.65), stoneMat);
  keepLower.position.set(0, 1.40, 0);
  castle.add(keepLower);

  const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(1.64, 0.96, 4), roofMat);
  keepRoof.rotation.y = Math.PI / 4;
  keepRoof.position.set(0, 2.60, 0);
  castle.add(keepRoof);

  const westWing = new THREE.Mesh(new THREE.BoxGeometry(1.56, 1.12, 1.10), stoneDarkMat);
  westWing.position.set(-1.38, 1.06, 0.42);
  castle.add(westWing);
  const westRoof = new THREE.Mesh(new THREE.ConeGeometry(1.16, 0.78, 4), roofMat);
  westRoof.rotation.y = Math.PI / 4;
  westRoof.position.set(-1.38, 2.00, 0.42);
  castle.add(westRoof);

  const eastWing = new THREE.Mesh(new THREE.BoxGeometry(1.56, 1.04, 1.06), stoneDarkMat);
  eastWing.position.set(1.38, 1.02, 0.36);
  castle.add(eastWing);
  const eastRoof = new THREE.Mesh(new THREE.ConeGeometry(1.12, 0.72, 4), roofMat);
  eastRoof.rotation.y = Math.PI / 4;
  eastRoof.position.set(1.38, 1.88, 0.36);
  castle.add(eastRoof);

  // Iconic slender tall Gothic cathedral central spire + needle finial
  const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.54, 2.05, 8), stoneMat);
  spireBase.position.set(0, 2.82, -0.06);
  castle.add(spireBase);

  const spireBelfry = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.40, 0.86, 8), stoneDarkMat);
  spireBelfry.position.set(0, 4.06, -0.06);
  castle.add(spireBelfry);

  const spireNeedle = new THREE.Mesh(new THREE.ConeGeometry(0.38, 2.28, 8), roofMat);
  spireNeedle.position.set(0, 5.62, -0.06);
  castle.add(spireNeedle);

  // 8 varied slender medieval turrets with sharp conical slate roofs
  const turretSpecs = [
    { x: -1.16, z: 0.42, r: 0.32, h: 2.68, roofH: 1.24 },
    { x: 1.14, z: 0.35, r: 0.30, h: 2.44, roofH: 1.12 },
    { x: -0.74, z: -0.78, r: 0.28, h: 2.86, roofH: 1.28 },
    { x: 0.78, z: -0.74, r: 0.26, h: 2.58, roofH: 1.08 },
    { x: -2.32, z: 0.82, r: 0.32, h: 1.82, roofH: 0.88 },
    { x: 2.34, z: 0.76, r: 0.30, h: 1.74, roofH: 0.82 },
    { x: -2.08, z: -1.04, r: 0.28, h: 1.92, roofH: 0.88 },
    { x: 2.06, z: -1.00, r: 0.28, h: 1.84, roofH: 0.82 },
  ];

  // Finer jewel-like pinpoint castle windows
  const winGeoSmall = new THREE.BoxGeometry(0.075, 0.125, 0.04);
  const winGeoTiny = new THREE.BoxGeometry(0.060, 0.095, 0.04);

  for (const t of turretSpecs) {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 0.86, t.r * 1.04, t.h, 8), stoneMat);
    body.position.set(t.x, t.h * 0.5 + 0.06, t.z);
    castle.add(body);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r * 1.16, t.roofH, 8), roofMat);
    cone.position.set(t.x, t.h + 0.06 + t.roofH * 0.5, t.z);
    castle.add(cone);

    const wMesh = new THREE.Mesh(winGeoTiny, winMat);
    wMesh.position.set(t.x, t.h * 0.74 + 0.06, t.z + t.r * 0.94);
    castle.add(wMesh);

    if (t.h > 1.9) {
      const wMesh2 = new THREE.Mesh(winGeoTiny, winSoftMat);
      wMesh2.position.set(t.x + t.r * 0.52, t.h * 0.48 + 0.06, t.z + t.r * 0.74);
      wMesh2.rotation.y = 0.55;
      castle.add(wMesh2);
    }
  }

  const castleWindows = [
    [0, 3.88, 0.35], [0, 3.10, 0.45],
    [-0.54, 1.78, 0.84], [0.0, 1.78, 0.84], [0.54, 1.78, 0.84],
    [-0.36, 1.24, 0.84], [0.36, 1.24, 0.84],
    [-1.44, 1.14, 0.98], [-1.08, 1.14, 0.98],
    [1.14, 1.12, 0.90], [1.54, 1.12, 0.90],
    [-1.78, 0.52, 2.20], [-0.86, 0.54, 2.50], [0.0, 0.62, 2.64],
    [0.92, 0.52, 2.46], [1.82, 0.50, 2.16],
  ];
  for (let i = 0; i < castleWindows.length; i++) {
    const [wx, wy, wz] = castleWindows[i];
    const wm = new THREE.Mesh(i < 5 ? winGeoSmall : winGeoTiny, i % 3 === 0 ? winMat : winSoftMat);
    wm.position.set(wx, wy, wz);
    castle.add(wm);
  }

  // Stepped medieval town houses & soft hillside trees hugging the castle knoll skirt
  const skirtHouses = [
    [-3.15, 1.35, 0.56, 0.3], [-2.35, 2.05, 0.52, -0.2], [-1.35, 2.48, 0.54, 0.15],
    [-0.25, 2.68, 0.50, -0.1], [0.85, 2.52, 0.53, 0.25], [1.95, 2.08, 0.56, -0.32],
    [2.85, 1.38, 0.50, 0.4], [3.25, 0.45, 0.46, -0.5], [-3.35, 0.25, 0.48, 0.6],
  ];
  for (const [hx, hz, hs, hry] of skirtHouses) {
    const hGroup = new THREE.Group();
    const hBody = new THREE.Mesh(new THREE.BoxGeometry(hs * 1.45, hs * 1.25, hs * 1.05), stoneDarkMat);
    hBody.position.y = hs * 0.22;
    hGroup.add(hBody);

    const hRoof = new THREE.Mesh(new THREE.ConeGeometry(hs * 1.15, hs * 0.82, 4), roofMat);
    hRoof.rotation.y = Math.PI / 4;
    hRoof.position.y = hs * 1.24;
    hGroup.add(hRoof);

    const hw1 = new THREE.Mesh(winGeoTiny, winMat);
    hw1.position.set(-hs * 0.22, hs * 0.35, hs * 0.54);
    hGroup.add(hw1);
    const hw2 = new THREE.Mesh(winGeoTiny, winSoftMat);
    hw2.position.set(hs * 0.24, hs * 0.35, hs * 0.54);
    hGroup.add(hw2);

    hGroup.position.set(hx, -0.12, hz);
    hGroup.rotation.y = hry;
    castle.add(hGroup);
  }

  const skirtTreeGeo = new THREE.SphereGeometry(0.50, 9, 7);
  skirtTreeGeo.scale(1.3, 0.70, 1.2);
  const skirtTrees = [
    [-3.65, 1.15], [-2.85, 2.25], [-0.75, 2.88], [1.48, 2.55], [3.32, 1.25], [-3.82, -0.35], [3.65, -0.25],
  ];
  for (const [stx, stz] of skirtTrees) {
    const st = new THREE.Mesh(skirtTreeGeo, hillSkirtMat);
    st.position.set(stx, -0.25, stz);
    castle.add(st);
  }

  // Whisper-soft warm amber town gate aura
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gctx = glowCanvas.getContext('2d');
  const gGrad = gctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  gGrad.addColorStop(0.0, 'rgba(255, 182, 78, 0.18)');
  gGrad.addColorStop(0.45, 'rgba(225, 132, 42, 0.06)');
  gGrad.addColorStop(1.0, 'rgba(180, 90, 20, 0.0)');
  gctx.fillStyle = gGrad;
  gctx.fillRect(0, 0, 128, 128);

  const glowTex = new THREE.CanvasTexture(glowCanvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  const townGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.52,
    })
  );
  townGlow.position.set(0, 0.62, 1.5);
  townGlow.scale.set(5.2, 2.0, 1);
  castle.add(townGlow);

  group.add(castle);

  // --- 16 COZY MEDIEVAL VALLEY COTTAGES WITH CRISP TINY AMBER WINDOWS ---
  const cottageSpecs = [
    { x: -16.8, z: -14.8, s: 0.96, ry: 0.45 },
    { x: -13.2, z: -16.5, s: 1.00, ry: -0.32 },
    { x: -20.5, z: -17.8, s: 0.90, ry: 0.62 },
    { x: -9.8, z: -19.2, s: 0.88, ry: -0.55 },
    { x: -18.8, z: -22.2, s: 0.86, ry: 0.25 },
    { x: -8.2, z: -24.5, s: 0.85, ry: -0.40 },
    { x: -6.4, z: -28.8, s: 0.84, ry: 0.35 },
    { x: -22.4, z: -27.5, s: 0.82, ry: 0.72 },
    { x: -15.6, z: -34.2, s: 0.84, ry: -0.18 },
    { x: -9.5, z: -35.8, s: 0.82, ry: 0.42 },
    { x: -3.2, z: -32.6, s: 0.84, ry: -0.28 },
    { x: 1.6, z: -34.5, s: 0.82, ry: 0.15 },
    { x: 8.8, z: -32.2, s: 0.84, ry: -0.62 },
    { x: 14.2, z: -26.8, s: 0.86, ry: -0.85 },
    { x: -4.8, z: -16.2, s: 0.88, ry: 0.52 },
    { x: -24.8, z: -22.0, s: 0.82, ry: 0.38 },
  ];

  const cottageWallMat = new THREE.MeshStandardMaterial({ color: 0x363d4b, roughness: 0.92 });
  const cottageRoofMat = new THREE.MeshStandardMaterial({ color: 0x1a2234, roughness: 0.88 });

  for (let i = 0; i < cottageSpecs.length; i++) {
    const cs = cottageSpecs[i];
    const cot = new THREE.Group();
    const cy0 = getTerrainY(cs.x, cs.z);
    cot.position.set(cs.x, cy0 - 0.06, cs.z);
    cot.rotation.y = cs.ry;

    const w = 1.0 * cs.s;
    const h = 0.58 * cs.s;
    const d = 0.72 * cs.s;

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cottageWallMat);
    body.position.y = h * 0.5;
    cot.add(body);

    const roofGeo = new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.88, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.scale((w / Math.max(w, d)) * 1.08, 1.0, (d / Math.max(w, d)) * 1.08);
    const roof = new THREE.Mesh(roofGeo, cottageRoofMat);
    roof.position.y = h + h * 0.42;
    cot.add(roof);

    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.13 * cs.s, 0.32 * cs.s, 0.13 * cs.s), stoneDarkMat);
    chim.position.set(w * 0.25, h + h * 0.48, -d * 0.12);
    cot.add(chim);

    // Finer crisp cottage windows
    const cw1 = new THREE.Mesh(new THREE.BoxGeometry(0.13 * cs.s, 0.13 * cs.s, 0.04), winMat);
    cw1.position.set(-w * 0.22, h * 0.50, d * 0.51);
    cot.add(cw1);
    const cw2 = new THREE.Mesh(new THREE.BoxGeometry(0.12 * cs.s, 0.12 * cs.s, 0.04), winSoftMat);
    cw2.position.set(w * 0.22, h * 0.50, d * 0.51);
    cot.add(cw2);

    const wGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.42,
      })
    );
    wGlow.position.set(0, h * 0.50, d * 0.55);
    wGlow.scale.set(1.25 * cs.s, 0.85 * cs.s, 1);
    cot.add(wGlow);

    group.add(cot);
  }

  // Delicate distant valley lantern pinpoints scattered across the misty far valley
  const farLights = [
    [-26, -34], [-19, -39], [-11, -41], [-5, -39], [2, -40], [8, -38],
    [15, -35], [-29, -28], [-1, -37], [6, -42], [-14, -44], [12, -39],
    [-8, -45], [0, -44], [10, -43], [-21, -42],
  ];
  const pinGeo = new THREE.SphereGeometry(0.085, 6, 6);
  for (const [fx, fz] of farLights) {
    const fy = getTerrainY(fx, fz);
    const pin = new THREE.Mesh(pinGeo, rng() > 0.4 ? winMat : winSoftMat);
    pin.position.set(fx, fy + 0.18, fz);
    group.add(pin);
  }

  return group;
}

// ============================================================================
// j) 4 RECEDING JAGGED ALPINE MOUNTAIN RIDGES (RIDGED MULTIFRACTAL + ATMOSPHERIC
//    COLOR SEPARATION: DEEP NAVY -> MISTY VIOLET-INDIGO + MOONLIT SLOPES!)
// ============================================================================
function evalAlpineRidge(az, seed, passHeight, flankHeight, flankStart, flankEnd, freqScale) {
  // Open scenic valley pass straight ahead (-z, az ~ -0.14) with sweeping painterly alpine peaks!
  const flankBoost = smoothstep(flankStart, flankEnd, Math.abs(az + 0.14));

  // Smoothly layered 4-octave alpine ridge harmonics (crisp peaks & sweeping diagonal flanks, no vertical blocks!)
  const r1 = Math.pow(1.0 - Math.abs(Math.sin(az * 3.5 * freqScale + seed)), 1.25);
  const r2 = Math.pow(1.0 - Math.abs(Math.sin(az * 7.2 * freqScale - seed * 1.4)), 1.22);
  const r3 = Math.pow(1.0 - Math.abs(Math.sin(az * 13.0 * freqScale + seed * 2.3)), 1.18);
  const r4 = 0.5 + 0.5 * Math.sin(az * 20.0 * freqScale - seed * 0.8);

  const crag = r1 * 0.48 + r2 * 0.28 + r3 * 0.16 + r4 * 0.08;
  return (passHeight + flankHeight * flankBoost) * (0.30 + 0.86 * crag);
}

function createAlpineMountainRing({
  radius,
  baseY,
  passHeight,
  flankHeight,
  flankStart,
  flankEnd,
  freqScale,
  seed,
  colBase,
  colCrest,
  colMoonSlope,
  mistTint,
  mistStrength,
  name,
}) {
  const radialSegs = 320;
  const heightSegs = 12;
  const geo = new THREE.CylinderGeometry(radius, radius + 5.0, 1.0, radialSegs, heightSegs, true);

  const pos = geo.attributes.position;
  const slopeAttr = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = vy + 0.5; // 0 at base skirt -> 1 at alpine ridge crest

    const az = Math.atan2(vx, -vz);
    const hCenter = evalAlpineRidge(az, seed, passHeight, flankHeight, flankStart, flankEnd, freqScale);
    // Wide smooth finite difference avoids harsh vertical facet bands while preserving painterly slope light
    const hLeft = evalAlpineRidge(az - 0.055, seed, passHeight, flankHeight, flankStart, flankEnd, freqScale);
    const hRight = evalAlpineRidge(az + 0.055, seed, passHeight, flankHeight, flankStart, flankEnd, freqScale);

    const dAz = (hRight - hLeft) / 0.11;
    slopeAttr[i] = clamp(dAz * 0.048, -1.0, 1.0);

    const crestY = baseY + hCenter;
    const skirtY = baseY - 12.5;
    const finalY = skirtY + (crestY - skirtY) * t;

    const radScale = 1.0 + 0.025 * Math.sin(az * 6.0 + seed) * t;
    pos.setXYZ(i, vx * radScale, finalY, vz * radScale);
  }
  geo.setAttribute('aSlope', new THREE.BufferAttribute(slopeAttr, 1));
  geo.computeVertexNormals();

  // Strict linear RGB atmospheric alpine mountain ShaderMaterial (valid GLSL ES smoothstep!)
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    fog: false,
    uniforms: {
      uColBase: { value: new THREE.Color(...colBase) },
      uColCrest: { value: new THREE.Color(...colCrest) },
      uColMoonSlope: { value: new THREE.Color(...colMoonSlope) },
      uMistTint: { value: new THREE.Color(...mistTint) },
      uMistStrength: { value: mistStrength },
    },
    vertexShader: /* glsl */ `
      attribute float aSlope;
      varying vec2 vUv;
      varying float vSlope;
      void main() {
        vUv = uv;
        vSlope = aSlope;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColBase;
      uniform vec3 uColCrest;
      uniform vec3 uColMoonSlope;
      uniform vec3 uMistTint;
      uniform float uMistStrength;
      varying vec2 vUv;
      varying float vSlope;

      void main() {
        float h = vUv.y;
        vec3 col = mix(uColBase, uColCrest, smoothstep(0.22, 0.94, h));

        // Soft painterly silver-indigo moonlight wash on upper moon-facing alpine slopes (no vertical blocks!)
        float moonCatch = smoothstep(-0.25, 0.85, vSlope) * smoothstep(0.68, 0.99, h);
        col += uColMoonSlope * moonCatch * 0.26;

        // Delicate moonlit ridge rim hairline separating overlapping mountain ranges
        float rim = smoothstep(0.92, 1.0, h);
        col += uColMoonSlope * rim * 0.24;

        // Soft receding valley mist along mountain base (valid GLSL ES lo < hi!)
        float mist = 1.0 - smoothstep(0.10, 0.62, h);
        col = mix(col, uMistTint, mist * uMistStrength);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  return mesh;
}

function createDistantMountains() {
  const group = new THREE.Group();
  group.name = 'FourLayerAlpineMountainRidges';

  // Layer 4 (Furthest distant alpine range — misty pale violet-indigo against lavender horizon glow)
  const farRange4 = createAlpineMountainRing({
    radius: 118,
    baseY: -5.2,
    passHeight: 2.3,
    flankHeight: 9.2,
    flankStart: 0.14,
    flankEnd: 0.84,
    freqScale: 1.0,
    seed: 5.15,
    colBase: [0.0110, 0.0185, 0.056],
    colCrest: [0.0210, 0.0300, 0.080],
    colMoonSlope: [0.038, 0.050, 0.108],
    mistTint: [0.025, 0.033, 0.084],
    mistStrength: 0.72,
    name: 'AlpineRidgeLayer4_Far',
  });

  // Layer 3 (Mid-far jagged peaks — slate-indigo atmospheric depth)
  const midFarRange3 = createAlpineMountainRing({
    radius: 96,
    baseY: -5.3,
    passHeight: 1.7,
    flankHeight: 7.0,
    flankStart: 0.16,
    flankEnd: 0.80,
    freqScale: 1.12,
    seed: 2.85,
    colBase: [0.0068, 0.0125, 0.039],
    colCrest: [0.0135, 0.0225, 0.062],
    colMoonSlope: [0.028, 0.042, 0.094],
    mistTint: [0.016, 0.024, 0.066],
    mistStrength: 0.62,
    name: 'AlpineRidgeLayer3_MidFar',
  });

  // Layer 2 (Mid-near serrated mountain silhouettes — rich twilight navy)
  const midNearRange2 = createAlpineMountainRing({
    radius: 76,
    baseY: -5.4,
    passHeight: 1.1,
    flankHeight: 5.2,
    flankStart: 0.20,
    flankEnd: 0.78,
    freqScale: 1.24,
    seed: 0.95,
    colBase: [0.0036, 0.0074, 0.024],
    colCrest: [0.0076, 0.0145, 0.042],
    colMoonSlope: [0.019, 0.032, 0.075],
    mistTint: [0.010, 0.017, 0.048],
    mistStrength: 0.48,
    name: 'AlpineRidgeLayer2_MidNear',
  });

  // Layer 1 (Closest left & right valley foothill spurs — deep obsidian navy framing the valley!)
  const nearSpurs1 = createAlpineMountainRing({
    radius: 58,
    baseY: -5.5,
    passHeight: 0.25,
    flankHeight: 4.3,
    flankStart: 0.28,
    flankEnd: 0.76,
    freqScale: 1.08,
    seed: 4.10,
    colBase: [0.0018, 0.0040, 0.013],
    colCrest: [0.0040, 0.0082, 0.025],
    colMoonSlope: [0.013, 0.022, 0.054],
    mistTint: [0.006, 0.012, 0.034],
    mistStrength: 0.35,
    name: 'AlpineRidgeLayer1_NearSpurs',
  });

  group.add(farRange4, midFarRange3, midNearRange2, nearSpurs1);
  return group;
}

// ============================================================================
// k) 140 DREAMY WARM-GOLD FIREFLIES & LUMINOUS STARDUST MOTES ACROSS HILLSIDE
//    (STRICT LINEAR HDR CORES + SOFT AMBER HALOS — SELECTIVE BLOOM, NO BLOBS!)
// ============================================================================
function createFirefliesAndStardust(uTime, rng) {
  const count = 140;
  const positions = new Float32Array(count * 3);
  const coreColors = new Float32Array(count * 3);
  const haloColors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const pulseSpeeds = new Float32Array(count);
  const fireflySeeds = [];

  for (let i = 0; i < count; i++) {
    const isStardust = i >= 115;
    let baseX, baseZ, hoverY;

    if (i < 65) {
      // Zone 1: Lush foreground hillside meadow around Asta, lantern, wildflowers & footpath
      const angle = rng() * Math.PI * 2;
      const r = 0.55 + Math.sqrt(rng()) * 5.8;
      baseX = 0.55 + Math.cos(angle) * r;
      baseZ = 1.25 + Math.sin(angle) * r * 0.68;
      hoverY = 0.25 + Math.pow(rng(), 0.85) * 1.90;
    } else if (i < 95) {
      // Zone 2: Dancing poetically around the right oak tree boughs & weathered dry-stone wall
      const angle = rng() * Math.PI * 2;
      const r = 0.4 + Math.sqrt(rng()) * 2.8;
      baseX = 4.35 + Math.cos(angle) * r;
      baseZ = -1.25 + Math.sin(angle) * r * 0.85;
      hoverY = 0.35 + rng() * 2.45;
    } else if (i < 115) {
      // Zone 3: Drifting gently off the hillside crest overlooking the valley & Clover Castle
      baseX = -6.8 + rng() * 12.2;
      baseZ = -6.6 + rng() * 5.2;
      hoverY = 0.45 + rng() * 2.35;
    } else {
      // Zone 4: Delicate shimmering starlight motes floating softly in the midnight breeze
      baseX = -5.5 + rng() * 12.0;
      baseZ = -3.8 + rng() * 8.2;
      hoverY = 0.70 + rng() * 2.40;
    }

    const baseY = getTerrainY(baseX, baseZ) + hoverY;
    positions[i * 3] = baseX;
    positions[i * 3 + 1] = baseY;
    positions[i * 3 + 2] = baseZ;

    if (!isStardust) {
      // Strict linear HDR warm golden-amber core (triggers dreamy selective bloom > 0.94!)
      // paired with rich warm honey-amber outer halo (zero washed-out white flat discs!)
      const warmShift = rng();
      coreColors[i * 3] = 2.15 + warmShift * 0.55;
      coreColors[i * 3 + 1] = 1.48 + warmShift * 0.42;
      coreColors[i * 3 + 2] = 0.34 + warmShift * 0.22;

      haloColors[i * 3] = 1.12 + warmShift * 0.28;
      haloColors[i * 3 + 1] = 0.58 + warmShift * 0.20;
      haloColors[i * 3 + 2] = 0.06 + warmShift * 0.06;

      sizes[i] = 6.4 + rng() * 4.8;
      pulseSpeeds[i] = 1.15 + rng() * 1.45;
    } else {
      // Fine luminous champagne-moonlight stardust motes
      coreColors[i * 3] = 1.05 + rng() * 0.35;
      coreColors[i * 3 + 1] = 1.25 + rng() * 0.35;
      coreColors[i * 3 + 2] = 1.75 + rng() * 0.35;

      haloColors[i * 3] = 0.35 + rng() * 0.18;
      haloColors[i * 3 + 1] = 0.55 + rng() * 0.22;
      haloColors[i * 3 + 2] = 0.95 + rng() * 0.25;

      sizes[i] = 3.2 + rng() * 2.4;
      pulseSpeeds[i] = 1.55 + rng() * 1.80;
    }

    const phase = rng() * Math.PI * 2;
    phases[i] = phase;

    fireflySeeds.push({
      baseX,
      baseY,
      baseZ,
      phase,
      speed: 0.34 + rng() * 0.62,
      ampX: 0.28 + rng() * 0.42,
      ampY: 0.14 + rng() * 0.26,
      ampZ: 0.24 + rng() * 0.38,
      isStardust,
    });
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aCoreColor', new THREE.BufferAttribute(coreColors, 3));
  geo.setAttribute('aHaloColor', new THREE.BufferAttribute(haloColors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aPulseSpeed', new THREE.BufferAttribute(pulseSpeeds, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime,
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      attribute vec3 aCoreColor;
      attribute vec3 aHaloColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aPulseSpeed;
      varying vec3 vCoreColor;
      varying vec3 vHaloColor;
      varying float vPulse;

      void main() {
        vCoreColor = aCoreColor;
        vHaloColor = aHaloColor;

        // Organic asynchronous firefly breathing glow (soft dim -> radiant golden wink)
        float wave = 0.5 + 0.5 * sin(uTime * aPulseSpeed + aPhase);
        float pulse = 0.24 + 0.76 * pow(wave, 1.9);
        vPulse = pulse;

        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
        // Guarded distance attenuation prevents close-up beach-balls while keeping hillside sparks bright!
        float distAtten = 8.4 / max(3.6, -mvPos.z);
        gl_PointSize = clamp(aSize * uPixelRatio * distAtten * (0.76 + 0.36 * pulse), 2.4, 17.5);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vCoreColor;
      varying vec3 vHaloColor;
      varying float vPulse;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        // Razor-crisp bright pinpoint center + silky exponential golden halo fading smoothly to 0 before rim!
        float edgeMask = 1.0 - smoothstep(0.32, 0.50, d);
        float core = exp(-d * d * 42.0);
        float halo = exp(-d * 6.4) * 0.48 * edgeMask;

        vec3 col = (vCoreColor * core + vHaloColor * halo) * vPulse;
        float alpha = clamp((core + halo * 0.85) * vPulse, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const fireflies = new THREE.Points(geo, mat);
  fireflies.name = 'FirefliesAndStardust';
  fireflies.frustumCulled = false;

  return { fireflies, fireflySeeds };
}

// ============================================================================
// MAIN WORLD FACTORY EXPORT
// ============================================================================
export function createWorld(scene, sharedUniforms) {
  const rng = createRng(20270101);
  const uTime = sharedUniforms?.uTime ?? sharedUniforms?.time ?? { value: 0 };
  const uLanternFlicker = { value: 1.0 };

  // a) Deep Midnight Sky Dome (Makoto Shinkai anime clouds, lavender horizon, slender Milky Way)
  const skyDome = createSkyDome(uTime);
  scene.add(skyDome);

  // b) 7,200 Crisp Pinprick 3D Stars + Razor-Sharp Crescent Moon Sprite
  const stars = createStarfield(uTime, rng);
  scene.add(stars);
  const moonGroup = createCrescentMoon(rng);
  scene.add(moonGroup);

  // c) Sculpted 3D Terrain + Angular Mossy Rocks + Flat Weathered Dry-Stone Wall
  const terrain = createTerrainMesh(rng);
  scene.add(terrain);
  const bouldersAndWall = createBouldersAndStoneWall(rng);
  scene.add(bouldersAndWall);

  // d) Calm Planar-Reflection Valley Lake
  const valleyLake = createValleyLake(uTime);
  scene.add(valleyLake);

  // e) Lush GPU-Instanced Meadow (7,600 Grass Blades + 340 Readable 5-Petal Wildflowers)
  const meadow = createInstancedMeadow(uTime, uLanternFlicker, rng);
  scene.add(meadow);

  // f) Hero Sculpted Night Oak Tree (Articulated Branches + Airy Leaf Sprigs) + Valley Groves & Mist
  const { tree: oakTree, canopyGroup: oakCanopy } = createNightOakTree(uTime, rng);
  scene.add(oakTree);
  const grovesAndMist = createValleyGrovesAndMist(uTime, rng);
  scene.add(grovesAndMist);

  // g) Low Cozy Wrought-Iron Ground Lantern beside Asta's blanket (open valley vista!)
  const {
    lanternGroup,
    warmPostLight,
    bulbMat,
    lightPoolMesh,
  } = createCozyGroundLantern(rng);
  scene.add(lanternGroup);
  scene.add(lightPoolMesh);

  // h) Cozy Woven Plaid Picnic Blanket under Chibi Asta
  const picnicBlanket = createPicnicBlanket();
  scene.add(picnicBlanket);

  // i) Refined 3D Clover Kingdom Castle + 16 Cozy Valley Cottages
  const kingdom = createCloverCastleAndCottages(rng);
  scene.add(kingdom);

  // j) 4 Receding Jagged Alpine Mountain Ridges
  const mountains = createDistantMountains();
  scene.add(mountains);

  // k) 90 Delicate Low-Meadow Golden Fireflies & Fine Stardust Motes
  const { fireflies, fireflySeeds } = createFirefliesAndStardust(uTime, rng);
  scene.add(fireflies);

  const fireflyPosAttr = fireflies.geometry.attributes.position;
  let accTime = 0;

  // Accepts both update(dt, elapsed) and update(elapsed, dt) seamlessly
  function update(arg1, arg2) {
    let t;
    if (typeof arg1 === 'number' && typeof arg2 === 'number') {
      t = arg1 <= 0.15 && arg2 >= arg1 ? arg2 : arg2 <= 0.15 && arg1 >= arg2 ? arg1 : arg2;
    } else if (typeof arg1 === 'number') {
      if (arg1 <= 0.15) {
        accTime += arg1;
        t = accTime;
      } else {
        t = arg1;
      }
    } else {
      accTime += 0.016;
      t = accTime;
    }
    accTime = t;
    uTime.value = t;

    // Gentle celestial star drift
    stars.rotation.y = t * 0.0020;
    stars.rotation.z = Math.sin(t * 0.0016) * 0.0035;

    // Gentle organic candle flicker on the low ground lantern
    const flicker =
      1.0 +
      0.075 * Math.sin(t * 4.7) +
      0.042 * Math.sin(t * 11.3 + 1.2) +
      0.022 * Math.cos(t * 17.9 + 0.5);
    uLanternFlicker.value = flicker;
    warmPostLight.intensity = 1.25 * flicker;
    bulbMat.emissiveIntensity = 2.75 * flicker;
    lightPoolMesh.material.opacity = 0.15 * flicker;

    // Gentle midnight breeze sway on oak canopy
    oakCanopy.rotation.z = Math.sin(t * 0.62) * 0.010;
    oakCanopy.rotation.x = Math.cos(t * 0.46) * 0.006;

    // Drifting low-meadow golden fireflies & delicate stardust motes
    for (let i = 0; i < fireflySeeds.length; i++) {
      const s = fireflySeeds[i];
      const w = t * s.speed + s.phase;
      const nx = s.baseX + Math.sin(w) * s.ampX + Math.cos(w * 0.53) * s.ampX * 0.35;
      const ny = s.baseY + Math.sin(w * 1.28 + 0.8) * s.ampY;
      const nz = s.baseZ + Math.cos(w * 0.86 + 0.4) * s.ampZ;
      fireflyPosAttr.setXYZ(i, nx, ny, nz);
    }
    fireflyPosAttr.needsUpdate = true;
  }

  return {
    stars,
    fireflies,
    fireflySeeds,
    warmPostLight,
    lanternLight: warmPostLight,
    moonPos: MOON_POS.clone(),
    update,
  };
}
