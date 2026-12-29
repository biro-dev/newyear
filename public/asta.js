import * as THREE from 'three';

/* ============================================================================
 * public/asta.js
 * Hand-sculpted 3D Chibi Asta (seated stargazing pose matching turnaround ref),
 * Demon-Slayer Broadsword, and all 5 selectable 3D hillside companions.
 *
 * Coordinate convention (matching scene.js):
 *   -z = FRONT (face, chest, knees, boots)
 *   +z = BACK  (back of head, headband knot & tails, folded hood, back V-notch)
 *   +x = Asta's RIGHT (viewer's LEFT in Front View -> gold collar clasp)
 *   -x = Asta's LEFT  (viewer's RIGHT in Front View -> temple emblem, chest crest, Grimoire)
 *   +y = UP
 * ============================================================================ */

// ---------------------------------------------------------------------------
// Shared Material & Procedural Texture Helpers
// ---------------------------------------------------------------------------

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d') };
}

function finalizeSRGBTexture(canvas, { repeatX = 1, repeatY = 1, wrap = THREE.ClampToEdgeWrapping } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function enableShadows(obj, cast = true, receive = true) {
  obj.traverse((child) => {
    if (child.isMesh) {
      if (child.userData.noShadow) return;
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

// Reusable drawing helper for the iconic gold-outlined Black Bull skull crest
function drawBlackBullEmblem(ctx, cx, cy, scale = 1.0, { detailed = true } = {}) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Dark backing shield silhouette so crest pops cleanly on charcoal cloth
  ctx.fillStyle = '#15141a';
  ctx.strokeStyle = '#dfb958';
  ctx.lineWidth = detailed ? 5.2 : 6.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Curved bull horns sweeping upward and inward
  ctx.beginPath();
  ctx.moveTo(-18, -16);
  ctx.bezierCurveTo(-48, -22, -52, -52, -32, -58);
  ctx.bezierCurveTo(-36, -42, -26, -30, -10, -28);
  ctx.lineTo(10, -28);
  ctx.bezierCurveTo(26, -30, 36, -42, 32, -58);
  ctx.bezierCurveTo(52, -52, 48, -22, 18, -16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Outer spiky mane / cheek tufts around skull
  ctx.beginPath();
  ctx.moveTo(-24, -18);
  ctx.lineTo(-34, -2);
  ctx.lineTo(-24, 14);
  ctx.lineTo(-28, 28);
  ctx.lineTo(-14, 34);
  ctx.lineTo(-9, 54);
  ctx.lineTo(0, 48);
  ctx.lineTo(9, 54);
  ctx.lineTo(14, 34);
  ctx.lineTo(28, 28);
  ctx.lineTo(24, 14);
  ctx.lineTo(34, -2);
  ctx.lineTo(24, -18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner stylized bull skull mask
  ctx.fillStyle = '#19181f';
  ctx.strokeStyle = '#ecd078';
  ctx.lineWidth = detailed ? 3.8 : 4.6;
  ctx.beginPath();
  ctx.moveTo(-16, -18);
  ctx.quadraticCurveTo(0, -25, 16, -18);
  ctx.lineTo(20, 6);
  ctx.lineTo(11, 28);
  ctx.lineTo(7, 42);
  ctx.lineTo(0, 38);
  ctx.lineTo(-7, 42);
  ctx.lineTo(-11, 28);
  ctx.lineTo(-20, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing golden eyes & angry brow slant
  ctx.fillStyle = '#efd27a';
  ctx.beginPath();
  ctx.moveTo(-14, -4);
  ctx.lineTo(-4, 1);
  ctx.lineTo(-11, 6);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(14, -4);
  ctx.lineTo(4, 1);
  ctx.lineTo(11, 6);
  ctx.closePath();
  ctx.fill();

  // Forehead cross mark (iconic Black Bull crest motif)
  ctx.strokeStyle = '#f2d984';
  ctx.lineWidth = detailed ? 3.2 : 3.8;
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(0, -4);
  ctx.moveTo(-6, -12);
  ctx.lineTo(6, -12);
  ctx.stroke();

  // Snout / nostril accents
  if (detailed) {
    ctx.fillStyle = '#dfb958';
    ctx.beginPath();
    ctx.ellipse(-4.5, 22, 2.3, 3.8, -0.25, 0, Math.PI * 2);
    ctx.ellipse(4.5, 22, 2.3, 3.8, 0.25, 0, Math.PI * 2);
    ctx.fill();

    // Small gold jaw tooth dividers
    ctx.strokeStyle = '#dfb958';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-5, 32);
    ctx.lineTo(-5, 39);
    ctx.moveTo(0, 31);
    ctx.lineTo(0, 37);
    ctx.moveTo(5, 32);
    ctx.lineTo(5, 39);
    ctx.stroke();
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Chibi Asta Procedural CanvasTextures
// ---------------------------------------------------------------------------

/**
 * 1024x1024 Anime Face Texture mapped onto SphereGeometry(r, 40, 30).rotateY(Math.PI / 2).
 * UV center u=0.5 (x=512 on 1024px <=> x=256 on 512px) sits squarely at -z (FRONT).
 * Face center sits around y=572 (y=286 on 512px).
 * Uses ctx.scale(0.5, 1.0) in local feature space to cancel 2:1 equirectangular stretch!
 */
function createAstaFaceTexture() {
  const { canvas, ctx } = makeCanvas(1024, 1024);

  // Warm anime peach base skin
  ctx.fillStyle = '#f7d5bc';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle warm shading toward sides/temples and under chin
  const sideGrad = ctx.createRadialGradient(512, 570, 90, 512, 570, 460);
  sideGrad.addColorStop(0, 'rgba(255, 234, 214, 0.16)');
  sideGrad.addColorStop(0.6, 'rgba(235, 185, 152, 0.06)');
  sideGrad.addColorStop(1, 'rgba(212, 156, 124, 0.24)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Soft chin shadow
  const chinGrad = ctx.createLinearGradient(0, 680, 0, 820);
  chinGrad.addColorStop(0, 'rgba(222, 166, 134, 0)');
  chinGrad.addColorStop(1, 'rgba(205, 145, 114, 0.22)');
  ctx.fillStyle = chinGrad;
  ctx.fillRect(360, 680, 304, 140);

  // Subtle soft cheek blush just below outer eye corners (refined, smaller, delicate warm peach!)
  const drawBlush = (bx, by) => {
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(0.5, 1.0);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 30);
    g.addColorStop(0, 'rgba(240, 134, 126, 0.28)');
    g.addColorStop(0.65, 'rgba(240, 146, 136, 0.10)');
    g.addColorStop(1, 'rgba(240, 146, 136, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  drawBlush(512 - 84, 622);
  drawBlush(512 + 84, 622);

  // Expressive larger, closer-set bright emerald-green anime eyes (matching Front View turnaround!)
  // side = -1 (viewer's left / Asta's right eye), +1 (viewer's right / Asta's left eye)
  const drawEye = (ex, ey, side) => {
    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(0.5, 1.0); // Exact 1:1 world-space isotropic circle compensation!

    // Outer subtle upper-lid warm shadow
    ctx.fillStyle = 'rgba(182, 132, 104, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, -12, 60, 50, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Larger crisp white sclera oval
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-54 * side, 5);
    ctx.bezierCurveTo(-48 * side, -52, 44 * side, -56, 56 * side, -2);
    ctx.bezierCurveTo(50 * side, 49, -40 * side, 51, -54 * side, 5);
    ctx.closePath();
    ctx.fillStyle = '#fcfdfb';
    ctx.fill();
    ctx.clip();

    // Subtle cool upper sclera shadow cast by upper lashes
    const scleraShadow = ctx.createLinearGradient(0, -54, 0, -4);
    scleraShadow.addColorStop(0, 'rgba(118, 136, 158, 0.36)');
    scleraShadow.addColorStop(1, 'rgba(118, 136, 158, 0)');
    ctx.fillStyle = scleraShadow;
    ctx.fillRect(-66, -60, 132, 60);

    // Rich bright emerald-green iris (larger & slightly inward-focused)
    const ix = -3 * side;
    const iy = 3;
    const irisGrad = ctx.createLinearGradient(ix, iy - 43, ix, iy + 43);
    irisGrad.addColorStop(0.0, '#164d19');
    irisGrad.addColorStop(0.30, '#33922b');
    irisGrad.addColorStop(0.68, '#6ed43c');
    irisGrad.addColorStop(1.0, '#c2f762');

    ctx.beginPath();
    ctx.ellipse(ix, iy, 38, 44, 0, 0, Math.PI * 2);
    ctx.fillStyle = irisGrad;
    ctx.fill();

    // Crisp dark emerald outer iris ring
    ctx.lineWidth = 4.6;
    ctx.strokeStyle = '#153614';
    ctx.stroke();

    // Luminous lower chartreuse-emerald bounce crescent inside iris
    const glowGrad = ctx.createRadialGradient(ix, iy + 20, 2, ix, iy + 18, 30);
    glowGrad.addColorStop(0, 'rgba(225, 255, 130, 0.80)');
    glowGrad.addColorStop(1, 'rgba(140, 232, 82, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.ellipse(ix, iy + 16, 28, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp dark central pupil
    ctx.fillStyle = '#122110';
    ctx.beginPath();
    ctx.ellipse(ix, iy + 1, 15.5, 19.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Upper eyelid shadow arc across top of iris
    ctx.fillStyle = 'rgba(14, 36, 14, 0.34)';
    ctx.fillRect(-62, -58, 124, 30);

    // Crisp double white anime catchlights (consistent light direction from upper-left!)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ix - 15, iy - 18, 12.2, 13.2, -0.24, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(ix + 16, iy + 16, 5.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore(); // end sclera clip

    // Bold dark-charcoal upper eyelash arch with crisp anime outer wing
    ctx.strokeStyle = '#1a171e';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 11.5;
    ctx.beginPath();
    ctx.moveTo(-54 * side, 3);
    ctx.bezierCurveTo(-45 * side, -50, 42 * side, -54, 58 * side, -6);
    ctx.stroke();

    ctx.fillStyle = '#1a171e';
    ctx.beginPath();
    ctx.moveTo(46 * side, -21);
    ctx.lineTo(66 * side, -13);
    ctx.lineTo(55 * side, 2);
    ctx.closePath();
    ctx.fill();

    // Delicate thin lower eyelid line
    ctx.strokeStyle = '#3c2e2c';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-29 * side, 40);
    ctx.quadraticCurveTo(8 * side, 48, 42 * side, 32);
    ctx.stroke();

    // Crisp anime eyelid crease arc above upper lash
    ctx.strokeStyle = '#6f4c3d';
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(-40 * side, -38);
    ctx.quadraticCurveTo(2 * side, -64, 46 * side, -36);
    ctx.stroke();

    ctx.restore();
  };

  drawEye(512 - 56, 566, -1); // Closer-set larger right eye (viewer's left)
  drawEye(512 + 56, 566, 1);  // Closer-set larger left eye (viewer's right)

  // Sharper determined angled warm ash-grey eyebrows (matching turnaround!)
  const drawBrow = (side) => {
    ctx.save();
    ctx.translate(512 + side * 56, 492);
    ctx.scale(0.5, 1.0);
    ctx.fillStyle = '#6f6b60';
    ctx.strokeStyle = '#33302b';
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-48 * side, 19);
    ctx.quadraticCurveTo(0, -10, 54 * side, -15);
    ctx.lineTo(57 * side, -5);
    ctx.quadraticCurveTo(2 * side, 4, -45 * side, 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  drawBrow(-1);
  drawBrow(1);

  // Subtle tiny anime nose hint (delicate warm curved tick)
  ctx.save();
  ctx.translate(512, 622);
  ctx.scale(0.5, 1.0);
  ctx.strokeStyle = '#be8769';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, -2);
  ctx.quadraticCurveTo(0, 3, 5, -1);
  ctx.stroke();
  ctx.restore();

  // Confident chibi smile (clean warm dark curved line)
  ctx.save();
  ctx.translate(512, 658);
  ctx.scale(0.5, 1.0);
  ctx.strokeStyle = '#4a2d22';
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-38, -5);
  ctx.quadraticCurveTo(0, 18, 38, -5);
  ctx.stroke();

  // Tiny soft lower-lip shadow hint
  ctx.strokeStyle = 'rgba(182, 120, 96, 0.45)';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(-9, 17);
  ctx.quadraticCurveTo(0, 21, 9, 17);
  ctx.stroke();
  ctx.restore();

  return finalizeSRGBTexture(canvas);
}

/**
 * Warm ash-silver anime hair texture (#d8d7cf palette with subtle cel-shaded depth & strand sheen,
 * calibrated so cool moonlight renders warm ash-silver instead of icy blue-white!).
 */
function createAstaHairTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0.0, '#c7c3b6');
  grad.addColorStop(0.38, '#d8d5ca');
  grad.addColorStop(0.76, '#e2dfd5');
  grad.addColorStop(1.0, '#eceae0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Crisp subtle cel-anime hair strand highlights & warm-ash shadow ribbons
  for (let i = 0; i < 40; i++) {
    const x = (i / 40) * 256;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,252,240,0.18)' : 'rgba(138,132,118,0.10)';
    ctx.lineWidth = 2 + (i % 2);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + ((i % 3) - 1) * 2, 256);
    ctx.stroke();
  }
  return finalizeSRGBTexture(canvas);
}

/**
 * Woven off-white linen under-tunic texture with vertical drapery folds & stitched hem.
 */
function createTunicTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#e9e6dc');
  grad.addColorStop(0.70, '#e3dfd4');
  grad.addColorStop(1.0, '#d6d1c4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Soft vertical cloth drapery folds gathered beneath the waist belt
  for (let i = 0; i < 18; i++) {
    const x = (i / 18) * 512;
    const fg = ctx.createLinearGradient(x, 0, x + 28, 0);
    fg.addColorStop(0, 'rgba(0,0,0,0)');
    fg.addColorStop(0.5, i % 2 === 0 ? 'rgba(110,104,92,0.16)' : 'rgba(255,252,244,0.16)');
    fg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(x, 0, 28, 256);
  }
  // Subtle waist shadow directly under the belt & crisp stitched bottom hem
  const topShad = ctx.createLinearGradient(0, 0, 0, 48);
  topShad.addColorStop(0, 'rgba(72,62,50,0.28)');
  topShad.addColorStop(1, 'rgba(72,62,50,0)');
  ctx.fillStyle = topShad;
  ctx.fillRect(0, 0, 512, 48);

  ctx.strokeStyle = 'rgba(130, 122, 108, 0.45)';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 6]);
  ctx.beginPath();
  ctx.moveTo(0, 234);
  ctx.lineTo(512, 234);
  ctx.stroke();
  ctx.setLineDash([]);

  return finalizeSRGBTexture(canvas, { wrap: THREE.RepeatWrapping });
}

/**
 * 2048x128 Black Headband CanvasTexture mapped onto unrotated CylinderGeometry.
 * u=0.50 -> front center (-z), u=0.60 -> Asta's LEFT temple (-x, -z), u=0/1 -> back knot (+z).
 * Cylinder circumference/height aspect ratio = (2*PI*0.400)/0.118 = 21.30; canvas aspect = 16.0.
 * Scale X by 16.0/21.30 = 0.751 around emblem center for unstretched crispness!
 */
function createHeadbandTexture() {
  const { canvas, ctx } = makeCanvas(2048, 128);

  // Rich matte charcoal-black fabric
  ctx.fillStyle = '#202026';
  ctx.fillRect(0, 0, 2048, 128);

  // Subtle woven cloth texture & soft horizontal folds
  for (let y = 0; y < 128; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, y, 2048, 2);
  }
  const foldGrad = ctx.createLinearGradient(0, 0, 0, 128);
  foldGrad.addColorStop(0.0, 'rgba(0,0,0,0.34)');
  foldGrad.addColorStop(0.18, 'rgba(255,255,255,0.06)');
  foldGrad.addColorStop(0.55, 'rgba(255,255,255,0.02)');
  foldGrad.addColorStop(0.84, 'rgba(255,255,255,0.05)');
  foldGrad.addColorStop(1.0, 'rgba(0,0,0,0.36)');
  ctx.fillStyle = foldGrad;
  ctx.fillRect(0, 0, 2048, 128);

  // Subtle dark border stitch lines near top & bottom edges
  ctx.strokeStyle = 'rgba(65, 65, 76, 0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 6]);
  ctx.beginPath();
  ctx.moveTo(0, 12);
  ctx.lineTo(2048, 12);
  ctx.moveTo(0, 116);
  ctx.lineTo(2048, 116);
  ctx.stroke();
  ctx.setLineDash([]);

  // Gold-outlined Black Bull temple emblem at u = 0.60 (Asta's LEFT temple: -x, -z)
  // Centered vertically at y=58 with scale 0.66 so clean black fabric margins frame top & bottom!
  const emblemX = Math.round(2048 * 0.60);
  ctx.save();
  ctx.translate(emblemX, 58);
  ctx.scale(0.75, 1.0); // Exact cylinder world-aspect compensation
  drawBlackBullEmblem(ctx, 0, 0, 0.66, { detailed: false });
  ctx.restore();

  return finalizeSRGBTexture(canvas, { wrap: THREE.RepeatWrapping });
}

/**
 * 1024x512 Black Bulls Capelet Texture on unrotated CylinderGeometry:
 *   u=0.0/1.0 -> BACK inverted V-notch (+z)
 *   u=0.50    -> FRONT V-split (-z)
 *   u=0.605   -> Asta's LEFT chest (-x, -z): Golden Black Bull squad crest!
 *   v=0 (canvas bottom y=512) follows the sculpted V-split & V-notch hem directly,
 *   so painting the antique gold border band along the bottom follows every cut cleanly!
 */
function createCapeletTexture() {
  const { canvas, ctx } = makeCanvas(1024, 512);

  // Rich warm charcoal cloth base
  const clothGrad = ctx.createLinearGradient(0, 0, 0, 512);
  clothGrad.addColorStop(0.0, '#27262c');
  clothGrad.addColorStop(0.45, '#2e2d34');
  clothGrad.addColorStop(0.88, '#28272d');
  clothGrad.addColorStop(1.0, '#222126');
  ctx.fillStyle = clothGrad;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle vertical cloth drapery folds
  for (let i = 0; i < 36; i++) {
    const x = (i / 36) * 1024;
    const g = ctx.createLinearGradient(x, 0, x + 28, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 28, 512);
  }

  // Subtle dark woven wool grain
  for (let y = 0; y < 512; y += 6) {
    ctx.fillStyle = 'rgba(255,255,255,0.015)';
    ctx.fillRect(0, y, 1024, 1);
  }

  // Thin dark shadow edge directly above gold trim
  ctx.fillStyle = '#18171c';
  ctx.fillRect(0, 456, 1024, 8);

  // Crisp antique gold hem trim following the entire contoured bottom edge (including V-split & back V-notch!)
  const goldGrad = ctx.createLinearGradient(0, 464, 0, 512);
  goldGrad.addColorStop(0.0, '#e9c86c');
  goldGrad.addColorStop(0.45, '#d5af50');
  goldGrad.addColorStop(1.0, '#b58d35');
  ctx.fillStyle = goldGrad;
  ctx.fillRect(0, 464, 1024, 48);

  // Inner subtle highlight line on gold trim
  ctx.fillStyle = 'rgba(255, 244, 195, 0.45)';
  ctx.fillRect(0, 468, 1024, 5);

  // Subtle gold collar edge at very top
  ctx.fillStyle = '#cfa94c';
  ctx.fillRect(0, 0, 1024, 14);

  // Golden Black Bull Squad Crest on Asta's LEFT chest (u = 0.605 => -x, -z)
  // Average circumference ~ 2*PI*0.285 = 1.79 vs capelet height ~ 0.275 -> aspect = 6.51;
  // Canvas aspect = 1024/512 = 2.0 -> scale X by 2.0/6.51 = 0.307 for crisp unstretched crest!
  const crestX = Math.round(1024 * 0.605);
  const crestY = 278;
  ctx.save();
  ctx.translate(crestX, crestY);
  ctx.scale(0.34, 1.0);
  drawBlackBullEmblem(ctx, 0, 0, 1.95, { detailed: true });
  ctx.restore();

  return finalizeSRGBTexture(canvas, { wrap: THREE.RepeatWrapping });
}

/**
 * Grimoire cover texture: aged weathered bronze-brown leather, border frame,
 * corner metal accents, and embossed five-leaf black clover emblem.
 */
function createGrimoireCoverTexture() {
  const { canvas, ctx } = makeCanvas(256, 320);

  // Aged weathered leather cover
  const grad = ctx.createLinearGradient(0, 0, 256, 320);
  grad.addColorStop(0, '#6e4c34');
  grad.addColorStop(0.5, '#5b3d29');
  grad.addColorStop(1, '#4b3221');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 320);

  // Weathering mottling
  for (let i = 0; i < 65; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 320;
    const r = 10 + (i % 18);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(30,18,12,0.15)' : 'rgba(160,122,88,0.10)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Embossed leather border & antique corner brackets
  ctx.strokeStyle = '#3a2518';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 228, 292);
  ctx.strokeStyle = '#8b6848';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(22, 22, 212, 276);

  // Metal corner clasps
  const corners = [[14, 14], [218, 14], [14, 282], [218, 282]];
  ctx.fillStyle = '#4f463f';
  for (const [cx, cy] of corners) {
    ctx.fillRect(cx, cy, 24, 24);
    ctx.fillStyle = '#8a7c6e';
    ctx.beginPath();
    ctx.arc(cx + 12, cy + 12, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4f463f';
  }

  // Five-leaf black clover embossed in center!
  ctx.save();
  ctx.translate(128, 152);
  ctx.fillStyle = '#1b1718';
  ctx.strokeStyle = '#997a58';
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-18, -12, -22, -40, 0, -48);
    ctx.bezierCurveTo(22, -40, 18, -12, 0, 0);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Clover stem
  ctx.strokeStyle = '#1b1718';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.quadraticCurveTo(4, 34, 12, 54);
  ctx.stroke();
  ctx.restore();

  return finalizeSRGBTexture(canvas);
}

/**
 * Brown leather belt texture with subtle stitch seams & grain.
 */
function createLeatherTexture(baseHex = '#7a5338', darkHex = '#4f3320') {
  const { canvas, ctx } = makeCanvas(512, 128);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 128);

  // Subtle leather patina
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,220,180,0.06)';
    ctx.fillRect((i * 37) % 512, (i * 19) % 128, 24, 6);
  }
  // Darker edges
  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, 512, 12);
  ctx.fillRect(0, 116, 512, 12);

  // Stitched border seams
  ctx.strokeStyle = '#b9936d';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.moveTo(0, 22);
  ctx.lineTo(512, 22);
  ctx.moveTo(0, 106);
  ctx.lineTo(512, 106);
  ctx.stroke();
  ctx.setLineDash([]);

  return finalizeSRGBTexture(canvas, { wrap: THREE.RepeatWrapping });
}

