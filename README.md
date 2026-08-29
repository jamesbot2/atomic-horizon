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

> **Live demo:** https://jamesbot2.github.io/detonation-terminal/

---

## Features

- **Full cinematic timeline** — approach → release → free fall → descent →
  flash → fireball → shockwave → column → mushroom cloud → final dark scene.
- **Procedural mushroom cloud** — hybrid multi-layer system: ~580 noise-driven
  cloud cells (cap, stem glow, stem smoke, underside glow, outer smoke, base
  skirt) + ember particles. No solid primitives, no textures from files —
  everything is generated at runtime and evolves continuously.
- **Layered turbulent fireball** — GLSL simplex-noise displaced core with
  white-hot → smoke color ramp, three additive glow halos, rising embers.
- **Cinematic postprocessing** — UnrealBloom, ACES tone mapping, film grain,
  chromatic aberration, vignette, scanlines, animated exposure and a
  screen-space flash overlay.
- **Procedural environment** — instanced dark city skyline (shader side-lit by
  the glow), grid ground with scorch, stars, horizon haze, descent cloud banks.
- **Terminal HUD** — fictional diagnostics, event feed, countdown, telemetry
  (SCENE / T / FPS / PTS / RES), letterbox bars, CRT flicker.
- **Deterministic timeline** — every visual state is a pure function of time:
  pause freezes everything, seeking replays identically.
- **Responsive** — desktop-first (2560×1440 → 1366×768), usable on mobile.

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
| `M`       | Mute (audio stub — see below)     |
| Mouse     | Orbit the camera in the final scene |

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
  main.ts                     # boot wiring
  core/
    Renderer.ts               # WebGL renderer + postprocessing chain
    SceneManager.ts           # composition root, render loop
    TimelineController.ts     # deterministic cinematic timeline
    CameraController.ts       # keyframed shots, smoothing, shake
    Curves.ts                 # all fictional animation curves
    Noise.ts                  # deterministic value-noise / fbm
    Textures.ts               # canvas-generated puff/glow textures
    AudioManager.ts           # audio stub (structured for later)
  scenes/
    ApproachScene.ts          # platform + payload + streaks
    DropSequence.ts           # descent clouds, wind particles
    DetonationSequence.ts     # fireball/shockwave/cloud composition
  explosion/
    Fireball.ts               # noise-displaced core + halos + embers
    Shockwave.ts              # rings + dome + dust front
    MushroomCloud.ts          # hybrid multi-layer cloud cells
    GroundDust.ts             # lingering ground dust field
    Particles.ts              # pooled GPU particle system
  environment/
    Ground.ts / City.ts / Atmosphere.ts
  ui/
    HUD.ts / Controls.ts
  shaders/
    fireball.vert/.frag  cloud.vert/.frag  city.vert/.frag
    ground.vert/.frag    shock.vert/.frag
  styles/main.css
```

## Performance strategy

- `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))`
- the entire cloud is ~6 GPU point layers (one draw call each) with CPU-side
  per-cell placement — no per-cell objects, no physics
- city is a single `InstancedMesh`
- all textures generated once on a canvas; no network assets
- deterministic systems mean zero allocation churn in steady state
- all geometries/materials disposed on teardown

## Audio

Sound is intentionally not included yet. `src/core/AudioManager.ts` is a stub
with the mute toggle (M) already wired, so audio tracks can be added later
without restructuring — they would be driven by the same timeline events.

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
3. Live at `https://USERNAME.github.io/detonation-terminal/`

Vite `base` is `'./'` (relative), so the build works from any sub-path.

## License

[MIT](LICENSE) © 2026 jamesbot2
