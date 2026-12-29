// Sculpted hillside, Clover Kingdom valley knoll, lake basin & companion placement slots

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes world Y elevation at (x, z).
 * - Foreground meadow (z > -2): gentle slope rising left (-x) -> right (+x) overlooking the valley.
 * - Drops cleanly behind a diagonal ridge crest into a deep valley toward -z.
 * - Raised knoll on left valley around (-13.5, -26.5) for the Clover Kingdom castle.
 * - Carved calm basin on right-center valley around (4.5, -23.0) for the moonlit lake (water at y = -5.55).
 */
export function getTerrainY(x, z) {
  // Diagonal crest extends further toward -z on the right (supporting oak tree & stone wall)
  // and drops earlier on the left (opening panoramic view to the Clover Kingdom castle & fields).
  const crestOffset = -0.30 * Math.max(-5.5, Math.min(7.5, x));
  const zRel = z - crestOffset;

  // Transition from deep valley (0) to foreground hilltop meadow (1)
  const hillFactor = smoothstep(-8.8, -0.3, zRel);

  // Foreground meadow: gently rising left (-x) -> right (+x) with natural organic roll
  const xClamped = Math.max(-16, Math.min(16, x));
  const backSoftDrop = -0.48 * smoothstep(2.2, 13.5, z);
  const farRightRise = 0.55 * smoothstep(7.0, 26.0, x) * hillFactor;
  const farLeftDrop = -1.15 * smoothstep(-6.0, -24.0, x) * hillFactor;

  const hillY =
    0.16 +
    0.145 * xClamped -
    0.0038 * xClamped * xClamped +
    backSoftDrop +
    farRightRise +
    farLeftDrop +
    0.055 * Math.sin(x * 0.42 + 0.35) * Math.cos(z * 0.38 - 0.2) +
    0.025 * Math.cos(x * 0.9 - z * 0.7);

  // Deep valley floor with subtle fertile rolling plains & gentle perimeter foothills
  // Kept low so all 4 receding jagged alpine mountain ranges read crisply above the valley!
  const farNorthRise = 1.05 * smoothstep(-40.0, -64.0, z);
  const sideValleyRise = 1.55 * smoothstep(28.0, 60.0, Math.abs(x));
  const valleyBaseY =
    -5.18 +
    0.15 * Math.sin(x * 0.11 + 0.4) * Math.cos(z * 0.12 - 0.3) +
    0.10 * Math.cos(x * 0.065 - z * 0.085) +
    farNorthRise +
    sideValleyRise;

  // Blend hill & valley smoothly
  let y = valleyBaseY * (1 - hillFactor) + hillY * hillFactor;

  // Raised knoll on the left valley for the Clover Kingdom castle around (-13.5, -26.5)
  const kdx = (x + 13.5) / 6.8;
  const kdz = (z + 26.5) / 5.8;
  const knollR2 = kdx * kdx + kdz * kdz;
  if (knollR2 < 6.0) {
    y += 1.32 * Math.exp(-knollR2);
  }

  // Carved calm organic basin in the right-center valley for the planar-reflection lake around (2.4, -27.6)
  // Water plane sits at y = -5.55; basin floor dips cleanly to ~ -6.70 at center and rises above -5.55 before r=12.0.
  const ldx = (x - 2.4) / 8.2;
  const ldz = (z + 27.6) / 5.2;
  const lakeRawR2 = ldx * ldx + ldz * ldz;
  if (lakeRawR2 < 5.5) {
    const lakeAngle = Math.atan2(ldz, ldx);
    const lakeWarp =
      1.0 +
      0.09 * Math.sin(lakeAngle * 2.0 + 0.55) +
      0.05 * Math.cos(lakeAngle * 3.0 - 0.45);
    const lakeR = Math.sqrt(lakeRawR2) / lakeWarp;
    y -= 1.56 * Math.exp(-lakeR * lakeR * 1.78) * (1 - hillFactor * 0.85);
  }

  return y;
}

