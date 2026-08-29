# Assets & Licensing

This project is fully **procedural and self-contained** — every visual and
audio element is generated at runtime by code. No external model, texture,
HDRI, sprite or audio file is downloaded or bundled.

## What is generated at runtime

| Asset | How it is generated | Notes |
| ----- | ------------------- | ----- |
| Mushroom cloud, fireball, smoke | GLSL shaders + noise-driven GPU point layers | pure functions of timeline time |
| Cloud puff / glow textures | `canvas` radial-gradient + speckle composites (`src/core/Textures.ts`) | 320px, no file on disk |
| Delivery platform (aircraft) | original multi-part procedural build (`src/scenes/ApproachScene.ts`) | swept extruded wings, nacelles, canopy, tail, antenna — fictional exterior only, NOT a real aircraft |
| Payload | original procedural prop (capsule, seam rings, swept fins) | fictional cinematic prop, NOT a real weapon design |
| City skyline | seeded `InstancedMesh` + stepped hero towers | procedural |
| Ground terrain | noise-displaced plane + shader grid | procedural |
| Sky, stars, haze, ash | points / sprites driven by deterministic noise | procedural |
| Soundscape | Web Audio API — synthesized noise, oscillators, filters | zero audio files, zero copyrighted material |

## Why no external GLTF/HDRI assets

Web research was considered for GLTF aircraft/city models and HDRI skies
(Poly Haven, ambientCG, Kenney, Khronos sample assets). It was deliberately
**not adopted** because:

1. **Licensing verification** — redistribution rights must be confirmed per
   asset; automated verification of CC-BY attribution chains is unreliable,
   and a wrong attribution in a public repository is a legal liability.
2. **Visual QA** — integrating unseen third-party models without visual
   inspection risks mis-scaled, mis-oriented or texture-broken results.
3. **Performance & determinism** — the simulation's seek() guarantee
   (identical visual state at any timeline position) is far easier to hold
   with procedural geometry than with streamed/decoded GLTF data.
4. **Self-containment** — zero runtime network dependencies keeps the
   GitHub Pages deployment trivial and offline-capable.

The procedural upgrade path was taken instead: the aircraft, payload,
skyline and terrain were rebuilt with significantly more geometric detail
while keeping everything deterministic and license-free.

## Licenses

- All code, shaders and generated assets: [MIT](LICENSE)
- Three.js: MIT
- No third-party media is used.