/**
 * Mottled matte weathered dark-iron texture for the Demon-Slayer Broadsword blade.
 * High-contrast bevel edge highlights & forged iron mottling so the blade reads crisply under moonlight!
 */
function createWeatheredSteelTexture() {
  const { canvas, ctx } = makeCanvas(512, 1024);

  // Matte weathered dark-iron base with crisp moonlit honed chamfered edge highlights!
  const baseGrad = ctx.createLinearGradient(0, 0, 512, 0);
  baseGrad.addColorStop(0.00, '#a4aebc'); // Crisp moonlit cutting-edge bevel!
  baseGrad.addColorStop(0.09, '#79818f');
  baseGrad.addColorStop(0.18, '#535863');
  baseGrad.addColorStop(0.46, '#434752');
  baseGrad.addColorStop(0.50, '#7c8492'); // Crisp central fuller ridge catchlight!
  baseGrad.addColorStop(0.54, '#3e424c');
  baseGrad.addColorStop(0.82, '#555a66');
  baseGrad.addColorStop(0.91, '#79818f');
  baseGrad.addColorStop(1.00, '#a4aebc'); // Crisp moonlit cutting-edge bevel!
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 512, 1024);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Weathered anti-magic dark soot & aged iron patina blotches (preserving readable contrast!)
  for (let i = 0; i < 82; i++) {
    const x = 44 + rand() * 424; // Keep outer chamfered edges crisp & moonlit!
    const y = rand() * 1024;
    const rx = 18 + rand() * 54;
    const ry = 22 + rand() * 78;
    const rot = rand() * Math.PI;
    const tone = rand();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, Math.max(rx, ry));
    if (tone < 0.52) {
      g.addColorStop(0, 'rgba(26, 28, 34, 0.56)');
      g.addColorStop(1, 'rgba(26, 28, 34, 0)');
    } else if (tone < 0.78) {
      g.addColorStop(0, 'rgba(92, 80, 68, 0.34)');
      g.addColorStop(1, 'rgba(92, 80, 68, 0)');
    } else {
      g.addColorStop(0, 'rgba(165, 174, 188, 0.30)');
      g.addColorStop(1, 'rgba(165, 174, 188, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Battle-worn metallic scratches & hammered steel grain
  for (let i = 0; i < 120; i++) {
    const x1 = rand() * 512;
    const y1 = rand() * 1024;
    const len = 25 + rand() * 88;
    const ang = (rand() - 0.5) * 1.1;
    ctx.strokeStyle = rand() > 0.40 ? 'rgba(195, 205, 220, 0.30)' : 'rgba(20, 22, 26, 0.34)';
    ctx.lineWidth = 1.2 + rand() * 2.2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Subtle dark fuller groove bordering the bright central spine
  ctx.fillStyle = 'rgba(22, 24, 30, 0.36)';
  ctx.fillRect(238, 0, 8, 1024);
  ctx.fillRect(266, 0, 8, 1024);

  return finalizeSRGBTexture(canvas, { wrap: THREE.RepeatWrapping });
}

/**
 * Crisscrossed leather-wrapped hilt texture for Demon-Slayer Sword (readable warm weathered leather!).
 */
function createWrappedHiltTexture() {
  const { canvas, ctx } = makeCanvas(256, 512);
  ctx.fillStyle = '#473429';
  ctx.fillRect(0, 0, 256, 512);

  const step = 42;
  for (let y = -256; y < 768; y += step) {
    ctx.strokeStyle = '#785a47';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(-20, y);
    ctx.lineTo(276, y + 128);
    ctx.stroke();

    ctx.strokeStyle = '#2a1e17';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-20, y + 9);
    ctx.lineTo(276, y + 137);
    ctx.stroke();

    ctx.strokeStyle = '#6b4f3e';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(276, y);
    ctx.lineTo(-20, y + 128);
    ctx.stroke();

    ctx.strokeStyle = '#241913';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(276, y + 8);
    ctx.lineTo(-20, y + 136);
    ctx.stroke();
  }

  return finalizeSRGBTexture(canvas, { wrap: THREE.RepeatWrapping });
}

// ---------------------------------------------------------------------------
// Custom Sculptural Geometry Builders
// ---------------------------------------------------------------------------

/**
 * Seamless Layered Anime Hair Lock Geometry (ZERO radish/bulb pinch!).
 * Wide, broad & volumetric at root (y = 0, embedded cleanly inside scalp), tapering smoothly
 * along a quadratic curve to a crisp anime tip at y = length.
 */
function createHairLockGeo(length, widthX, thicknessZ, curveZ = 0.0, curveX = 0.0, segments = 8, taperPow = 0.62) {
  const ringPts = 8;
  const cols = ringPts + 1; // Explicit UV seam column for clean wrapping
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const y = t * length;

    // Broad & lush at root (1.0), holding sculpted anime hair clump fullness, tapering cleanly to tip
    const taper = i === segments ? 0.0 : Math.pow(1.0 - t, taperPow) * (1.0 + 0.12 * Math.sin(t * Math.PI));
    const wx = widthX * 0.5 * taper;
    const tz = thicknessZ * 0.5 * taper;

    const bendX = curveX * t * t;
    const bendZ = curveZ * t * t;

    for (let j = 0; j <= ringPts; j++) {
      const a = (j / ringPts) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      // Flatter, broader anime hair-clump silhouette with gentle outer fullness
      const ridge = sinA > 0 ? 1.12 : 0.72;
      const px = bendX + cosA * wx;
      const pz = bendZ + sinA * tz * ridge;

      positions.push(px, y, pz);
      uvs.push(j / ringPts, t);
    }
  }

  for (let i = 0; i < segments; i++) {
    const rowA = i * cols;
    const rowB = (i + 1) * cols;
    for (let j = 0; j < ringPts; j++) {
      // Outward CCW winding for +y cylinder lock: (+y) x (-sin a, 0, +cos a) = (+cos a, 0, +sin a) = +outward!
      indices.push(rowA + j, rowB + j, rowB + j + 1);
      indices.push(rowA + j, rowB + j + 1, rowA + j + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Spherical-contour anime hair shingle draping smoothly over the skull dome.
 * Coordinate convention: phi=0 is +z BACK, phi=PI is -z FRONT, +PI/2 is +x RIGHT, -PI/2 is -x LEFT.
 * Guaranteed proud of hairTopCap (zero sinking) and stopping cleanly at the headband top rim!
 */
function createSkullShingleGeo({
  thetaStart = 0.08,
  thetaEnd = 1.15,
  phiCenter = 0.0,
  phiSwirl = 0.0,
  widthRad = 0.50,
  rBase = 0.368,
  liftMid = 0.024,
  liftTip = 0.010,
  thickness = 0.040,
  segments = 10,
}) {
  const ringPts = 8;
  const cols = ringPts + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = thetaStart + (thetaEnd - thetaStart) * t;
    const phi = phiCenter + phiSwirl * t * t;

    const widthTaper =
      i === segments ? 0.0 : Math.pow(1.0 - t, 0.50) * (0.76 + 0.38 * Math.sin(t * Math.PI));
    const halfW = widthRad * 0.5 * widthTaper;
    const halfThick = i === segments ? 0.0 : thickness * 0.5 * Math.pow(1.0 - t, 0.40);

    // Tightly seated over smooth hairTopCap (r>=0.382) with ZERO hovering air gap anywhere!
    const rCenter = rBase + Math.sin(t * Math.PI) * (liftMid * 0.42) + t * (liftTip * 0.50);

    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    const nx = sinP * sinT;
    const ny = cosT;
    const nz = cosP * sinT;

    const ePhiX = cosP;
    const ePhiZ = -sinP;
    const arcScale = Math.max(0.18, sinT) * rCenter;

    for (let j = 0; j <= ringPts; j++) {
      const a = (j / ringPts) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      // Outer ridge proud & sculpted (+1.28), inner underside deeply sealed inside hairTopCap (-2.10 -> ZERO slit!)
      const radialOff = sinA > 0 ? sinA * halfThick * 1.28 : sinA * halfThick * 2.10;
      const latOff = cosA * halfW * arcScale;

      const px = nx * (rCenter + radialOff) + ePhiX * latOff;
      const py = ny * (rCenter + radialOff);
      const pz = nz * (rCenter + radialOff) + ePhiZ * latOff;

      positions.push(px, py, pz);
      uvs.push(j / ringPts, t);
    }
  }

  for (let i = 0; i < segments; i++) {
    const rowA = i * cols;
    const rowB = (i + 1) * cols;
    for (let j = 0; j < ringPts; j++) {
      // Outward CCW winding: since theta increases downward (+eTheta) while outer face sweeps -ePhi,
      // (rowA+j -> rowB+j+1 -> rowB+j) aligns face normals strictly OUTWARD (+n)!
      indices.push(rowA + j, rowB + j + 1, rowB + j);
      indices.push(rowA + j, rowA + j + 1, rowB + j + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted flat tapered cloth ribbon tail for Asta's headband back knot.
 * Starts narrow at knot (0,0,0), extends DOWNWARD (-y) and slightly BACK (+z)
 * so that with initial rotation.x ~ 0.25 it hangs cleanly downward & back!
 */
function createHeadbandTailGeo(length = 0.25, maxWidth = 0.068, curveOutZ = 0.145, curveSideX = 0.025) {
  const segs = 10;
  const cols = 4; // 4-point thin ribbon cross-section for real cloth thickness
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = -t * length;
    // Curves gently backward (+z) so even under +0.25..+0.32 rotation.x it clears the nape cleanly
    const z = t * curveOutZ + Math.sin(t * Math.PI) * 0.018;
    const x = t * t * curveSideX;

    // Narrow at knot -> widens gracefully mid-ribbon -> sharp diagonal cloth point at tip
    let halfW;
    if (i === segs) {
      halfW = 0.002;
    } else if (t < 0.22) {
      halfW = maxWidth * (0.28 + 0.72 * (t / 0.22)) * 0.5;
    } else {
      halfW = maxWidth * Math.pow(1.0 - (t - 0.22) / 0.78, 0.75) * 0.5;
    }
    const halfThick = 0.0065 * (1.0 - 0.65 * t);

    // 4 vertices around thin oval-diamond cross-section
    const ring = [
      [x - halfW, y, z],
      [x, y, z + halfThick],
      [x + halfW, y, z],
      [x, y, z - halfThick],
    ];
    for (let j = 0; j < cols; j++) {
      positions.push(ring[j][0], ring[j][1], ring[j][2]);
      uvs.push(j / cols, t);
    }
  }

  for (let i = 0; i < segs; i++) {
    const a = i * cols;
    const b = (i + 1) * cols;
    for (let j = 0; j < cols; j++) {
      const jn = (j + 1) % cols;
      indices.push(a + j, b + j, b + jn);
      indices.push(a + j, b + jn, a + jn);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Custom-contoured Black Bulls Capelet based on unrotated CylinderGeometry UVs!
 *   u = 0.0/1.0 (+z BACK): crisp inverted V-notch in the hem!
 *   u = 0.50    (-z FRONT): tall inverted V-split revealing white tunic chest!
 * Because v=0 follows the exact hem elevation at every angle theta, the painted gold
 * hem border at the bottom of createCapeletTexture() traces EVERY notch crisply!
 */
function createCapeletGeometry() {
  const radialSegs = 64;
  const heightSegs = 12;
  const geo = new THREE.CylinderGeometry(0.142, 0.348, 0.285, radialSegs, heightSegs, true);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  const yTopBase = 0.1425;
  const yBotBase = -0.1425;

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i); // 0..1: 0/1 = +z BACK, 0.5 = -z FRONT
    const v = uv.getY(i); // 1 = top collar, 0 = bottom hem
    const t = 1.0 - v;    // 0 at top collar -> 1 at bottom hem
    const theta = u * Math.PI * 2;

    // Distance in radians from BACK center (theta = 0 or 2*PI) and FRONT center (theta = PI)
    const distBack = Math.min(theta, Math.PI * 2 - theta);
    const distFront = Math.abs(theta - Math.PI);

    // Back inverted V-notch (+z): crisp upward peak right at back center (matches Back View!)
    const backNotchHalfWidth = 0.44; // ~25 deg each side
    const backNotchLift =
      distBack < backNotchHalfWidth ? 0.088 * (1.0 - distBack / backNotchHalfWidth) : 0.0;

    // Front V-split (-z): opens cleanly from gold collar clasp down to hem revealing white tunic!
    const frontSplitHalfWidth = 0.46; // ~26 deg each side
    const frontSplitLift =
      distFront < frontSplitHalfWidth
        ? 0.215 * Math.pow(1.0 - distFront / frontSplitHalfWidth, 0.92)
        : 0.0;

    // Gentle side shoulder hem curve (slightly longer over outer chest/shoulders)
    const sideDip = -0.012 * Math.sin(theta) * Math.sin(theta);

    const yTop = yTopBase - 0.012 * Math.max(0, -Math.cos(theta)); // slight front collar dip
    const yBot = yBotBase + backNotchLift + frontSplitLift + sideDip;
    const y = yTop + (yBot - yTop) * t;

    // Rounded organic shoulder mantle radius profile (hugs shoulders smoothly instead of stiff cone!)
    const rCollar = 0.138;
    const rHem = 0.345;
    const shoulderCurve = Math.pow(t, 0.62);
    // Subtle organic cloth ripple along bottom hem
    const ripple = 0.008 * t * t * Math.sin(theta * 7.0);
    // Slightly fuller front-to-back ellipsoid balance so sleeves tuck inside cleanly
    const rxScale = 1.04;
    const rzScale = 0.96;
    const r = rCollar + (rHem - rCollar) * shoulderCurve + ripple;

    const x = Math.sin(theta) * r * rxScale;
    const z = Math.cos(theta) * r * rzScale;
    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted volumetric folded hood resting prominently on Asta's upper back (+z)
 * matching Back View & Side View turnaround: plush draped cowl pouch, center fold crease,
 * shadowed inner hood pocket, and crisp antique-gold trim piping!
 */
function createFoldedHood(charcoalMat, goldMat) {
  const hoodGroup = new THREE.Group();

  const radSegs = 32;
  const hSegs = 10;
  const thetaSpan = Math.PI * 0.96;
  const thetaStart = -thetaSpan * 0.5;
  const hoodGeo = new THREE.CylinderGeometry(0.150, 0.295, 0.195, radSegs, hSegs, true, thetaStart, thetaSpan);
  const pos = hoodGeo.attributes.position;
  const uv = hoodGeo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i); // 0..1 across back shoulder arc
    const t = 1.0 - uv.getY(i); // 0 at neck collar -> 1 at folded lower hood edge
    const centerFactor = Math.sin(u * Math.PI); // 1 at center back (+z), 0 at sides
    const theta = thetaStart + u * thetaSpan;

    // Distinct billowing folded hood pouch projecting cleanly behind the neck/shoulders (+z)!
    const drapePuff = Math.sin(t * Math.PI) * 0.082 * (0.35 + 0.65 * Math.pow(centerFactor, 0.8));
    // Subtle organic center cloth crease folded into the back of the hood
    const centerFold = -0.014 * Math.exp(-Math.pow((u - 0.5) * 9.0, 2)) * Math.sin(t * Math.PI);
    const r = 0.154 + 0.152 * Math.pow(t, 0.72) + drapePuff + centerFold;
    // Rounded trapezoidal hood drape resting cleanly above the back V-notch
    const y = 0.088 - t * (0.145 + 0.048 * Math.pow(centerFactor, 0.75)) + Math.sin(t * Math.PI) * 0.022;

    pos.setXYZ(i, Math.sin(theta) * r * 1.03, y, Math.cos(theta) * r * 1.08);
  }
  hoodGeo.computeVertexNormals();

  const hoodMesh = new THREE.Mesh(hoodGeo, charcoalMat);
  hoodGroup.add(hoodMesh);

  // Soft pillowed upper-back hood-pocket roll giving unmistakable side-view folded hood volume!
  const hoodRollMat = new THREE.MeshStandardMaterial({
    color: 0x222128,
    roughness: 0.84,
    metalness: 0.04,
  });
  const rollPts = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const cf = Math.sin(u * Math.PI);
    const theta = thetaStart + u * thetaSpan;
    const r = 0.195 + 0.068 * cf;
    const y = 0.064 - 0.036 * cf;
    rollPts.push(new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r * 1.08));
  }
  const hoodRoll = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rollPts), 22, 0.032, 10, false),
    hoodRollMat
  );
  hoodGroup.add(hoodRoll);

  // Crisp gold border trim tracing the lower draped rim of the folded hood
  const rimPts = [];
  for (let i = 0; i <= 26; i++) {
    const u = i / 26;
    const cf = Math.sin(u * Math.PI);
    const theta = thetaStart + u * thetaSpan;
    const r = 0.306;
    const y = 0.088 - (0.145 + 0.048 * Math.pow(cf, 0.75));
    rimPts.push(new THREE.Vector3(Math.sin(theta) * r * 1.03, y, Math.cos(theta) * r * 1.08));
  }
  const goldTrim = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts), 30, 0.0115, 8, false),
    goldMat
  );
  hoodGroup.add(goldTrim);

  // Gold neck-collar piping along the upper folded hood opening
  const topPts = [];
  for (let i = 0; i <= 22; i++) {
    const u = i / 22;
    const theta = thetaStart + u * thetaSpan;
    topPts.push(new THREE.Vector3(Math.sin(theta) * 0.168, 0.086, Math.cos(theta) * 0.168));
  }
  const topTrim = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topPts), 24, 0.009, 8, false),
    goldMat
  );
  hoodGroup.add(topTrim);

  return hoodGroup;
}

