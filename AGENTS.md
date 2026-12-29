# Project Invariants & Quality Guide — New Year 2027 Hill

This project is a zero-dependency Node.js + Three.js nocturnal 3D wishing hill where friends leave sealed New Year 2027 keepsakes beside Chibi Asta overlooking the Clover Kingdom valley.

## 1. Three.js Rendering & Shader Invariants
- **Post-processing order is strict**: `RenderPass` -> `UnrealBloomPass` -> `OutputPass` -> `ShaderPass(CinematicGradeShader)`.
  - All custom `ShaderMaterial` outputs (`world.js`, sky dome, meadow, water) **must output true linear RGB** (e.g., midnight sky zenith `~0.002`, nocturnal grass `~0.01..0.09`). Never emit sRGB values before `OutputPass` or they will blow out into cyan/white.
  - `CinematicGradeShader` runs **after** `OutputPass` strictly in sRGB `[0..1]` space (cool midnight-indigo shadow split, warm golden-amber highlights, subtle filmic S-curve, soft radial vignette).
- **Renderer settings**:
  - `THREE.ACESFilmicToneMapping` with balanced nocturnal exposure (`~1.0–1.08`).
  - `THREE.PCFSoftShadowMap` with tuned `shadow.bias` and `shadow.normalBias` to prevent shadow acne and floating seams.
  - Selective high-threshold `UnrealBloomPass` so only the crescent moon, bright stars, castle windows, lantern core, and fireworks bloom — never Asta's ash-silver hair or the meadow.
- **Performance (60 FPS target)**:
  - Always cap pixel ratio: `renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))`.
  - Use `THREE.InstancedMesh` for repeated grass blades, wildflowers, daisies, and scattered foliage.
  - Cache procedural textures and shared geometries; avoid allocating new `PointLight` instances dynamically per frame (pool firework lights) and dispose unused geometries/materials on teardown.
- **Character & Geometry Hygiene**:
  - Verify outward triangle winding on custom buffer geometries.
  - Set `userData.noShadow = true` (`castShadow = false`, `receiveShadow = false`) on fine anime hair locks so spikes never cast dark polka-dot self-shadows onto the scalp.
  - Keep hero sightline open (2/3 starry sky + crescent moon & Milky Way, 1/3 hill/valley with Clover Kingdom castle left and Chibi Asta + oak tree right).

## 2. Backend & Security Invariants
- Zero npm dependencies (`server.js` uses only Node built-ins `http`, `fs`, `path`, `crypto`).
- `GET /api/messages` and `POST /api/messages` **must never expose secret `message` text**; return only public fields (`id`, `authorName`, `markerType`, `color`, `createdAt`).
- Validate `markerType` strictly against the 5 keepsakes (`companion`, `doll`, `lantern`, `gift`, `jar`) and `color` against the 8 curated hex swatches.
- Enforce `HOST_PIN` verification (`POST /api/host/verify`, timing-safe compare) and pre-midnight lock (`GET /api/host/messages/:id` returns `401` without valid `x-host-token` and `403` before `UNLOCK_TIMESTAMP` unless `?preview=1` is passed by an authenticated host).
- Read `data/messages.json` fresh from disk so external resets take effect immediately, and serve `public/*` with strict path-traversal protection and `Cache-Control: no-cache`.

## 3. UI Craft & Verification Loop
- Keep the 3D nocturnal hillside the hero: minimal frosted glass HUD hugging the margins, editorial display serif (`Cormorant Garamond`) paired with crisp humanist UI sans (`Plus Jakarta Sans`, `tabular-nums` for the live countdown), luminous warm-gold glassmorphic primary CTA, and delicate gold-framed stationery modals.
- Avoid generic template tells (no all-caps tracked eyebrows, no card spam, no opaque boxy overlays covering the sky). Respect keyboard focus (`:focus-visible`), mobile responsiveness, and `prefers-reduced-motion`.
- **Visual verification**: Always close the loop against the live server (`http://localhost:3000`) with real browser screenshots across hero vista, character front/back close-ups, interactive keepsake/letter flows, and midnight fireworks — verifying zero console, page, or network errors before signing off.
