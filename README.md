# New Year 2027 — 3D Wishing Hill

An interactive 3D New Year 2027 message space built with **Three.js** and a zero-dependency **Node.js** server.

Chibi Asta sits peacefully on a moonlit hillside overlooking a valley castle under a starry sky. Friends can visit the page, enter their name, choose a 3D keepsake and glow color, and leave a sealed New Year note that appears beside him on the hill. Messages remain sealed until **January 1, 2027 at 12:00 AM (UTC+8)**, when the host can unlock them with the Host Mode PIN and trigger midnight 3D fireworks.

## Features
- **Full 3D Makoto Shinkai-inspired hillside** with layered moonlit clouds, a 7,200-star sky & Milky Way, 4 receding alpine mountain rings, valley castle & reflective nocturnal lake, articulated night oak tree, 7,600 GPU-instanced swaying grass blades, wildflowers, and fireflies.
- **Sculpted 3D Chibi Asta & Demon-Slayer sword** plus **5 selectable 3D keepsakes** (Sitting Buddy, Plushie Doll, Sky Lantern, Gift Box, Starry Jar) in 8 curated glow swatches.
- **Cinematic post-processing & 4-stage 3D fireworks** (`ACESFilmicToneMapping`, selective `UnrealBloomPass`, `FogExp2`, split-tone color grading, and razor-thin shooting stars).
- **Protected camera controls** with disabled panning, clamped pitch/zoom, and a real-time terrain clearance collision floor.
- **Host-only midnight unlock**: Public API responses strip sealed message bodies until the unlock timestamp unless authenticated via Host Mode (`HOST_PIN`, default `2027`) with Preview Midnight enabled.

## Quick Start

Requires **Node.js 18+** (no `npm install` needed):

```bash
npm start
```

Open **http://localhost:3000** in your browser.

### Optional Environment Variables
- `PORT` — HTTP port (default: `3000`)
- `HOST_PIN` — PIN to unlock Host Mode (default: `2027`)
- `UNLOCK_ISO` — ISO-8601 unlock timestamp (default: `2027-01-01T00:00:00+08:00`)