// ---------------------------------------------------------------------------
// 1. Export: buildChibiAsta3D()
// ---------------------------------------------------------------------------

export function buildChibiAsta3D() {
  const root = new THREE.Group();
  root.name = 'ChibiAsta3D';

  // ---- Shared Materials ----
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf7d5bc,
    roughness: 0.72,
    metalness: 0.02,
  });

  const faceTex = createAstaFaceTexture();
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.68,
    metalness: 0.02,
  });

  const hairTex = createAstaHairTexture();
  const hairMat = new THREE.MeshStandardMaterial({
    map: hairTex,
    color: 0xf7f3e8, // Warm ash-silver balance against cool blue moonlight (#d8d7cf look, never icy blue!)
    emissive: 0x2b2720,
    emissiveIntensity: 0.16, // Soft warm neutral fill (well below bloom threshold, zero cool-blue cast)
    roughness: 0.80,
    metalness: 0.02,
  });

  const headbandTex = createHeadbandTexture();
  const headbandMat = new THREE.MeshStandardMaterial({
    map: headbandTex,
    roughness: 0.78,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const blackClothMat = new THREE.MeshStandardMaterial({
    color: 0x222228,
    roughness: 0.80,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const capeletTex = createCapeletTexture();
  const capeletMat = new THREE.MeshStandardMaterial({
    map: capeletTex,
    roughness: 0.76,
    metalness: 0.10,
    side: THREE.DoubleSide,
  });

  const charcoalHoodMat = new THREE.MeshStandardMaterial({
    color: 0x2b2a31,
    roughness: 0.78,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const goldMetalMat = new THREE.MeshStandardMaterial({
    color: 0xf0cc65,
    emissive: 0x2a1f08,
    emissiveIntensity: 0.14, // Warm antique gold sheen that gleams under moonlight without an envMap
    roughness: 0.34,
    metalness: 0.44,
  });

  const tunicTex = createTunicTexture();
  const tunicMat = new THREE.MeshStandardMaterial({
    map: tunicTex,
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const slateBlueMat = new THREE.MeshStandardMaterial({
    color: 0x355070,
    roughness: 0.80,
    metalness: 0.04,
  });

  const cuffWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xe7e4db,
    roughness: 0.78,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const beltMat = new THREE.MeshStandardMaterial({
    map: createLeatherTexture('#7c5439', '#4d321f'),
    roughness: 0.68,
    metalness: 0.08,
  });

  const bootLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x734c33,
    roughness: 0.66,
    metalness: 0.08,
  });

  const bootCuffMat = new THREE.MeshStandardMaterial({
    color: 0x623f29,
    roughness: 0.70,
    metalness: 0.06,
  });

  const bootSoleMat = new THREE.MeshStandardMaterial({
    color: 0x39251a,
    roughness: 0.85,
    metalness: 0.04,
  });

  const bootToeCreamMat = new THREE.MeshStandardMaterial({
    color: 0xe3ddd0,
    roughness: 0.68,
    metalness: 0.04,
  });

  // =========================================================================
  // BODY & SEATED POSE (y = 0.0 ground flush up to neck at y = 0.61)
  // =========================================================================
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // ---- Seated Pelvis & Baggy Pants Core (grounded & flatter underneath so back silhouette isn't egg-shaped!) ----
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.215, 24, 18), slateBlueMat);
  pelvis.scale.set(1.04, 0.46, 0.92);
  pelvis.position.set(0, 0.094, 0.005);
  bodyGroup.add(pelvis);

  // ---- Off-White Under-Tunic Torso & Cinched Pleated Skirt Hem ----
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.180, 0.214, 0.36, 28), tunicMat);
  torso.position.set(0, 0.40, 0.0);
  bodyGroup.add(torso);

  // Pleated flared off-white tunic hem gathered cleanly under the waist belt (y=0.12..0.28)
  const tunicHemGeo = new THREE.CylinderGeometry(0.208, 0.258, 0.160, 36, 4, true);
  {
    const pos = tunicHemGeo.attributes.position;
    const uv = tunicHemGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i);
      const t = 1.0 - uv.getY(i); // 0 at waist belt -> 1 at bottom hem
      const theta = u * Math.PI * 2;
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const r = Math.hypot(vx, vz) || 1;
      // Subtle organic vertical linen cloth pleats flaring outward cleanly over seated hips
      const pleat = 0.011 * t * t * Math.cos(theta * 8.0) + 0.005 * t * Math.sin(theta * 5.0);
      const s = (r + pleat) / r;
      pos.setXYZ(i, vx * s, vy, vz * s);
    }
    tunicHemGeo.computeVertexNormals();
  }
  const tunicHem = new THREE.Mesh(tunicHemGeo, tunicMat);
  tunicHem.position.set(0, 0.200, -0.004);
  bodyGroup.add(tunicHem);

  // Soft rounded neck base collar + skin neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.102, 0.14, 20), skinMat);
  neck.position.set(0, 0.60, 0.0);
  bodyGroup.add(neck);

  // ---- Brown Leather Belt (cinched crisp waist!) + Rectangular Gold Buckle ----
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.220, 0.228, 0.064, 32), beltMat);
  belt.position.set(0, 0.278, -0.002);
  bodyGroup.add(belt);

  // Diagonal brown leather Grimoire back-strap sweeping across lower back-left (matching Back View!)
  const backStrapPts = [];
  for (let i = 0; i <= 14; i++) {
    const f = i / 14;
    const ang = -0.15 - f * 1.45; // sweeps from center-back (+z) to left hip (-x)
    const r = 0.238 + 0.025 * f;
    const y = 0.272 - 0.055 * f;
    backStrapPts.push(new THREE.Vector3(Math.sin(ang) * r, y, Math.cos(ang) * r));
  }
  const backStrap = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(backStrapPts), 16, 0.016, 6, false),
    beltMat
  );
  bodyGroup.add(backStrap);

  // Rectangular Gold Belt Buckle centered at front (-z)
  const buckleGroup = new THREE.Group();
  buckleGroup.position.set(0, 0.278, -0.226);
  const bW = 0.088;
  const bH = 0.072;
  const bT = 0.013;
  const barTop = new THREE.Mesh(new THREE.BoxGeometry(bW, bT, 0.016), goldMetalMat);
  barTop.position.y = bH * 0.5 - bT * 0.5;
  const barBot = barTop.clone();
  barBot.position.y = -bH * 0.5 + bT * 0.5;
  const barL = new THREE.Mesh(new THREE.BoxGeometry(bT, bH, 0.016), goldMetalMat);
  barL.position.x = -bW * 0.5 + bT * 0.5;
  const barR = barL.clone();
  barR.position.x = bW * 0.5 - bT * 0.5;
  const bucklePin = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, bW * 0.55, 8), goldMetalMat);
  bucklePin.rotation.z = Math.PI / 2;
  bucklePin.position.set(0.006, 0, -0.005);
  // Small leather keeper loop right beside buckle (on Asta's left: -x)
  const keeper = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.074, 0.022), beltMat);
  keeper.position.set(-0.068, 0, 0.006);
  buckleGroup.add(barTop, barBot, barL, barR, bucklePin, keeper);
  bodyGroup.add(buckleGroup);

  // ---- Grimoire Pouch & 5-Leaf Grimoire Book on Asta's LEFT Hip (-x) ----
  const grimoireGroup = new THREE.Group();
  // Mounted on Asta's LEFT hip (-x), slightly angled outward to clear seated thigh cleanly
  grimoireGroup.position.set(-0.268, 0.205, -0.025);
  grimoireGroup.rotation.set(0.08, 0.14, -0.22);

  // Diagonal brown leather holster strap hanging from belt
  const strapMesh = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.125, 0.048), beltMat);
  strapMesh.position.set(0.025, 0.085, 0.0);
  strapMesh.rotation.z = 0.26;
  grimoireGroup.add(strapMesh);

  // Weathered 5-leaf Grimoire Book
  const coverTex = createGrimoireCoverTexture();
  const coverMat = new THREE.MeshStandardMaterial({
    map: coverTex,
    roughness: 0.72,
    metalness: 0.12,
  });
  const spineMat = new THREE.MeshStandardMaterial({ color: 0x4e3422, roughness: 0.75 });
  const pagesMat = new THREE.MeshStandardMaterial({ color: 0xddd3be, roughness: 0.88 });

  // Book block: outer left cover (-x face of book) shows the 5-leaf clover clearly in Side View!
  // BoxGeometry face order: [+x, -x, +y, -y, +z, -z]
  const bookMats = [spineMat, coverMat, pagesMat, pagesMat, pagesMat, pagesMat];
  const bookCover = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.195, 0.152), bookMats);
  grimoireGroup.add(bookCover);

  // Slightly recessed pages protruding subtly at front edge (-z) for realism
  const pagesBlock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.180, 0.146), pagesMat);
  pagesBlock.position.set(0.002, 0, -0.008);
  grimoireGroup.add(pagesBlock);

  // Snug brown leather pouch band cradling bottom & spine of the Grimoire
  const pouchWrap = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.078, 0.162), beltMat);
  pouchWrap.position.set(0.002, -0.064, 0.004);
  grimoireGroup.add(pouchWrap);

  const pouchBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.026, 0.024), goldMetalMat);
  pouchBuckle.position.set(-0.036, -0.048, -0.01);
  grimoireGroup.add(pouchBuckle);
  bodyGroup.add(grimoireGroup);

  // ---- Black Bulls Capelet + Gold Clasp + Folded Back Hood ----
  const capeletGroup = new THREE.Group();
  capeletGroup.position.set(0, 0.458, 0.0);

  const capeletMesh = new THREE.Mesh(createCapeletGeometry(), capeletMat);
  capeletGroup.add(capeletMesh);

  // Round metallic gold clasp button on Asta's RIGHT collar (+x, -z)
  const claspGroup = new THREE.Group();
  claspGroup.position.set(0.072, 0.095, -0.174);
  claspGroup.rotation.set(-0.32, -0.35, 0.0);

  const claspBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.030, 0.014, 20), goldMetalMat);
  claspBtn.rotation.x = Math.PI / 2;
  const claspRim = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0045, 8, 20), goldMetalMat);
  // Short gold fastening cord linking across the top of the front split
  const claspCord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.068, 8), goldMetalMat);
  claspCord.rotation.z = Math.PI / 2 + 0.14;
  claspCord.position.set(-0.036, -0.005, 0.004);
  claspGroup.add(claspBtn, claspRim, claspCord);
  capeletGroup.add(claspGroup);

  // Folded charcoal hood with gold trim resting neatly on upper back (+z)
  const foldedHood = createFoldedHood(charcoalHoodMat, goldMetalMat);
  foldedHood.position.set(0, 0.065, 0.015);
  capeletGroup.add(foldedHood);

  bodyGroup.add(capeletGroup);

  // ---- Arms: Upper Arms Tucked CLEANLY UNDERNEATH Capelet! ----
  // Slate-blue sleeves emerge below capelet hem -> rolled off-white cuffs -> bare forearms -> chibi hands on knees
  const buildArm = (side) => {
    // side = +1 (Asta's right), -1 (Asta's left)
    const arm = new THREE.Group();

    // Upper sleeve starts INSIDE capelet (y=0.41, x=±0.165, strictly beneath shoulder curve!)
    // and angles smoothly DOWNWARD & FORWARD so it emerges cleanly UNDER the capelet hem!
    const sleeveCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.165, 0.415, -0.015),
      new THREE.Vector3(side * 0.235, 0.340, -0.075),
      new THREE.Vector3(side * 0.262, 0.275, -0.155),
    ]);
    const sleeveGeo = new THREE.TubeGeometry(sleeveCurve, 12, 0.056, 14, false);
    const sleeveMesh = new THREE.Mesh(sleeveGeo, slateBlueMat);
    arm.add(sleeveMesh);

    // Rolled-up off-white cuff with crisp flared collar profile
    const cuffGroup = new THREE.Group();
    cuffGroup.position.set(side * 0.264, 0.268, -0.168);
    // Align cuff along forearm direction toward knee
    cuffGroup.lookAt(side * 0.205, 0.195, -0.315);

    const cuffOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.072, 0.072, 18, 1, false), cuffWhiteMat);
    cuffOuter.rotation.x = Math.PI / 2;
    // Small inner dark gap for depth
    const cuffInner = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.074, 14), slateBlueMat);
    cuffInner.rotation.x = Math.PI / 2;
    cuffGroup.add(cuffOuter, cuffInner);
    arm.add(cuffGroup);

    // Bare warm-peach forearm extending from cuff to knee
    const forearmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.260, 0.262, -0.176),
      new THREE.Vector3(side * 0.232, 0.228, -0.246),
      new THREE.Vector3(side * 0.202, 0.208, -0.305),
    ]);
    const forearmMesh = new THREE.Mesh(new THREE.TubeGeometry(forearmCurve, 10, 0.040, 12, false), skinMat);
    arm.add(forearmMesh);

    // Cute chibi hand resting gently atop knee
    const handGroup = new THREE.Group();
    handGroup.position.set(side * 0.196, 0.204, -0.318);
    handGroup.rotation.set(0.32, side * 0.28, -side * 0.15);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), skinMat);
    palm.scale.set(1.0, 0.72, 1.15);
    handGroup.add(palm);

    // Subtle curled chibi fingers & thumb
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.024, 6, 8), skinMat);
    thumb.position.set(-side * 0.036, -0.006, -0.015);
    thumb.rotation.set(0.6, 0, side * 0.55);
    handGroup.add(thumb);

    for (let f = 0; f < 3; f++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.022, 6, 8), skinMat);
      finger.position.set((f - 1) * 0.022, -0.010, -0.042);
      finger.rotation.x = 0.85;
      handGroup.add(finger);
    }
    arm.add(handGroup);

    return arm;
  };
  bodyGroup.add(buildArm(1));  // Right arm
  bodyGroup.add(buildArm(-1)); // Left arm

  // ---- Seated Baggy Slate-Blue Knickerbocker Pants & Brown Boots w/ Cream Toe Caps ----
  const buildSeatedLeg = (side) => {
    // side = +1 (Right leg), -1 (Left leg)
    const leg = new THREE.Group();

    // Baggy upper thigh extending forward (-z) & slightly outward (±x)
    const thighCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.115, 0.135, -0.015),
      new THREE.Vector3(side * 0.170, 0.165, -0.155),
      new THREE.Vector3(side * 0.202, 0.158, -0.288),
    ]);
    const thighMesh = new THREE.Mesh(new THREE.TubeGeometry(thighCurve, 12, 0.092, 16, false), slateBlueMat);
    leg.add(thighMesh);

    // Puffy gathered knickerbocker knee puff
    const kneePuff = new THREE.Mesh(new THREE.SphereGeometry(0.096, 16, 14), slateBlueMat);
    kneePuff.scale.set(1.06, 0.92, 1.05);
    kneePuff.position.set(side * 0.204, 0.152, -0.295);
    leg.add(kneePuff);

    // Baggy calf angling smoothly down toward ground boot
    const calfCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.204, 0.148, -0.298),
      new THREE.Vector3(side * 0.212, 0.105, -0.345),
      new THREE.Vector3(side * 0.218, 0.072, -0.382),
    ]);
    const calfMesh = new THREE.Mesh(new THREE.TubeGeometry(calfCurve, 8, 0.072, 14, false), slateBlueMat);
    leg.add(calfMesh);

    // Cinched knickerbocker bottom cuff band
    const pantCuff = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.018, 8, 16), slateBlueMat);
    pantCuff.position.set(side * 0.216, 0.088, -0.368);
    pantCuff.rotation.set(Math.PI * 0.36, 0, -side * 0.12);
    leg.add(pantCuff);

    // ---- Brown Ankle Boot with Cream-White Toe Cap & Dark Sole (resting flush at y=0.0!) ----
    const boot = new THREE.Group();
    boot.position.set(side * 0.222, 0.0, -0.405);
    boot.rotation.y = -side * 0.24; // Slightly splayed naturally outward

    // Boot ankle shaft (brown leather)
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.105, 16), bootLeatherMat);
    shaft.position.set(0, 0.078, 0.022);
    shaft.rotation.x = 0.28;
    boot.add(shaft);

    // Rolled darker-brown leather boot collar rim
    const collarRim = new THREE.Mesh(new THREE.TorusGeometry(0.060, 0.014, 8, 16), bootCuffMat);
    collarRim.position.set(0, 0.118, 0.036);
    collarRim.rotation.x = Math.PI / 2 + 0.28;
    boot.add(collarRim);

    // Main rounded brown boot foot body
    const footMain = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 12), bootLeatherMat);
    footMain.scale.set(1.04, 0.72, 1.32);
    footMain.position.set(0, 0.052, -0.012);
    boot.add(footMain);

    // Iconic cream-white rounded toe cap covering front tip of boot!
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 12), bootToeCreamMat);
    toeCap.scale.set(1.02, 0.66, 0.92);
    toeCap.position.set(0, 0.046, -0.062);
    boot.add(toeCap);

    // Two crisp dark vertical stitch lines on the cream toe cap (matching Front View!)
    for (const sx of [-0.018, 0.018]) {
      const stitch = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.028, 0.044), bootSoleMat);
      stitch.position.set(sx, 0.056, -0.088);
      stitch.rotation.x = 0.55;
      boot.add(stitch);
    }

    // Dark brown sole plate resting cleanly at y = 0.0
    const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.070, 0.074, 0.024, 16), bootSoleMat);
    sole.scale.set(1.02, 1.0, 1.56);
    sole.position.set(0, 0.012, -0.024);
    boot.add(sole);

    leg.add(boot);
    return leg;
  };
  bodyGroup.add(buildSeatedLeg(1));
  bodyGroup.add(buildSeatedLeg(-1));

  // =========================================================================
  // HEAD GROUP (pivoted cleanly at neck base y=0.61 for natural stargazing sway!)
  // =========================================================================
  const headGroup = new THREE.Group();
  headGroup.name = 'AstaHeadGroup';
  headGroup.position.set(0, 0.61, 0.0);
  root.add(headGroup);

  // Subtle upward stargazing base tilt (gentle, keeps face 100% readable in Front View too!)
  headGroup.rotation.x = 0.05;

  // Matched chibi skull container: uniform slight chibi cheek width so head, hair caps,
  // and 360-degree headband share EXACT radial clearances with ZERO clipping!
  const skullGroup = new THREE.Group();
  skullGroup.position.set(0, 0.315, 0.0);
  skullGroup.scale.set(1.04, 0.97, 1.0);
  headGroup.add(skullGroup);

  // ---- 1. Sculpted Chibi Head with Soft Cheek Fullness, Tapered Chin & Rotated UV (u=0.5 at -z!) ----
  const headGeo = new THREE.SphereGeometry(0.365, 44, 34);
  headGeo.rotateY(Math.PI / 2);
  {
    const pos = headGeo.attributes.position;
    const r0 = 0.365;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const ny = y / r0; // +1 at top pole -> -1 at chin pole
      if (ny < 0) {
        const low = -ny; // 0 at equator -> 1 at bottom
        // Soft chubby anime cheeks around ny ~ -0.28, gently tapering into a cute chibi chin below -0.45!
        const cheekFull = Math.exp(-Math.pow((low - 0.28) / 0.24, 2)) * 0.038;
        const chinTaper = Math.pow(Math.max(0, (low - 0.38) / 0.62), 1.45) * 0.135;
        x *= 1.0 + cheekFull - chinTaper;
        // Subtle gentle forward chibi chin point on the front lower jaw (z < 0)
        if (z < 0) {
          const frontWeight = Math.min(1, -z / r0);
          const chinPull = Math.exp(-Math.pow((low - 0.68) / 0.26, 2)) * frontWeight;
          z -= chinPull * 0.018;
          y -= chinPull * 0.014;
        }
      }
      pos.setXYZ(i, x, y, z);
    }
    headGeo.computeVertexNormals();
  }
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  skullGroup.add(headMesh);

  // ---- Cute Readable Sculpted Anime Ears ----
  const earInnerMat = new THREE.MeshStandardMaterial({ color: 0xe7b296, roughness: 0.76 });
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(side * 0.378, -0.036, 0.014);
    ear.rotation.set(0, side * 0.24, -side * 0.14);

    const outerEar = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 12), skinMat);
    outerEar.scale.set(0.50, 1.12, 0.88);
    const innerEar = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 10), earInnerMat);
    innerEar.scale.set(0.34, 0.86, 0.68);
    innerEar.position.set(side * 0.013, -0.004, -0.017);
    ear.add(outerEar, innerEar);
    skullGroup.add(ear);
  }

  // ---- 2. Sealed Hair Top Cap & Non-Overlapping Back Hair Shell (ZERO Z-fighting, ZERO crown slits!) ----
  // Top cap: smooth solid r=0.382 (NO concave dents!) extending cleanly to theta = 0.415*PI
  // (still strictly inside headband bottom rim in front & meeting hairBackShell seamlessly under headband!)
  const hairTopCapGeo = new THREE.SphereGeometry(0.382, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.415);
  {
    const pos = hairTopCapGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const r = Math.hypot(vx, vy, vz) || 1;
      const theta = Math.acos(THREE.MathUtils.clamp(vy / r, -1, 1));
      const phi = Math.atan2(vz, vx);
      // Strictly non-negative subtle crown fullness so r NEVER dips below 0.382 (eliminating any side-crown slit!)
      const edgeFade = Math.sin(Math.min(1, theta / (Math.PI * 0.415)) * Math.PI);
      const gentleFull = (0.006 + 0.005 * Math.sin(phi * 5.0 + 0.4) * 0.5) * edgeFade;
      const scale = (r + Math.max(0, gentleFull)) / r;
      pos.setXYZ(i, vx * scale, vy * scale, vz * scale);
    }
    hairTopCapGeo.computeVertexNormals();
  }
  const hairTopCap = new THREE.Mesh(hairTopCapGeo, hairMat);
  hairTopCap.userData.noShadow = true;
  hairTopCap.castShadow = false;
  hairTopCap.receiveShadow = false;
  skullGroup.add(hairTopCap);

  // Lower back hair shell: strictly smaller radius (0.374 < 0.382), starts at theta = 0.415*PI,
  // and narrowed behind the ears (phiStart = 0.24, phiLength = PI - 0.48) so there is zero vertical step under ears!
  const hairBackShellGeo = new THREE.SphereGeometry(
    0.374,
    28,
    18,
    0.24,
    Math.PI - 0.48,
    Math.PI * 0.415,
    Math.PI * 0.34
  );
  const hairBackShell = new THREE.Mesh(hairBackShellGeo, hairMat);
  hairBackShell.userData.noShadow = true;
  hairBackShell.castShadow = false;
  hairBackShell.receiveShadow = false;
  skullGroup.add(hairBackShell);

  // ---- 3. Full 360° Black Headband (r = 0.396..0.408 > hair cap r = 0.378!) ----
  const headbandGroup = new THREE.Group();
  headbandGroup.position.set(0, 0.056, 0.0);
  // Tilted gently DOWN toward the back knot (matching Side View turnaround!)
  headbandGroup.rotation.x = 0.19;
  skullGroup.add(headbandGroup);

  // Unrotated CylinderGeometry: u=0.5 front (-z), u=0.60 LEFT temple (-x, -z), u=0/1 back knot (+z)
  const bandGeo = new THREE.CylinderGeometry(0.394, 0.408, 0.118, 48, 4, true);
  const bandMesh = new THREE.Mesh(bandGeo, headbandMat);
  headbandGroup.add(bandMesh);

  // Soft cloth thickness rim rings at top & bottom borders so headband never reads paper-thin
  const topRim = new THREE.Mesh(new THREE.TorusGeometry(0.394, 0.0095, 8, 48), blackClothMat);
  topRim.rotation.x = Math.PI / 2;
  topRim.position.y = 0.058;
  const botRim = new THREE.Mesh(new THREE.TorusGeometry(0.406, 0.010, 8, 48), blackClothMat);
  botRim.rotation.x = Math.PI / 2;
  botRim.position.y = -0.058;
  headbandGroup.add(topRim, botRim);

  // Tied Back Cloth Knot at +z (center back of headband!)
  const knotGroup = new THREE.Group();
  knotGroup.position.set(0, -0.002, 0.412);
  const knotCore = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 12), blackClothMat);
  knotCore.scale.set(1.22, 0.86, 0.82);
  knotGroup.add(knotCore);

  // Pinched cloth gathering folds hugging either side of the back knot
  for (const s of [-1, 1]) {
    const fold = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.052, 6, 10), blackClothMat);
    fold.position.set(s * 0.058, 0.003, -0.010);
    fold.rotation.set(0, s * 0.25, Math.PI / 2 - s * 0.15);
    knotGroup.add(fold);
  }
  headbandGroup.add(knotGroup);

  // ---- Two Flat Tapered Cloth Ribbon Tails hanging DOWNWARD (-y, slightly back +z) ----
  // Mounted directly inside skullGroup at the exact back-knot world position so
  // initial rotation.x ~ 0.25 waves them cleanly DOWNWARD & slightly BACK without
  // compounding headbandGroup's tilt into the neck!
  const knotBackY = 0.056 - 0.412 * Math.sin(0.19); // ~ -0.022
  const knotBackZ = 0.412 * Math.cos(0.19);         // ~ +0.405

  const tailL = new THREE.Mesh(createHeadbandTailGeo(0.255, 0.072, 0.155, -0.032), blackClothMat);
  tailL.name = 'HeadbandTailL';
  tailL.position.set(-0.024, knotBackY - 0.008, knotBackZ + 0.006);
  tailL.rotation.set(0.24, -0.08, -0.28); // Splays gently left & hangs cleanly downward!

  const tailR = new THREE.Mesh(createHeadbandTailGeo(0.275, 0.074, 0.168, 0.034), blackClothMat);
  tailR.name = 'HeadbandTailR';
  tailR.position.set(0.024, knotBackY - 0.008, knotBackZ + 0.006);
  tailR.rotation.set(0.28, 0.08, 0.30); // Splays gently right & hangs cleanly downward!

  skullGroup.add(tailL, tailR);

  // ---- 4. Seamless Layered Nendoroid-Style Anime Hair Clumps (NO sea-urchin spikes, NO shadow dots!) ----
  const hairSpikesGroup = new THREE.Group();
  skullGroup.add(hairSpikesGroup);

  const addLock = ({ pos, rot, len, w, thick, cz = 0, cx = 0, taperPow = 0.60 }) => {
    const geo = createHairLockGeo(len, w, thick, cz, cx, 8, taperPow);
    const mesh = new THREE.Mesh(geo, hairMat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    // Disable per-lock self-shadows so individual tufts never cast dark polka-dots on the scalp!
    mesh.userData.noShadow = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    hairSpikesGroup.add(mesh);
    return mesh;
  };

  // (a) Single iconic slender curving top-center ahoge (graceful manga arc toward Asta's left / -x!)
  addLock({
    pos: [0.008, 0.362, -0.012],
    rot: [-0.04, 0.0, 0.14],
    len: 0.250,
    w: 0.052,
    thick: 0.028,
    cz: 0.032,
    cx: -0.125,
    taperPow: 0.76,
  });

  // (b) Broad Spherical-Contour Shingled Crown & Back-Crown Clumps hugging the upper dome!
  // Sealed tightly into hairTopCap (maxInnerR <= 0.354 << 0.382) with proud sculpted anime hair ridges!
  const addShingle = (opts) => {
    const mesh = new THREE.Mesh(createSkullShingleGeo(opts), hairMat);
    mesh.userData.noShadow = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    hairSpikesGroup.add(mesh);
    return mesh;
  };

  const crownShingles = [
    // Front-top crown shingles draping cleanly down to the front headband top rim (thetaEnd = 1.04)
    { thetaStart: 0.08, thetaEnd: 1.04, phiCenter: Math.PI,        phiSwirl: -0.06, widthRad: 0.74, liftMid: 0.024, liftTip: 0.008, thickness: 0.038 },
    { thetaStart: 0.10, thetaEnd: 1.08, phiCenter: Math.PI - 0.56, phiSwirl: -0.10, widthRad: 0.70, liftMid: 0.024, liftTip: 0.008, thickness: 0.038 },
    { thetaStart: 0.10, thetaEnd: 1.08, phiCenter: Math.PI + 0.56, phiSwirl:  0.10, widthRad: 0.70, liftMid: 0.024, liftTip: 0.008, thickness: 0.038 },
    // Side-crown lush overlapping shingles stopping cleanly ABOVE the side headband rim in dead-side view
    { thetaStart: 0.12, thetaEnd: 1.12, phiCenter:  1.95,          phiSwirl: -0.12, widthRad: 0.70, liftMid: 0.024, liftTip: 0.008, thickness: 0.040 },
    { thetaStart: 0.12, thetaEnd: 1.12, phiCenter: -1.95,          phiSwirl:  0.12, widthRad: 0.70, liftMid: 0.024, liftTip: 0.008, thickness: 0.040 },
    { thetaStart: 0.14, thetaEnd: 1.18, phiCenter:  1.32,          phiSwirl: -0.10, widthRad: 0.70, liftMid: 0.024, liftTip: 0.008, thickness: 0.040 },
    { thetaStart: 0.14, thetaEnd: 1.18, phiCenter: -1.32,          phiSwirl:  0.10, widthRad: 0.70, liftMid: 0.024, liftTip: 0.008, thickness: 0.040 },
    // Back-crown broad overlapping anime hair shingles covering the ENTIRE upper-back dome cleanly to back headband!
    { thetaStart: 0.08, thetaEnd: 1.42, phiCenter:  0.00,          phiSwirl:  0.05, widthRad: 0.80, liftMid: 0.028, liftTip: 0.010, thickness: 0.042 },
    { thetaStart: 0.10, thetaEnd: 1.40, phiCenter:  0.48,          phiSwirl:  0.10, widthRad: 0.74, liftMid: 0.026, liftTip: 0.010, thickness: 0.040 },
    { thetaStart: 0.10, thetaEnd: 1.40, phiCenter: -0.48,          phiSwirl: -0.10, widthRad: 0.74, liftMid: 0.026, liftTip: 0.010, thickness: 0.040 },
    { thetaStart: 0.12, thetaEnd: 1.36, phiCenter:  0.94,          phiSwirl:  0.10, widthRad: 0.70, liftMid: 0.026, liftTip: 0.010, thickness: 0.040 },
    { thetaStart: 0.12, thetaEnd: 1.36, phiCenter: -0.94,          phiSwirl: -0.10, widthRad: 0.70, liftMid: 0.026, liftTip: 0.010, thickness: 0.040 },
    // Secondary shorter layered upper-back feathers giving rich manga hair tiers (embedded cleanly inside scalp!)
    { thetaStart: 0.16, thetaEnd: 1.05, phiCenter:  0.24,          phiSwirl:  0.08, widthRad: 0.58, liftMid: 0.028, liftTip: 0.014, thickness: 0.040 },
    { thetaStart: 0.16, thetaEnd: 1.05, phiCenter: -0.24,          phiSwirl: -0.08, widthRad: 0.58, liftMid: 0.028, liftTip: 0.014, thickness: 0.040 },
  ];
  for (const sh of crownShingles) addShingle(sh);

  // (c) Layered, Gracefully Curved & Tapered Anime Silhouette Tufts (NO straight radial cone-spikes!)
  // Flatter lenticular locks with natural sweeping curves matching Front/Side/Back turnaround!
  const silhouetteTufts = [
    // Soft curved top-crown tufts framing the single tall ahoge organically
    { pos: [-0.080, 0.302, -0.042], rot: [-0.14, 0.18, 0.48],   len: 0.165, w: 0.185, thick: 0.068, cz: -0.015, cx: -0.068, taperPow: 0.68 },
    { pos: [0.086, 0.298, -0.036],  rot: [-0.12, -0.16, -0.50], len: 0.158, w: 0.185, thick: 0.068, cz: -0.015, cx: 0.068, taperPow: 0.68 },
    { pos: [-0.012, 0.312, 0.062],  rot: [0.28, -0.10, 0.16],   len: 0.168, w: 0.190, thick: 0.068, cz: 0.068, cx: -0.030, taperPow: 0.68 },

    // Iconic Front/Back upper-corner gracefully curved sweeping tufts
    { pos: [-0.182, 0.244, -0.032], rot: [-0.08, 0.15, 0.88],   len: 0.220, w: 0.195, thick: 0.066, cz: 0.018, cx: -0.082, taperPow: 0.66 },
    { pos: [0.182, 0.244, -0.032],  rot: [-0.08, -0.15, -0.88], len: 0.220, w: 0.195, thick: 0.066, cz: 0.018, cx: 0.082, taperPow: 0.66 },

    // Prominent mid-side curved outward-sweeping flare locks right above headband temples
    { pos: [-0.262, 0.166, 0.015],  rot: [0.06, 0.12, 1.26],    len: 0.215, w: 0.185, thick: 0.064, cz: 0.038, cx: -0.072, taperPow: 0.66 },
    { pos: [0.262, 0.166, 0.015],   rot: [0.06, -0.12, -1.26],  len: 0.215, w: 0.185, thick: 0.064, cz: 0.038, cx: 0.072, taperPow: 0.66 },

    // Lower-side curved fluffy flare tufts hugging above the headband sides
    { pos: [-0.290, 0.112, 0.070],  rot: [0.14, -0.08, 1.50],   len: 0.182, w: 0.165, thick: 0.060, cz: 0.048, cx: -0.048, taperPow: 0.66 },
    { pos: [0.290, 0.112, 0.070],   rot: [0.14, 0.08, -1.50],   len: 0.182, w: 0.165, thick: 0.060, cz: 0.048, cx: 0.048, taperPow: 0.66 },

    // Swept upper-back flat curved anime tufts blending smoothly into the shingled back crown
    { pos: [-0.142, 0.262, 0.095],  rot: [0.32, -0.22, 0.56],   len: 0.205, w: 0.195, thick: 0.058, cz: 0.068, cx: -0.062, taperPow: 0.68 },
    { pos: [0.142, 0.262, 0.095],   rot: [0.32, 0.22, -0.56],   len: 0.205, w: 0.195, thick: 0.058, cz: 0.068, cx: 0.062, taperPow: 0.68 },
    { pos: [-0.232, 0.192, 0.125],  rot: [0.38, -0.30, 0.96],   len: 0.195, w: 0.185, thick: 0.056, cz: 0.062, cx: -0.055, taperPow: 0.68 },
    { pos: [0.232, 0.192, 0.125],   rot: [0.38, 0.30, -0.96],   len: 0.195, w: 0.185, thick: 0.056, cz: 0.062, cx: 0.055, taperPow: 0.68 },
  ];
  for (const s of silhouetteTufts) addLock(s);

  // (d) 5 Crisp V-Shaped Front Bangs emerging CLEANLY UNDERNEATH the Black Headband onto forehead!
  // Roots sit right at headband bottom rim (y=0.062..0.075) strictly inside headband inner wall (r=0.396),
  // while curving cleanly proud of forehead skin (r=0.372..0.382 > 0.365) -> ZERO clipping & crisp silhouette!
  const frontBangs = [
    // 1. Center V-bang (longest, tapering crisply right between his determined eyebrows!)
    { pos: [0.000, 0.074, -0.366],  rot: [Math.PI + 0.13, 0.0, 0.02],    len: 0.125, w: 0.096, thick: 0.024, cz: 0.004, cx: -0.006, taperPow: 0.72 },
    // 2. Inner-right bang (Asta's right / viewer's left)
    { pos: [0.088, 0.070, -0.356],  rot: [Math.PI + 0.13, -0.24, -0.06], len: 0.114, w: 0.088, thick: 0.024, cz: 0.004, cx: -0.010, taperPow: 0.72 },
    // 3. Inner-left bang (Asta's left / viewer's right)
    { pos: [-0.088, 0.070, -0.356], rot: [Math.PI + 0.13, 0.24, 0.06],   len: 0.116, w: 0.088, thick: 0.024, cz: 0.004, cx: 0.010, taperPow: 0.72 },
    // 4. Outer-right temple bang
    { pos: [0.172, 0.062, -0.324],  rot: [Math.PI + 0.11, -0.48, -0.10], len: 0.118, w: 0.090, thick: 0.024, cz: 0.002, cx: 0.012, taperPow: 0.72 },
    // 5. Outer-left temple bang
    { pos: [-0.172, 0.062, -0.324], rot: [Math.PI + 0.11, 0.48, 0.10],   len: 0.118, w: 0.090, thick: 0.024, cz: 0.002, cx: -0.012, taperPow: 0.72 },
  ];
  for (const b of frontBangs) addLock(b);

  // (e) Cheek Sideburns tucked strictly under headband lower side rim, proudly framing cheeks & ears
  const sideburns = [
    { pos: [0.326, 0.032, -0.172],  rot: [Math.PI + 0.08, -1.06, -0.10], len: 0.195, w: 0.094, thick: 0.026, cz: 0.006, cx: 0.010, taperPow: 0.70 },
    { pos: [-0.326, 0.032, -0.172], rot: [Math.PI + 0.08, 1.06, 0.10],   len: 0.195, w: 0.094, thick: 0.026, cz: 0.006, cx: -0.010, taperPow: 0.70 },
    { pos: [0.360, 0.018, -0.078],  rot: [Math.PI + 0.05, -1.36, -0.14], len: 0.160, w: 0.084, thick: 0.024, cz: 0.006, cx: 0.012, taperPow: 0.70 },
    { pos: [-0.360, 0.018, -0.078], rot: [Math.PI + 0.05, 1.36, 0.14],   len: 0.160, w: 0.084, thick: 0.024, cz: 0.006, cx: -0.012, taperPow: 0.70 },
  ];
  for (const sb of sideburns) addLock(sb);

  // (f) Lower Back Nape Tufts peeking out cleanly beneath the headband knot & behind ears!
  const napeTufts = [
    // Outer lower ear-back flares (matching unmistakable fluffy lower spikes in Front/Back/Side!)
    { pos: [-0.305, -0.065, 0.120], rot: [Math.PI - 0.18, 1.88, 0.46],  len: 0.205, w: 0.145, thick: 0.066, cz: -0.035, cx: -0.03 },
    { pos: [0.305, -0.065, 0.120],  rot: [Math.PI - 0.18, -1.88, -0.46], len: 0.205, w: 0.145, thick: 0.066, cz: -0.035, cx: 0.03 },
    // Mid-outer nape spikes sweeping cleanly down & slightly outward
    { pos: [-0.210, -0.115, 0.242], rot: [Math.PI - 0.25, 2.35, 0.34],  len: 0.210, w: 0.152, thick: 0.068, cz: -0.035, cx: -0.02 },
    { pos: [0.210, -0.115, 0.242],  rot: [Math.PI - 0.25, -2.35, -0.34], len: 0.210, w: 0.152, thick: 0.068, cz: -0.035, cx: 0.02 },
    // Center-left & center-right nape tufts peeking right under the headband tails!
    { pos: [-0.102, -0.142, 0.298], rot: [Math.PI - 0.22, 2.76, 0.20],  len: 0.200, w: 0.145, thick: 0.064, cz: -0.028, cx: -0.01 },
    { pos: [0.102, -0.142, 0.298],  rot: [Math.PI - 0.22, -2.76, -0.20], len: 0.200, w: 0.145, thick: 0.064, cz: -0.028, cx: 0.01 },
    // Center nape tuft
    { pos: [0.000, -0.160, 0.308],  rot: [Math.PI - 0.26, Math.PI, 0.0], len: 0.188, w: 0.148, thick: 0.064, cz: -0.028, cx: 0.0 },
  ];
  for (const nt of napeTufts) addLock(nt);

  enableShadows(root, true, true);

  // Required userData contract for scene.js animation
  root.userData.headGroup = headGroup;
  root.userData.headbandTails = [tailL, tailR];

  return root;
}

