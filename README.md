# DETONATION TERMINAL

A **fictional, cinematic 3D detonation visualization** wrapped in a retro
military-scientific CRT terminal interface. Fullscreen, ominous, technical —
a terminal controlling a mysterious atmospheric detonation simulation.

> ⚠️ **Disclaimer** — This project is a **purely fictional visual/artistic
> simulation**. It does NOT model, describe or approximate real nuclear weapon
> engineering, real yields, real blast radii, real targeting or any realistic
> military operational parameters. All numbers in the UI are fictional and
> all animation curves are hand-tuned for cinematic effect only.

![Mushroom cloud scene](docs/screenshot.png)

![Fireball scene](docs/screenshot-fireball.png)

> **Live demo:** https://jamesbot2.github.io/atomic-horizon/

---

## Features

- **Two independent time systems** — the SIMULATION timeline (0–120s,
  scrub bar) and the ENVIRONMENT TIME OF DAY (00:00–23:59, drag slider +
  presets + HH:MM clock). Changing the clock never touches the cinematic
  timeline.
- **Full 24-hour environment cycle** — continuous deep night → dawn →
  sunrise → morning → noon → golden hour → sunset → dusk → night. Sun
  position/color/intensity, sky scattering, horizon band, stars, city
  windows, terrain lighting and exposure all follow the clock.
- **GLB hero models** — original aircraft, payload and skyline archetypes
  built from clean lathe/extrude profiles (no primitive intersections),
  with PBR standard materials, emissive nav lights and window emissive
  maps. Primitive builders remain as load-failure fallbacks.
- **PBR terrain** — ambientCG CC0 color/normal/roughness maps + asphalt
  pad, sun-lit in the terrain shader with detonation glow/scorch on top.
- **Terminal loading screen** — per-asset progress bars and an
  [ ENTER SIMULATION ] gate before the cinematic starts.
- **Interactive timeline bar** — scrub/drag to any second (forward and
  backward), phase jump chips (1–7), phase markers, playback speed
  (0.25×–2×, persisted), time/phase readout. Scrubbing pauses and resumes
  automatically; the visual state at any T is deterministic.
- **Synchronized procedural soundscape** — fully generated with the Web
  Audio API (zero audio files): layered rumble, gusting wind, tension tone,
  release thump, flash crack, delayed low-frequency boom, shockwave swell.
  One-shot events fire exactly once per crossing; seeks, scrubbing and
  speed changes stay in sync. Autoplay-safe: unlocks on the first user
  gesture. M mute, +/− volume (persisted), AUDIO/MASTER telemetry.
- **Procedural mushroom cloud** — hybrid multi-layer system: ~1100
  noise-driven cloud cells (hot core, inner/mid/outer cap shells, rim
  turbulence, stem glow/smoke, underside glow, base skirt) + deterministic
  ember sparks + rolling macro rim masses. Dark smoke occludes the hot
  interior with camera-aware depth modulation — it reads as a massive
  turbulent volume, not a particle beam.
- **Layered turbulent fireball** — GLSL simplex-noise displaced core with
  white→yellow→orange→smoke age ramp, four secondary fire lobes, three
  additive glow halos, rising embers.
- **Cinematic postprocessing** — UnrealBloom (threshold adapts to
  daylight), ACES tone mapping, film grain, chromatic aberration,
  vignette, scanlines, animated exposure and a screen-space flash
  overlay with whiteout recovery.
- **Terminal HUD** — fictional diagnostics, event feed, countdown, telemetry
  (SCENE / T / FPS / PTS / RES / AUDIO), letterbox bars, CRT flicker.
- **Responsive** — desktop-first (2560×1440 → 1366×768), usable on mobile.

Asset licensing: see [docs/ASSETS.md](docs/ASSETS.md).

## Visual design

- near-black environment, monochrome green/cyan terminal text, amber warnings
- orange-white explosion glow, VHS/film grain, scanlines, vignette
- chromatic aberration strongest at screen edges
- letterbox bars during the detonation act
- no navbar, no cards — the viewport IS the interface

## Technology

| Layer      | Choice                                  |
| ---------- | --------------------------------------- |
| Language   | TypeScript (strict)                     |
| 3D engine  | Three.js (WebGL2)                       |
| Post       | EffectComposer + UnrealBloomPass + custom film pass |
| Build tool | Vite                                    |
| Hosting    | GitHub Pages via GitHub Actions         |

## Controls