// Hand-curated scenic hillside slots framing Chibi Asta (1.55, 0.45),
// avoiding Asta, Demon-Slayer sword (2.42, 0.70), low ground lantern (0.68, 0.14),
// right oak tree (4.9, -1.6), dry-stone wall, and foreground angular mossy rocks.
const CURATED_SLOTS = [
  { x: -0.22, z: 0.56 },
  { x: -1.24, z: 0.28 },
  { x: -2.12, z: 0.88 },
  { x: 3.14, z: -0.16 },
  { x: 0.38, z: 1.48 },
  { x: 3.44, z: 0.52 },
  { x: -0.62, z: -0.64 },
  { x: -1.62, z: -0.64 },
  { x: 1.58, z: 1.84 },
  { x: -2.88, z: 0.14 },
  { x: 3.68, z: 1.40 },
  { x: -0.98, z: 2.16 },
  { x: 2.74, z: 1.94 },
  { x: -2.44, z: 1.94 },
  { x: 0.34, z: 2.38 },
  { x: -3.42, z: 1.12 },
  { x: 1.72, z: -0.92 },
  { x: -0.18, z: 2.98 },
  { x: 3.92, z: 2.42 },
  { x: -3.78, z: 2.04 },
];

// Keep-out obstacles for overflow golden-spiral slots beyond index 19
const OBSTACLES = [
  { x: 1.55, z: 0.45, r: 0.92 }, // Chibi Asta + blanket core
  { x: 2.42, z: 0.70, r: 0.85 }, // Demon-Slayer sword
  { x: 0.68, z: 0.14, r: 0.62 }, // Low ground lantern beside blanket
  { x: 4.90, z: -1.60, r: 1.45 }, // Right oak tree trunk
  { x: 3.85, z: -1.25, r: 1.15 }, // Dry-stone wall
  { x: -1.65, z: 2.35, r: 0.65 }, // Angular mossy boulder
  { x: 0.85, z: 2.75, r: 0.62 }, // Angular mossy boulder
  { x: 3.45, z: 2.15, r: 0.65 }, // Angular mossy boulder
];

function isSlotClear(x, z, placed) {
  for (const obs of OBSTACLES) {
    if (Math.hypot(x - obs.x, z - obs.z) < obs.r) return false;
  }
  for (const p of placed) {
    if (Math.hypot(x - p.x, z - p.z) < 0.72) return false;
  }
  return true;
}

/**
 * Returns { x, y, z } resting flush on the grassy hillside beside Chibi Asta.
 */
export function getCompanionSlot(index) {
  const safeIndex = Math.max(0, Math.floor(index || 0));

  if (safeIndex < CURATED_SLOTS.length) {
    const s = CURATED_SLOTS[safeIndex];
    return { x: s.x, y: getTerrainY(s.x, s.z), z: s.z };
  }

  // Deterministic golden-angle hillside spiral for 20+ companions
  const placed = CURATED_SLOTS.slice();
  const goldenAngle = 2.399963229728653;
  let step = 0;

  while (placed.length <= safeIndex && step < 400) {
    step++;
    const radius = 1.65 + 0.56 * Math.sqrt(step);
    const theta = step * goldenAngle + 0.4;
    const cx = 0.45 + Math.cos(theta) * radius * 1.28;
    const cz = 1.05 + Math.sin(theta) * radius * 0.76;

    // Keep companions on the scenic foreground hillside crest
    if (cz < -1.45 || cz > 4.65 || cx < -6.2 || cx > 6.2) continue;

    if (isSlotClear(cx, cz, placed)) {
      placed.push({ x: cx, z: cz });
    }
  }

  const chosen = placed[safeIndex] || { x: -4.2 - (safeIndex % 5) * 0.65, z: 1.5 };
  return { x: chosen.x, y: getTerrainY(chosen.x, chosen.z), z: chosen.z };
}