// ---------------------------------------------------------------------------
// 2. Export: buildDemonSlayerSword()
// ---------------------------------------------------------------------------

/**
 * Turnaround-accurate Demon-Slayer Broadsword:
 * - ExtrudeGeometry beveled tapered notched blade with mottled weathered-steel CanvasTexture
 * - Raised central fuller/ridge spine on both faces
 * - Flared pointed crossguard with central raised faceted diamond boss
 * - Crisscrossed leather-wrapped hilt with metal ferrules
 * - Hollow diamond-ring pommel (true 3D hollow hole!)
 *
 * Rests horizontally flat on its broad face inside the returned group:
 *   - Hilt & pommel toward -z, blade & tip toward +z, broad face UP (+y),
 *   so scene.js placement at (2.42, terrainY + 0.08, 0.7) with rotation (0.1, -0.78, -0.14)
 *   lays it diagonally on the hillside grass with hilt up-right and tip down-left!
 */
export function buildDemonSlayerSword() {
  const root = new THREE.Group();
  root.name = 'DemonSlayerSword';

  // Assemble upright along +Y first, then lay flat on grass via rotation.x = Math.PI / 2
  const sword = new THREE.Group();
  sword.rotation.x = Math.PI / 2;
  sword.position.set(0, 0.042, 0.14);
  root.add(sword);

  // ---- Materials (Matte Weathered Dark-Iron calibrated for nocturnal moonlight without envMap!) ----
  const steelTex = createWeatheredSteelTexture();
  steelTex.repeat.set(1.0, 1.0); // Exact 1:1 edge-to-edge bevel highlight mapping across normalized blade UVs!
  const bladeMat = new THREE.MeshStandardMaterial({
    map: steelTex,
    color: 0xe4e8f0,
    emissive: 0x181f2c,
    emissiveIntensity: 0.18, // Cool moonlight sheen so beveled weathered iron reads clearly against dark grass!
    roughness: 0.68,
    metalness: 0.28,
  });

  const guardMetalMat = new THREE.MeshStandardMaterial({
    color: 0x707784,
    emissive: 0x141924,
    emissiveIntensity: 0.14,
    roughness: 0.62,
    metalness: 0.34,
  });

  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x545a66,
    emissive: 0x10141e,
    emissiveIntensity: 0.12,
    roughness: 0.66,
    metalness: 0.30,
  });

  const hiltWrapMat = new THREE.MeshStandardMaterial({
    map: createWrappedHiltTexture(),
    roughness: 0.84,
    metalness: 0.06,
  });

  // ---- 1. Beveled Tapered Notched Broadsword Blade (y = 0.0 to y = 1.24) ----
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.072, 0.0);
  // Iconic concave ricasso inward notch at base (left side)
  bladeShape.quadraticCurveTo(-0.068, 0.062, -0.158, 0.095);
  // Broad subtly tapering blade edge with tiny weathered battle nick
  bladeShape.lineTo(-0.152, 0.52);
  bladeShape.lineTo(-0.144, 0.545);
  bladeShape.lineTo(-0.149, 0.57);
  bladeShape.lineTo(-0.136, 0.99);
  // Steep broad spear-like pointed tip
  bladeShape.lineTo(0.0, 1.24);
  // Right edge symmetric with subtle battle-worn character
  bladeShape.lineTo(0.136, 0.99);
  bladeShape.lineTo(0.148, 0.72);
  bladeShape.lineTo(0.141, 0.70);
  bladeShape.lineTo(0.151, 0.675);
  bladeShape.lineTo(0.158, 0.095);
  // Concave ricasso notch (right side)
  bladeShape.quadraticCurveTo(0.068, 0.062, 0.072, 0.0);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.017,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  // Center depth around z=0 and normalize UVs to [0..1] cleanly across the blade!
  bladeGeo.translate(0, 0, -0.012);
  const bPos = bladeGeo.attributes.position;
  const bUv = bladeGeo.attributes.uv;
  for (let i = 0; i < bPos.count; i++) {
    const px = bPos.getX(i);
    const py = bPos.getY(i);
    bUv.setXY(i, (px + 0.175) / 0.35, py / 1.25);
  }
  bUv.needsUpdate = true;
  bladeGeo.computeVertexNormals();

  const bladeMesh = new THREE.Mesh(bladeGeo, bladeMat);
  sword.add(bladeMesh);

  // Raised central fuller / diamond-ridge spine running along BOTH broad faces of the blade!
  const spineShape = new THREE.Shape();
  spineShape.moveTo(-0.028, 0.02);
  spineShape.lineTo(-0.020, 0.96);
  spineShape.lineTo(0.0, 1.19);
  spineShape.lineTo(0.020, 0.96);
  spineShape.lineTo(0.028, 0.02);
  spineShape.closePath();

  const spineGeo = new THREE.ExtrudeGeometry(spineShape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.008,
    bevelSegments: 1,
  });
  spineGeo.translate(0, 0, -0.022);
  const spineMesh = new THREE.Mesh(spineGeo, darkIronMat);
  sword.add(spineMesh);

  // ---- 2. Flared Pointed Crossguard with Raised Central Diamond Boss (y = -0.02) ----
  const guardShape = new THREE.Shape();
  guardShape.moveTo(-0.245, -0.018); // Left flared sharp point
  guardShape.lineTo(-0.185, 0.018);
  guardShape.lineTo(-0.088, 0.010);
  guardShape.lineTo(-0.056, 0.042);  // Center collar rise
  guardShape.lineTo(0.056, 0.042);
  guardShape.lineTo(0.088, 0.010);
  guardShape.lineTo(0.185, 0.018);
  guardShape.lineTo(0.245, -0.018);  // Right flared sharp point
  guardShape.lineTo(0.185, -0.054);
  guardShape.lineTo(0.082, -0.040);
  guardShape.lineTo(0.048, -0.072);  // Center collar drop toward grip
  guardShape.lineTo(-0.048, -0.072);
  guardShape.lineTo(-0.082, -0.040);
  guardShape.lineTo(-0.185, -0.054);
  guardShape.closePath();

  const guardGeo = new THREE.ExtrudeGeometry(guardShape, {
    depth: 0.046,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.009,
    bevelSegments: 2,
  });
  guardGeo.translate(0, 0, -0.023);
  const guardMesh = new THREE.Mesh(guardGeo, guardMetalMat);
  sword.add(guardMesh);

  // Raised faceted central diamond boss protruding cleanly on BOTH faces of crossguard!
  const bossGeo = new THREE.OctahedronGeometry(0.052, 0);
  bossGeo.scale(0.88, 1.18, 0.85);
  const bossMesh = new THREE.Mesh(bossGeo, darkIronMat);
  bossMesh.position.set(0, -0.016, 0);
  sword.add(bossMesh);

  // Small iron collar ferrule between crossguard & leather grip
  const topFerrule = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.040, 0.036, 14), guardMetalMat);
  topFerrule.position.set(0, -0.085, 0);
  sword.add(topFerrule);

  // ---- 3. Crisscrossed Leather-Wrapped Hilt (y = -0.10 to -0.42) ----
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.33, 16), hiltWrapMat);
  hilt.scale.set(1.08, 1.0, 0.88);
  hilt.position.set(0, -0.265, 0);
  sword.add(hilt);

  // Raised leather ridge rings along hilt for silhouette tactility
  for (let i = 0; i < 6; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.0055, 6, 16), darkIronMat);
    ring.scale.set(1.08, 0.88, 1.0);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, -0.135 - i * 0.052, 0);
    sword.add(ring);
  }

  // Bottom ferrule before pommel
  const botFerrule = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.044, 0.032, 14), guardMetalMat);
  botFerrule.position.set(0, -0.440, 0);
  sword.add(botFerrule);

  // ---- 4. Hollow Diamond-Ring Pommel (y = -0.45 to -0.59) ----
  const pommelOuter = new THREE.Shape();
  pommelOuter.moveTo(0, 0.068);
  pommelOuter.lineTo(0.056, 0.0);
  pommelOuter.lineTo(0, -0.072);
  pommelOuter.lineTo(-0.056, 0.0);
  pommelOuter.closePath();

  const pommelHole = new THREE.Path();
  pommelHole.moveTo(0, 0.030);
  pommelHole.lineTo(-0.025, 0.0);
  pommelHole.lineTo(0, -0.032);
  pommelHole.lineTo(0.025, 0.0);
  pommelHole.closePath();
  pommelOuter.holes.push(pommelHole);

  const pommelGeo = new THREE.ExtrudeGeometry(pommelOuter, {
    depth: 0.034,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.007,
    bevelSegments: 2,
  });
  pommelGeo.translate(0, 0, -0.017);
  const pommelMesh = new THREE.Mesh(pommelGeo, guardMetalMat);
  pommelMesh.position.set(0, -0.515, 0);
  sword.add(pommelMesh);

  enableShadows(root, true, true);
  return root;
}