| Key       | Action                            |
| --------- | --------------------------------- |
| `1`–`7`   | Jump to scene (approach / drop / descent / flash / fireball / mushroom / final) |
| `SPACE`   | Pause / resume timeline           |
| `R`       | Restart the whole simulation      |
| `F`       | Toggle fullscreen                 |
| `H`       | Toggle HUD                        |
| `M`       | Mute / unmute                     |
| `+` / `-` | Master volume up / down (persisted) |
| Mouse     | Drag the timeline to scrub; orbit the camera in the final scene |

Timeline bar: click/drag anywhere on the track to jump, chips jump to
scenes, speed buttons switch 0.25×/0.5×/1×/2×.

## Timeline (cinematic values only)

| Phase | Time | Event |
| ----- | ---- | ----- |
| APPROACH | 0–8s | high-altitude approach, city on the horizon |
| RELEASE | 8–13s | payload separation, tracking |
| DESCENT | 13–22s | accelerated fall, motion streaks, cloud banks |
| FINAL DESCENT | 22–27s | wide pull-away, countdown |
| FLASH | 27s | dark frame → white flash → overexposure |
| FIREBALL | 27–36s | turbulent expanding fireball |
| SHOCKWAVE | 30–45s | ground ring, dust front, refraction dome |
| COLUMN | 32–60s | rising turbulent stem |
| MUSHROOM | 40–95s | cloud cap formation and evolution |
| FINAL | 95s+ | dark persistent cloud, orbit camera |

## Project structure

```
src/
  main.ts                     # boot wiring, debug handle
  core/
    Renderer.ts               # WebGL renderer + postprocessing chain
    SceneManager.ts           # composition root, render loop
    TimelineController.ts     # deterministic cinematic timeline + speed
    CameraController.ts       # keyframed shots, smoothing, shake
    AudioManager.ts           # procedural WebAudio soundscape
    Curves.ts                 # all fictional animation curves
    Noise.ts                  # deterministic value-noise / fbm
    Textures.ts               # canvas-generated puff/glow textures
  scenes/
    ApproachScene.ts          # detailed fictional aircraft + payload
    DropSequence.ts           # descent clouds, wind particles
    DetonationSequence.ts     # fireball/shockwave/cloud composition
  explosion/
    Fireball.ts               # noise-displaced core + lobes + halos + embers
    Shockwave.ts              # rings + dome + dust front
    MushroomCloud.ts          # hybrid multi-layer cloud cells
    GroundDust.ts             # lingering ground dust field
    Particles.ts              # pooled GPU particle system
  environment/
    Ground.ts / City.ts / Atmosphere.ts
  ui/
    HUD.ts / TimelineUI.ts / Controls.ts
  shaders/
    fireball.vert/.frag  cloud.vert/.frag  city.vert/.frag
    ground.vert/.frag    shock.vert/.frag
  styles/main.css
```

## Performance strategy

- `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))`
- the entire cloud is ~10 GPU point layers (one draw call each) with CPU-side
  per-cell placement — no per-cell objects, no physics
- city is a single `InstancedMesh`; aircraft/payload are merged geometry groups
- all textures generated once on a canvas; no network assets
- deterministic systems mean zero allocation churn in steady state
- all geometries/materials disposed on teardown

## Audio

The complete soundscape is synthesized live with the Web Audio API — see
`src/core/AudioManager.ts`. No audio files, no copyrighted material.

- continuous layers: low rumble, gusting band-pass wind, detuned tension tone
- one-shot events (windowed, fire once per crossing): release thump, flash
  crack at T+27, delayed boom at T+28.1 (cinematic delay), shockwave swell
- synchronized with the timeline: pause fades out, resume fades in, seeks
  reset one-shot guards, playback speed does not distort pitch
- autoplay policy respected: everything stays silent until the first user
  gesture, then `AUDIO: ACTIVE` appears in the telemetry

## Local development

```bash
npm install
npm run dev        # local dev server
npm run build      # typecheck + production build -> dist/
npm run preview    # preview the production build
```

## Deployment (GitHub Pages)

Push to `main` — [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)
builds and deploys `dist/` automatically.

1. `git push origin main`
2. GitHub Actions runs (Settings → Pages → source: *GitHub Actions*)
3. Live at `https://USERNAME.github.io/atomic-horizon/`

Vite `base` is `'./'` (relative), so the build works from any sub-path.

## License

[MIT](LICENSE) © 2026 jamesbot2