// ---------------------------------------------------------------------------
// Companion Helpers & Shared Procedural Textures
// ---------------------------------------------------------------------------

let _cachedLightPoolTex = null;
function getGroundLightPoolTexture() {
  if (_cachedLightPoolTex) return _cachedLightPoolTex;
  const { canvas, ctx } = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 126);
  g.addColorStop(0.0, 'rgba(255, 232, 165, 0.72)');
  g.addColorStop(0.35, 'rgba(255, 200, 110, 0.34)');
  g.addColorStop(0.72, 'rgba(245, 170, 75, 0.10)');
  g.addColorStop(1.0, 'rgba(245, 160, 60, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  _cachedLightPoolTex = finalizeSRGBTexture(canvas);
  return _cachedLightPoolTex;
}

let _cachedContactShadowTex = null;
function getContactShadowTexture() {
  if (_cachedContactShadowTex) return _cachedContactShadowTex;
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(4, 7, 14, 0.56)');
  g.addColorStop(0.52, 'rgba(5, 9, 18, 0.28)');
  g.addColorStop(1.0, 'rgba(5, 9, 18, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _cachedContactShadowTex = finalizeSRGBTexture(canvas);
  return _cachedContactShadowTex;
}

function createContactShadow(radius = 0.32, opacity = 0.85) {
  const geo = new THREE.CircleGeometry(radius, 24);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(geo, mat);
  shadow.position.y = 0.010;
  shadow.userData.noShadow = true;
  shadow.userData.isLightPool = true;
  shadow.raycast = () => {};
  return shadow;
}

function createHoverRing(accentColor, radius = 0.34) {
  // Keep RingGeometry in local XY and rotate mesh.rotation.x = -PI/2 so scene.js's
  // hoverRing.rotation.z spin keeps the ring 100% flat in the ground XZ plane!
  const ringGeo = new THREE.RingGeometry(radius - 0.035, radius, 36);
  const ringMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  ring.userData.noShadow = true;
  ring.userData.isHoverRing = true;
  ring.raycast = () => {}; // Keep raycasting crisp on the companion mesh itself
  return ring;
}

function createGroundLightPool(tintColor, radius = 0.92, opacity = 0.62) {
  const poolGeo = new THREE.CircleGeometry(radius, 32);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: getGroundLightPoolTexture(),
    color: tintColor,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pool = new THREE.Mesh(poolGeo, poolMat);
  pool.position.y = 0.016;
  pool.userData.noShadow = true;
  pool.userData.isLightPool = true;
  pool.raycast = () => {};
  return pool;
}

function createKnitTexture(hexColor, stripeHex = null, { feltNoise = false } = {}) {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, 256, 256);

  if (stripeHex) {
    ctx.fillStyle = stripeHex;
    for (let y = 0; y < 256; y += 44) {
      ctx.fillRect(0, y, 256, 14);
    }
  }

  // Soft tactile woven wool / felt fiber speckle
  let s = 421;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const speckCount = feltNoise ? 520 : 280;
  for (let i = 0; i < speckCount; i++) {
    ctx.fillStyle = r() > 0.5 ? 'rgba(255,252,242,0.08)' : 'rgba(18,14,12,0.09)';
    ctx.fillRect(r() * 256, r() * 256, 2 + r() * 3, 2);
  }

  // Cozy cable-knit V-stitch weave
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2.2;
  for (let y = 4; y < 256; y += 14) {
    for (let x = 0; x < 256; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x + 2, y);
      ctx.lineTo(x + 7, y + 8);
      ctx.lineTo(x + 12, y);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.15)';
  ctx.lineWidth = 1.6;
  for (let y = 8; y < 256; y += 14) {
    for (let x = 0; x < 256; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x + 2, y);
      ctx.lineTo(x + 7, y + 7);
      ctx.lineTo(x + 12, y);
      ctx.stroke();
    }
  }
  return finalizeSRGBTexture(canvas, { wrap: THREE.RepeatWrapping, repeatX: 2, repeatY: 2 });
}

function createCompanionFaceTexture(eyeColorHex = '#4b362a') {
  const { canvas, ctx } = makeCanvas(512, 512);
  ctx.fillStyle = '#fae0cb';
  ctx.fillRect(0, 0, 512, 512);

  // Cute rosy cheeks
  for (const bx of [256 - 46, 256 + 46]) {
    ctx.save();
    ctx.translate(bx, 304);
    ctx.scale(0.5, 1.0);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 24);
    g.addColorStop(0, 'rgba(246, 136, 142, 0.45)');
    g.addColorStop(1, 'rgba(246, 136, 142, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Sparkling chibi companion eyes (isotropic scale 0.5x!)
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(256 + side * 30, 280);
    ctx.scale(0.5, 1.0);

    // Warm dark sparkly iris
    ctx.fillStyle = '#1f1822';
    ctx.beginPath();
    ctx.ellipse(0, 0, 21, 25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft colored lower iris highlight
    ctx.fillStyle = eyeColorHex;
    ctx.beginPath();
    ctx.ellipse(0, 8, 14, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-6, -8, 6.2, 0, Math.PI * 2);
    ctx.arc(6, 7, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Cute soft brow
    ctx.strokeStyle = '#5e4437';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-16, -32);
    ctx.quadraticCurveTo(0, -38, 16, -32);
    ctx.stroke();

    ctx.restore();
  }

  // Sweet happy smile
  ctx.save();
  ctx.translate(256, 322);
  ctx.scale(0.5, 1.0);
  ctx.strokeStyle = '#5a352a';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-18, -3);
  ctx.quadraticCurveTo(0, 12, 18, -3);
  ctx.stroke();
  ctx.restore();

  return finalizeSRGBTexture(canvas);
}

function createSkyLanternPaperTexture(hexColor) {
  const { canvas, ctx } = makeCanvas(512, 256);
  const tint = new THREE.Color(hexColor);
  // Blend user's chosen tint softly with warm candlelit parchment so even cool blues (#64c8ff)
  // glow like warm moonlit rice paper instead of harsh neon cyan!
  const parchment = new THREE.Color(0xffe1a6);
  const topTint = tint.clone().lerp(new THREE.Color(0xd8b98a), 0.32).multiplyScalar(0.76);
  const midTint = tint.clone().lerp(parchment, 0.44);
  const lowTint = tint.clone().lerp(new THREE.Color(0xffd07a), 0.68);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.00, `#${topTint.getHexString()}`);
  grad.addColorStop(0.42, `#${midTint.getHexString()}`);
  grad.addColorStop(0.82, `#${lowTint.getHexString()}`);
  grad.addColorStop(1.00, '#ffe8b0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle horizontal rice-paper pleat bands for handcrafted lantern tactility
  for (let y = 18; y < 248; y += 26) {
    ctx.strokeStyle = 'rgba(72, 46, 26, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Shaded vertical bamboo paper ribs (soft dark shadow + delicate inner highlight)
  for (let i = 0; i < 8; i++) {
    const x = (i / 8) * 512 + 32;
    const ribGrad = ctx.createLinearGradient(x - 10, 0, x + 10, 0);
    ribGrad.addColorStop(0.0, 'rgba(42, 26, 16, 0.0)');
    ribGrad.addColorStop(0.5, 'rgba(42, 26, 16, 0.34)');
    ribGrad.addColorStop(1.0, 'rgba(42, 26, 16, 0.0)');
    ctx.fillStyle = ribGrad;
    ctx.fillRect(x - 10, 0, 20, 256);

    ctx.strokeStyle = 'rgba(54, 34, 18, 0.42)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  // Delicate warm gold starry rice-paper flecks
  ctx.fillStyle = 'rgba(255, 246, 215, 0.35)';
  for (let i = 0; i < 24; i++) {
    const sx = (i * 73 + 19) % 512;
    const sy = 36 + ((i * 47) % 175);
    ctx.beginPath();
    ctx.arc(sx, sy, 1.8 + (i % 2), 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeSRGBTexture(canvas, { wrap: THREE.RepeatWrapping });
}

function createWoodGrainTexture(baseHex = '#6d482d', darkHex = '#4a2e1a') {
  const { canvas, ctx } = makeCanvas(256, 128);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = darkHex;
  for (let y = 0; y < 128; y += 6) {
    ctx.lineWidth = 1.5 + (y % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(80, y + 3, 170, y - 3, 256, y);
    ctx.stroke();
  }
  return finalizeSRGBTexture(canvas, { wrap: THREE.RepeatWrapping });
}

function createGiftWrapTexture(hexColor) {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle festive diagonal sheen stripes
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 10;
  for (let i = -256; i < 512; i += 36) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
  }
  // Tiny delicate gold star sparkles
  ctx.fillStyle = 'rgba(255, 242, 185, 0.35)';
  for (let y = 18; y < 256; y += 48) {
    for (let x = 18; x < 256; x += 48) {
      ctx.beginPath();
      ctx.arc(x + ((y / 48) % 2) * 20, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return finalizeSRGBTexture(canvas, { wrap: THREE.RepeatWrapping });
}

// ---------------------------------------------------------------------------
// 3. Export: buildCompanion3D(markerType, hexColor)
// ---------------------------------------------------------------------------

export function buildCompanion3D(markerType = 'companion', hexColor = '#f5c451') {
  const safeHex = typeof hexColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(hexColor) ? hexColor : '#f5c451';
  const accentColor = new THREE.Color(safeHex);
  const group = new THREE.Group();
  group.name = `Companion_${markerType}`;

  switch (markerType) {
    case 'doll':
      buildPlushieDoll(group, safeHex, accentColor);
      break;
    case 'lantern':
      buildSkyLantern(group, safeHex, accentColor);
      break;
    case 'gift':
      buildGiftBox(group, safeHex, accentColor);
      break;
    case 'jar':
      buildStarryJar(group, safeHex, accentColor);
      break;
    case 'companion':
    default:
      buildSittingBuddy(group, safeHex, accentColor);
      break;
  }

  return group;
}

/**
 * Companion 1: 'companion' — Seated chibi buddy in knit colored hoodie + striped scarf + layered hair + cute face.
 */
function buildSittingBuddy(group, safeHex, accentColor) {
  const knitTex = createKnitTexture(safeHex);
  const hoodieMat = new THREE.MeshStandardMaterial({
    map: knitTex,
    roughness: 0.80,
    metalness: 0.04,
  });

  const scarfColor = accentColor.clone().lerp(new THREE.Color(0xfff5e0), 0.58);
  const scarfMat = new THREE.MeshStandardMaterial({
    map: createKnitTexture(`#${scarfColor.getHexString()}`, safeHex),
    roughness: 0.82,
    metalness: 0.02,
  });

  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2d3a4f, roughness: 0.82 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x4b3429, roughness: 0.72 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfae0cb, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x573e33,
    emissive: 0x1a110c,
    emissiveIntensity: 0.18, // Warm chestnut hair readability from behind under moonlight!
    roughness: 0.74,
  });

  // Seated woven wool/knit cloak hoodie torso + cozy ribbed bottom trim
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.218, 0.34, 24), hoodieMat);
  body.position.set(0, 0.24, 0);
  group.add(body);

  const cloakTrim = new THREE.Mesh(new THREE.TorusGeometry(0.214, 0.016, 8, 24), scarfMat);
  cloakTrim.rotation.x = Math.PI / 2;
  cloakTrim.position.set(0, 0.075, 0);
  group.add(cloakTrim);

  const hipBase = new THREE.Mesh(new THREE.SphereGeometry(0.185, 20, 14), pantsMat);
  hipBase.scale.set(1.06, 0.58, 1.0);
  hipBase.position.set(0, 0.095, 0);
  group.add(hipBase);

  // Cozy folded hoodie hood resting behind neck (+z)
  const backHood = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12), hoodieMat);
  backHood.scale.set(1.15, 0.62, 0.88);
  backHood.position.set(0, 0.385, 0.095);
  group.add(backHood);

  // Knit scarf collar + two cozy hanging scarf tails
  const scarfCollar = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.046, 12, 24), scarfMat);
  scarfCollar.rotation.x = Math.PI / 2;
  scarfCollar.position.set(0, 0.42, -0.005);
  group.add(scarfCollar);

  const scarfTail1 = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.175, 0.024), scarfMat);
  scarfTail1.position.set(0.065, 0.325, -0.172);
  scarfTail1.rotation.set(-0.22, 0.08, -0.18);
  const scarfTail2 = new THREE.Mesh(new THREE.BoxGeometry(0.060, 0.145, 0.022), scarfMat);
  scarfTail2.position.set(-0.042, 0.335, -0.168);
  scarfTail2.rotation.set(-0.18, -0.08, 0.14);
  group.add(scarfTail1, scarfTail2);

  // Seated legs & cozy boots extending forward (-z)
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.18, 8, 12), pantsMat);
    leg.position.set(s * 0.115, 0.095, -0.175);
    leg.rotation.set(Math.PI / 2 - 0.14, -s * 0.22, 0);
    group.add(leg);

    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), shoeMat);
    shoe.scale.set(0.95, 0.72, 1.32);
    shoe.position.set(s * 0.155, 0.046, -0.295);
    shoe.rotation.y = -s * 0.22;
    group.add(shoe);

    // Cozy hoodie sleeves & warm hands resting on lap
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.155, 8, 12), hoodieMat);
    arm.position.set(s * 0.192, 0.255, -0.095);
    arm.rotation.set(0.75, 0, -s * 0.32);
    group.add(arm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.040, 12, 10), skinMat);
    hand.position.set(s * 0.148, 0.182, -0.185);
    group.add(hand);
  }

  // Chibi Head (u=0.5 squarely at -z FRONT!)
  const head = new THREE.Group();
  head.position.set(0, 0.655, 0);
  const headGeo = new THREE.SphereGeometry(0.255, 28, 22);
  headGeo.rotateY(Math.PI / 2);
  const headMesh = new THREE.Mesh(
    headGeo,
    new THREE.MeshStandardMaterial({
      map: createCompanionFaceTexture(`#${accentColor.clone().multiplyScalar(0.55).getHexString()}`),
      roughness: 0.70,
    })
  );
  headMesh.scale.set(1.04, 0.96, 1.0);
  head.add(headMesh);

  // Seamless layered chibi hair (non-overlapping top cap + back shell + soft bangs + top cowlick)
  const hairTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.268, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.44),
    hairMat
  );
  hairTop.scale.set(1.05, 0.98, 1.02);
  hairTop.userData.noShadow = true;
  head.add(hairTop);

  const hairBack = new THREE.Mesh(
    new THREE.SphereGeometry(0.264, 22, 16, 0, Math.PI, Math.PI * 0.44, Math.PI * 0.42),
    hairMat
  );
  hairBack.scale.set(1.05, 0.98, 1.02);
  hairBack.userData.noShadow = true;
  head.add(hairBack);

  // Layered front bangs & side cheek locks (wide rooted, NEVER covering eyes!)
  const bangs = [
    { pos: [0.0, 0.125, -0.238],   rot: [Math.PI + 0.16, 0, 0.05],     len: 0.115, w: 0.088, t: 0.036 },
    { pos: [-0.085, 0.115, -0.222], rot: [Math.PI + 0.14, 0.34, 0.14], len: 0.112, w: 0.082, t: 0.034 },
    { pos: [0.085, 0.115, -0.222],  rot: [Math.PI + 0.14, -0.34, -0.14], len: 0.112, w: 0.082, t: 0.034 },
    { pos: [-0.195, 0.070, -0.135], rot: [Math.PI + 0.06, 0.92, 0.12], len: 0.165, w: 0.082, t: 0.038 },
    { pos: [0.195, 0.070, -0.135],  rot: [Math.PI + 0.06, -0.92, -0.12], len: 0.165, w: 0.082, t: 0.038 },
  ];
  for (const b of bangs) {
    const lock = new THREE.Mesh(createHairLockGeo(b.len, b.w, b.t, 0.022, 0, 6), hairMat);
    lock.position.set(...b.pos);
    lock.rotation.set(...b.rot);
    lock.userData.noShadow = true;
    head.add(lock);
  }
  // Cute tousled top & nape hair tufts so buddy's head looks layered from behind too!
  const topTuft = new THREE.Mesh(createHairLockGeo(0.14, 0.075, 0.040, 0.025, 0.055, 6), hairMat);
  topTuft.position.set(0.02, 0.245, -0.02);
  topTuft.rotation.set(-0.1, 0, -0.22);
  topTuft.userData.noShadow = true;
  head.add(topTuft);

  for (const [nx, nz, ry] of [[-0.08, 0.21, 2.7], [0.08, 0.21, -2.7], [0.0, 0.225, Math.PI]]) {
    const nape = new THREE.Mesh(createHairLockGeo(0.125, 0.095, 0.042, -0.018, 0, 6), hairMat);
    nape.position.set(nx, -0.095, nz);
    nape.rotation.set(Math.PI - 0.22, ry, 0);
    nape.userData.noShadow = true;
    head.add(nape);
  }

  // Cute beanie / knit pom-pom accent matching hoodie on top-back
  const pomPom = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), scarfMat);
  pomPom.position.set(-0.06, 0.262, 0.055);
  head.add(pomPom);

  group.add(head);

  group.add(createContactShadow(0.32, 0.85));
  const hoverRing = createHoverRing(accentColor, 0.36);
  group.add(hoverRing);
  group.userData.hoverRing = hoverRing;

  enableShadows(group, true, true);
}

/**
 * Companion 2: 'doll' — Cozy knitted/felt plushie bunny-teddy with ribbon bow, floppy ears & stitched paws.
 */
function buildPlushieDoll(group, safeHex, accentColor) {
  const plushBase = accentColor.clone().lerp(new THREE.Color(0xfff1e0), 0.38);
  const plushMat = new THREE.MeshStandardMaterial({
    map: createKnitTexture(`#${plushBase.getHexString()}`, null, { feltNoise: true }),
    roughness: 0.92,
    metalness: 0.02,
  });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff3e2, roughness: 0.88 });
  const padPinkMat = new THREE.MeshStandardMaterial({ color: 0xf0a6b2, roughness: 0.85 });
  const buttonMat = new THREE.MeshStandardMaterial({ color: 0x1d171c, roughness: 0.22, metalness: 0.15 });
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0xf4c95d,
    emissive: 0x241a06,
    emissiveIntensity: 0.12,
    roughness: 0.36,
    metalness: 0.32,
  });

  // Plump pear-shaped seated plush torso
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.205, 22, 18), plushMat);
  body.scale.set(1.0, 1.12, 0.96);
  body.position.set(0, 0.20, 0);
  group.add(body);

  // Cream stitched tummy patch
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.138, 16, 14), creamMat);
  belly.scale.set(0.95, 1.05, 0.52);
  belly.position.set(0, 0.185, -0.145);
  group.add(belly);

  // Fluffy cotton bunny tail at back (+z)
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), creamMat);
  tail.position.set(0, 0.11, 0.195);
  group.add(tail);

  // Seated stubby legs with cute paw pads facing forward (-z)
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.066, 0.11, 8, 12), plushMat);
    leg.position.set(s * 0.125, 0.082, -0.155);
    leg.rotation.set(Math.PI / 2 - 0.12, -s * 0.32, 0);
    group.add(leg);

    const pawPad = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), padPinkMat);
    pawPad.scale.set(0.95, 1.1, 0.36);
    pawPad.position.set(s * 0.158, 0.072, -0.242);
    pawPad.rotation.y = -s * 0.32;
    group.add(pawPad);

    // Chubby little outstretched plush arms
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.095, 8, 12), plushMat);
    arm.position.set(s * 0.185, 0.248, -0.065);
    arm.rotation.set(0.45, 0, -s * 0.62);
    group.add(arm);
  }

  // Cozy ribbon collar + sculpted twin bow loops under chin
  const ribbonNeck = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.020, 8, 22), ribbonMat);
  ribbonNeck.rotation.x = Math.PI / 2;
  ribbonNeck.position.set(0, 0.375, -0.008);
  group.add(ribbonNeck);

  const bowGroup = new THREE.Group();
  bowGroup.position.set(0, 0.368, -0.142);
  const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 10), ribbonMat);
  bowGroup.add(bowKnot);
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), ribbonMat);
    loop.scale.set(1.25, 0.72, 0.55);
    loop.position.set(s * 0.048, 0.005, -0.008);
    loop.rotation.z = -s * 0.22;
    const ribTail = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.078, 0.010), ribbonMat);
    ribTail.position.set(s * 0.028, -0.045, -0.008);
    ribTail.rotation.z = s * 0.32;
    bowGroup.add(loop, ribTail);
  }
  group.add(bowGroup);

  // Rounded plushie head
  const head = new THREE.Group();
  head.position.set(0, 0.535, -0.005);
  const headBall = new THREE.Mesh(new THREE.SphereGeometry(0.185, 24, 18), plushMat);
  headBall.scale.set(1.08, 0.96, 1.0);
  head.add(headBall);

  // Cream muzzle snout
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), creamMat);
  muzzle.scale.set(1.22, 0.85, 0.78);
  muzzle.position.set(0, -0.036, -0.155);
  head.add(muzzle);

  // Cute pink stitched button nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), padPinkMat);
  nose.scale.set(1.2, 0.85, 0.8);
  nose.position.set(0, -0.018, -0.205);
  head.add(nose);

  // Glossy black button eyes + tiny white highlight dots + rosy cheek spots
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), buttonMat);
    eye.position.set(s * 0.074, 0.018, -0.168);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 8), whiteMat);
    glint.position.set(s * 0.074 - 0.006, 0.026, -0.190);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), padPinkMat);
    cheek.scale.set(1.15, 0.72, 0.35);
    cheek.position.set(s * 0.115, -0.028, -0.145);
    head.add(eye, glint, cheek);
  }

  // Adorable floppy plush bunny ears with cream inner linings
  for (const s of [-1, 1]) {
    const earGroup = new THREE.Group();
    earGroup.position.set(s * 0.095, 0.148, 0.012);
    earGroup.rotation.set(0.18, s * 0.15, -s * 0.34);

    const earOut = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.155, 8, 12), plushMat);
    earOut.scale.set(1.0, 1.0, 0.56);
    earOut.position.y = 0.095;
    const earIn = new THREE.Mesh(new THREE.CapsuleGeometry(0.030, 0.120, 8, 10), padPinkMat);
    earIn.scale.set(1.0, 1.0, 0.40);
    earIn.position.set(0, 0.092, -0.018);
    earGroup.add(earOut, earIn);
    head.add(earGroup);
  }

  group.add(head);

  group.add(createContactShadow(0.30, 0.86));
  const hoverRing = createHoverRing(accentColor, 0.33);
  group.add(hoverRing);
  group.userData.hoverRing = hoverRing;

  enableShadows(group, true, true);
}

/**
 * Companion 3: 'lantern' — Sculpted glowing paper sky lantern with wood-grain rims,
 * warm candlelit paper-rib glow, PointLight, baked ground light pool, and floatBob=true!
 */
function buildSkyLantern(group, safeHex, accentColor) {
  const lanternBody = new THREE.Group();
  lanternBody.position.set(0, 0.58, 0); // Hovers gracefully above the grass!
  group.add(lanternBody);

  // Curved LatheGeometry paper sky lantern silhouette
  const profile = [
    new THREE.Vector2(0.135, -0.24),
    new THREE.Vector2(0.165, -0.16),
    new THREE.Vector2(0.228, -0.02),
    new THREE.Vector2(0.252, 0.14),
    new THREE.Vector2(0.230, 0.27),
    new THREE.Vector2(0.175, 0.34),
    new THREE.Vector2(0.085, 0.37),
    new THREE.Vector2(0.001, 0.378),
  ];
  const paperGeo = new THREE.LatheGeometry(profile, 28);
  const paperTex = createSkyLanternPaperTexture(safeHex);
  // Warm candlelit-moonlight emissive blending chosen color with amber parchment (never harsh neon!)
  const lanternGlowColor = accentColor.clone().lerp(new THREE.Color(0xffc76e), 0.48);
  const warmLightColor = accentColor.clone().lerp(new THREE.Color(0xffca72), 0.62);

  const paperMat = new THREE.MeshStandardMaterial({
    map: paperTex,
    color: 0xfff8ee,
    emissive: lanternGlowColor,
    emissiveMap: paperTex,
    emissiveIntensity: 0.68, // Cozy translucent warm-tinted rice-paper glow without neon blowout!
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const paperMesh = new THREE.Mesh(paperGeo, paperMat);
  lanternBody.add(paperMesh);

  // Wood-grain top cap & bottom circular rim frames
  const woodMat = new THREE.MeshStandardMaterial({
    map: createWoodGrainTexture('#6e482c', '#452a16'),
    roughness: 0.78,
    metalness: 0.05,
  });

  const botRim = new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.016, 10, 28), woodMat);
  botRim.rotation.x = Math.PI / 2;
  botRim.position.y = -0.24;
  lanternBody.add(botRim);

  const topRim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.013, 8, 24), woodMat);
  topRim.rotation.x = Math.PI / 2;
  topRim.position.y = 0.348;
  lanternBody.add(topRim);

  // Crossed bamboo burner frame wires inside bottom mouth
  for (const ang of [0, Math.PI / 2]) {
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.27, 6), woodMat);
    wire.rotation.z = Math.PI / 2;
    wire.rotation.y = ang;
    wire.position.y = -0.238;
    lanternBody.add(wire);
  }

  // Warm golden burner flame core inside bottom opening (blooms gently inside the paper!)
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xfff6d4,
    emissive: 0xffc65c,
    emissiveIntensity: 2.35,
    roughness: 0.2,
  });
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), flameMat);
  flame.scale.set(0.85, 1.35, 0.85);
  flame.position.y = -0.180;
  lanternBody.add(flame);

  // Warm candlelit local PointLight illuminating nearby grass & keepsakes
  const light = new THREE.PointLight(warmLightColor, 1.15, 4.2, 2.0);
  light.position.set(0, -0.05, 0);
  lanternBody.add(light);

  // Baked soft radial warm ground light pool resting on the meadow grass
  const lightPool = createGroundLightPool(warmLightColor, 0.90, 0.48);
  group.add(lightPool);

  const hoverRing = createHoverRing(warmLightColor, 0.34);
  group.add(hoverRing);

  group.userData.hoverRing = hoverRing;
  group.userData.floatBob = true;
  group.userData.lanternBody = lanternBody;

  enableShadows(lanternBody, true, false);
}

/**
 * Companion 4: 'gift' — Festive rounded beveled gift box with satin gold ribbon, multi-loop bow & gift tag.
 */
function buildGiftBox(group, safeHex, accentColor) {
  const wrapMat = new THREE.MeshStandardMaterial({
    map: createGiftWrapTexture(safeHex),
    roughness: 0.48,
    metalness: 0.10,
  });

  const satinGoldMat = new THREE.MeshStandardMaterial({
    color: 0xf4cb62,
    emissive: 0x261c06,
    emissiveIntensity: 0.12,
    roughness: 0.32,
    metalness: 0.36,
  });

  // Helper: rounded square shape for smooth beveled gift box & lid
  const makeRoundedRect = (w, h, r) => {
    const s = new THREE.Shape();
    const hw = w * 0.5;
    const hh = h * 0.5;
    s.moveTo(-hw + r, -hh);
    s.lineTo(hw - r, -hh);
    s.quadraticCurveTo(hw, -hh, hw, -hh + r);
    s.lineTo(hw, hh - r);
    s.quadraticCurveTo(hw, hh, hw - r, hh);
    s.lineTo(-hw + r, hh);
    s.quadraticCurveTo(-hw, hh, -hw, hh - r);
    s.lineTo(-hw, -hh + r);
    s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    return s;
  };

  // Main rounded gift box body
  const boxGeo = new THREE.ExtrudeGeometry(makeRoundedRect(0.38, 0.38, 0.048), {
    depth: 0.30,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 3,
  });
  boxGeo.rotateX(-Math.PI / 2);
  const boxMesh = new THREE.Mesh(boxGeo, wrapMat);
  boxMesh.position.y = 0.018;
  group.add(boxMesh);

  // Slightly wider overhanging rounded gift lid
  const lidGeo = new THREE.ExtrudeGeometry(makeRoundedRect(0.415, 0.415, 0.052), {
    depth: 0.088,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 3,
  });
  lidGeo.rotateX(-Math.PI / 2);
  const lidMesh = new THREE.Mesh(lidGeo, wrapMat);
  lidMesh.position.y = 0.335;
  group.add(lidMesh);

  // Crossed satin gold ribbon bands hugging box & lid
  const ribW = 0.072;
  const ribXBody = new THREE.Mesh(new THREE.BoxGeometry(0.422, 0.335, ribW), satinGoldMat);
  ribXBody.position.y = 0.175;
  const ribZBody = new THREE.Mesh(new THREE.BoxGeometry(ribW, 0.335, 0.422), satinGoldMat);
  ribZBody.position.y = 0.175;

  const ribXLid = new THREE.Mesh(new THREE.BoxGeometry(0.456, 0.126, ribW + 0.004), satinGoldMat);
  ribXLid.position.y = 0.382;
  const ribZLid = new THREE.Mesh(new THREE.BoxGeometry(ribW + 0.004, 0.126, 0.456), satinGoldMat);
  ribZLid.position.y = 0.382;
  group.add(ribXBody, ribZBody, ribXLid, ribZLid);

  // Lush sculpted multi-loop satin gold bow on top of lid
  const bowGroup = new THREE.Group();
  bowGroup.position.set(0, 0.455, 0);

  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), satinGoldMat);
  knot.scale.set(1.1, 0.85, 1.1);
  bowGroup.add(knot);

  // 4 plump curved bow loops radiating diagonally
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const loopHolder = new THREE.Group();
    loopHolder.rotation.y = ang;
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.022, 10, 20), satinGoldMat);
    loop.scale.set(1.35, 0.76, 0.72);
    loop.position.set(0.078, 0.036, 0);
    loop.rotation.z = 0.34;
    loopHolder.add(loop);
    bowGroup.add(loopHolder);
  }

  // Two draped flowing ribbon tails curving gracefully over front-right corner of lid
  for (const s of [-1, 1]) {
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.01, 0),
      new THREE.Vector3(s * 0.095, 0.012, -0.105),
      new THREE.Vector3(s * 0.145, -0.028, -0.185),
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 10, 0.014, 8, false), satinGoldMat);
    tail.scale.set(1.0, 0.42, 1.0);
    bowGroup.add(tail);
  }
  group.add(bowGroup);

  // Tiny cream paper gift tag tucked neatly beside bow
  const tagMat = new THREE.MeshStandardMaterial({ color: 0xf7eed8, roughness: 0.75 });
  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.008, 0.054), tagMat);
  tag.position.set(-0.125, 0.450, -0.125);
  tag.rotation.set(0.04, 0.48, 0);
  group.add(tag);

  group.add(createContactShadow(0.35, 0.86));
  const hoverRing = createHoverRing(accentColor, 0.36);
  group.add(hoverRing);
  group.userData.hoverRing = hoverRing;

  enableShadows(group, true, true);
}

/**
 * Companion 5: 'jar' — Glass apothecary jar with wood cork, rotating emissive golden star core,
 * glowing firefly motes, PointLight, and baked ground light pool!
 */
function buildStarryJar(group, safeHex, accentColor) {
  // Preserve rich chosen jar color (violet/mint/pink/sky/gold) with subtle warm starlight gleam (no pure-white blowout!)
  const starTint = accentColor.clone().lerp(new THREE.Color(0xffe48a), 0.22);
  const glassTint = accentColor.clone().lerp(new THREE.Color(0xe2f0ff), 0.58);

  // Sculpted LatheGeometry glass apothecary jar profile
  const jarProfile = [
    new THREE.Vector2(0.001, 0.010),
    new THREE.Vector2(0.155, 0.010),
    new THREE.Vector2(0.195, 0.045),
    new THREE.Vector2(0.205, 0.255),
    new THREE.Vector2(0.185, 0.345),
    new THREE.Vector2(0.128, 0.398),
    new THREE.Vector2(0.126, 0.455),
    new THREE.Vector2(0.148, 0.478), // Flared glass apothecary lip
    new THREE.Vector2(0.132, 0.492),
  ];
  const glassGeo = new THREE.LatheGeometry(jarProfile, 28);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: glassTint,
    emissive: accentColor,
    emissiveIntensity: 0.18, // Subtle tinted glass refraction glow matching chosen swatch!
    roughness: 0.12,
    metalness: 0.08,
    transmission: 0.0, // Keep transparent blend crisp & reliable over Reflector/fog
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  glassMesh.userData.noShadow = true;
  group.add(glassMesh);

  // Specular moonlight glass rim highlights tinted subtly with chosen swatch color
  const glassRimMat = new THREE.MeshStandardMaterial({
    color: glassTint,
    emissive: accentColor,
    emissiveIntensity: 0.36,
    roughness: 0.18,
    metalness: 0.28,
    transparent: true,
    opacity: 0.68,
  });
  const baseRim = new THREE.Mesh(new THREE.TorusGeometry(0.186, 0.010, 8, 28), glassRimMat);
  baseRim.rotation.x = Math.PI / 2;
  baseRim.position.y = 0.025;
  const lipRim = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.011, 8, 28), glassRimMat);
  lipRim.rotation.x = Math.PI / 2;
  lipRim.position.y = 0.480;
  group.add(baseRim, lipRim);

  // Tapered natural wood cork stopper
  const corkMat = new THREE.MeshStandardMaterial({
    map: createWoodGrainTexture('#a47a52', '#735032'),
    roughness: 0.88,
    metalness: 0.02,
  });
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.098, 0.115, 20), corkMat);
  cork.position.y = 0.505;
  group.add(cork);

  // Cozy rustic twine cord wrapped around the jar neck
  const twineMat = new THREE.MeshStandardMaterial({ color: 0xc9a574, roughness: 0.88 });
  const twine = new THREE.Mesh(new THREE.TorusGeometry(0.134, 0.012, 8, 24), twineMat);
  twine.rotation.x = Math.PI / 2;
  twine.position.y = 0.428;
  group.add(twine);

  // Rotating Emissive 5-Pointed Star Core floating inside the jar!
  const starShape = new THREE.Shape();
  const outerR = 0.108;
  const innerR = 0.048;
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 5 + Math.PI / 2;
    const sx = Math.cos(a) * r;
    const sy = Math.sin(a) * r;
    if (i === 0) starShape.moveTo(sx, sy);
    else starShape.lineTo(sx, sy);
  }
  starShape.closePath();

  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.010,
    bevelSegments: 2,
  });
  starGeo.translate(0, 0, -0.011);

  const starMat = new THREE.MeshStandardMaterial({
    color: starTint,
    emissive: starTint,
    emissiveIntensity: 1.45, // Vibrant color-faithful starlight glow without clipping to solid white!
    roughness: 0.24,
    metalness: 0.18,
  });

  const starCore = new THREE.Group();
  starCore.position.set(0, 0.225, 0);
  const starMesh = new THREE.Mesh(starGeo, starMat);
  starCore.add(starMesh);

  // Tiny orbiting starlight motes suspended around the star inside the jar
  const moteMat = new THREE.MeshStandardMaterial({
    color: starTint,
    emissive: accentColor,
    emissiveIntensity: 1.85,
    roughness: 0.2,
  });
  const moteOffsets = [
    [0.105, 0.075, 0.045],
    [-0.102, 0.062, -0.052],
    [0.088, -0.082, -0.068],
    [-0.092, -0.068, 0.074],
    [0.015, 0.118, -0.088],
    [-0.045, -0.105, -0.015],
  ];
  for (const [mx, my, mz] of moteOffsets) {
    const mote = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), moteMat);
    mote.position.set(mx, my, mz);
    mote.userData.noShadow = true;
    starCore.add(mote);
  }
  group.add(starCore);

  // Warm golden PointLight & baked ground light pool + soft contact shadow
  const jarLight = new THREE.PointLight(starTint, 1.12, 3.8, 2.0);
  jarLight.position.set(0, 0.24, 0);
  group.add(jarLight);

  group.add(createContactShadow(0.26, 0.72));
  const lightPool = createGroundLightPool(starTint, 0.82, 0.52);
  group.add(lightPool);

  const hoverRing = createHoverRing(starTint, 0.31);
  group.add(hoverRing);

  group.userData.hoverRing = hoverRing;
  group.userData.starCore = starCore;
  group.userData.spinStar = starCore; // Convenient alias for scene.js animation

  enableShadows(cork, true, true);
}
