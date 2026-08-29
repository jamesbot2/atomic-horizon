import * as THREE from 'three'
import { capRadius, columnHeight, fadeToDark, glowLevel, smooth } from '../core/Curves'
import { fbm3, mulberry32 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import { updateCloudUniforms } from './Particles'

interface CellParams {
  u: number
  v: number
  seed: number
  spawn: number
  size: number
  tint: number
  rotSpeed: number
  dist: number
  radial: number
}

type ShapeFn = (p: CellParams, t: number, out: THREE.Vector3) => number
type AlphaFn = (p: CellParams, t: number) => number

interface LayerOptions {
  blending: THREE.Blending
  darken: number
  renderOrder: number
  globalAlpha: number
  /** per-cell alpha multiplier for this layer */
  alphaScale: number
  /** camera-depth alpha modulation: 'smoke' darkens in front, 'glow' fades in front */
  depth: 'smoke' | 'glow' | 'none'
}

const TAU = Math.PI * 2

class CloudLayer {
  readonly points: THREE.Points
  readonly material: THREE.ShaderMaterial
  readonly cells: CellParams[]

  private posAttr: THREE.BufferAttribute
  private sizeAttr: THREE.BufferAttribute
  private alphaAttr: THREE.BufferAttribute
  private rotAttr: THREE.BufferAttribute
  private shape: ShapeFn
  private alpha: AlphaFn
  private opts: LayerOptions

  constructor(
    count: number,
    textures: GeneratedTextures,
    shape: ShapeFn,
    alpha: AlphaFn,
    seedBase: number,
    spawnMin: number,
    spawnSpan: number,
    sizeMin: number,
    sizeSpan: number,
    opts: LayerOptions,
  ) {
    this.shape = shape
    this.alpha = alpha
    this.opts = opts

    const geo = new THREE.BufferGeometry()
    this.posAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(count), 1)
    this.alphaAttr = new THREE.BufferAttribute(new Float32Array(count), 1)
    const tintAttr = new THREE.BufferAttribute(new Float32Array(count), 1)
    const seedAttr = new THREE.BufferAttribute(new Float32Array(count), 1)
    this.rotAttr = new THREE.BufferAttribute(new Float32Array(count), 1)
    this.posAttr.setUsage(THREE.DynamicDrawUsage)
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage)
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('position', this.posAttr)
    geo.setAttribute('aSize', this.sizeAttr)
    geo.setAttribute('aAlpha', this.alphaAttr)
    geo.setAttribute('aTint', tintAttr)
    geo.setAttribute('aSeed', seedAttr)
    geo.setAttribute('aRot', this.rotAttr)
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 22, 0), 400)

    this.material = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        uniform float uPixelRatio;
        uniform float uScale;
        uniform float uViewScale;
        attribute float aSize;
        attribute float aAlpha;
        attribute float aTint;
        attribute float aSeed;
        attribute float aRot;
        varying float vAlpha; varying float vTint; varying float vSeed; varying float vRot;
        void main() {
          vAlpha = aAlpha; vTint = aTint; vSeed = aSeed; vRot = aRot;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale * uViewScale * uPixelRatio * (830.0 / max(0.5, -mv.z));
          gl_PointSize = min(gl_PointSize, 900.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        uniform float uGlobalAlpha;
        uniform float uDarken;
        varying float vAlpha; varying float vTint; varying float vSeed; varying float vRot;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float c = cos(vRot);
          float s = sin(vRot);
          uv = mat2(c, -s, s, c) * uv + 0.5;
          vec4 tex = texture2D(uTex, uv);
          vec3 smoke = vec3(0.05, 0.034, 0.026);
          vec3 warm = vec3(0.8, 0.4, 0.12);
          vec3 hot = vec3(1.0, 0.8, 0.45);
          vec3 col = mix(smoke, warm, clamp(vTint, 0.0, 1.0));
          col = mix(col, hot, clamp(vTint - 0.55, 0.0, 1.0) * 2.2);
          col *= 0.8 + vSeed * 0.5;
          col = mix(col, vec3(0.04, 0.03, 0.024), uDarken * (1.0 - vTint * 0.75));
          float a = pow(tex.a, 1.45) * vAlpha * uGlobalAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(col, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: opts.blending,
      uniforms: {
        uTex: { value: textures.puff },
        uGlobalAlpha: { value: opts.globalAlpha },
        uDarken: { value: opts.darken },
        uPixelRatio: { value: 1 },
        uScale: { value: 1 },
        uViewScale: { value: 1 },
      },
    })

    this.points = new THREE.Points(geo, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = opts.renderOrder

    this.cells = []
    const rnd = mulberry32(seedBase)
    for (let i = 0; i < count; i++) {
      this.cells.push({
        u: rnd(),
        v: rnd(),
        seed: rnd() * 40,
        spawn: spawnMin + rnd() * spawnSpan,
        size: sizeMin + rnd() * sizeSpan,
        tint: 0,
        rotSpeed: (rnd() - 0.5) * 0.09,
        dist: rnd(),
        radial: 0.3 + rnd() * 0.7,
      })
      seedAttr.setX(i, rnd())
      this.rotAttr.setX(i, rnd() * TAU)
    }
  }

  setTints(fn: (c: CellParams) => number): void {
    const tintAttr = this.points.geometry.getAttribute('aTint') as THREE.BufferAttribute
    this.cells.forEach((c, i) => tintAttr.setX(i, fn(c)))
    tintAttr.needsUpdate = true
  }

  setGlobalAlpha(a: number): void {
    this.material.uniforms.uGlobalAlpha.value = this.opts.globalAlpha * a
  }

  update(t: number, viewH: number, cameraPos: THREE.Vector3): void {
    updateCloudUniforms(this.material, viewH)
    const out = new THREE.Vector3()
    for (let i = 0; i < this.cells.length; i++) {
      const c = this.cells[i]
      const size = this.shape(c, t, out)
      this.posAttr.setXYZ(i, out.x, out.y, out.z)
      this.sizeAttr.setX(i, size)
      let a = this.alpha(c, t) * this.opts.alphaScale
      if (this.opts.depth !== 'none') {
        const d = out.distanceTo(cameraPos)
        const depth01 = Math.min(1, Math.max(0, (d - 18) / 90))
        // dark smoke: dense on the near side (occludes the bright interior),
        // thin on the far side (glow shows through the back)
        a *= this.opts.depth === 'smoke' ? Math.max(0.25, 1.35 - 0.85 * depth01) : 0.3 + 0.7 * depth01
      }
      this.alphaAttr.setX(i, a)
    }
    this.posAttr.needsUpdate = true
    this.sizeAttr.needsUpdate = true
    this.alphaAttr.needsUpdate = true
  }

  dispose(): void {
    this.points.geometry.dispose()
    this.material.dispose()
  }
}

/* ------------------------------------------------------------------ */
/*  Shape functions                                                    */
/* ------------------------------------------------------------------ */

function stemRadius(u: number, h: number, t: number): number {
  const base = 3.4 + Math.min(2.8, Math.max(0, t - 32) * 0.05)
  const skirt = base * 1.55 * Math.pow(1 - u, 1.8)
  const waist = -1.4 * Math.sin(Math.PI * Math.min(1, u * 1.08))
  const top = 1.7 * Math.pow(u, 2.4)
  return Math.max(0.14, skirt + waist + top + 0.6) * (0.6 + 0.4 * Math.min(1, h / 34))
}

/** Stem cells — thick skirt, narrow waist, top flare, helical twist. */
const stemShape = (p: CellParams, t: number, out: THREE.Vector3): number => {
  const h = columnHeight(t)
  const u = Math.pow(p.u, 0.74)
  const y = h * u
  const twist = u * 0.5 * Math.min(1, Math.max(0, t - 32) / 10)
  const ang = p.v * TAU + t * p.rotSpeed + twist
  const n = fbm3(Math.cos(ang) * 1.5, u * 3.0, p.seed + t * 0.2)
  const r = stemRadius(u, h, t) * p.radial * (0.4 + 0.85 * n)
  out.set(Math.cos(ang) * r, y, Math.sin(ang) * r)
  return p.size * (0.7 + 0.5 * n)
}

/** Cap cells — flattened dome, uneven lobes, curled rim, rolling. */
const capShape = (p: CellParams, t: number, out: THREE.Vector3): number => {
  const R = capRadius(t)
  if (R < 0.05) {
    out.set(0, -50, 0)
    return 0
  }
  const growth = 1 - Math.exp(-Math.max(0, t - 40) / 6)
  const h = columnHeight(t)
  const cy = h * 0.98 + R * 0.38
  const phi = p.u * 1.28
  const ang = p.v * TAU + t * p.rotSpeed

  // uneven perimeter: 5-7 large lobes + noise
  const lobe = 1 + 0.26 * Math.sin(ang * (5 + p.dist * 2) + p.seed * 2.1) + 0.12 * fbm3(p.seed, t * 0.06, ang * 0.4)
  let r = R * p.radial * lobe
  let y = cy + Math.cos(phi) * R * 0.5 * (1 - 0.3 * p.u)

  // rim curl: outermost cells flare out and dip down
  const rim = smooth((p.u - 0.68) / 0.32)
  r *= 1 + rim * 0.32
  y -= rim * R * 0.3

  const n1 = fbm3(p.seed, t * 0.09, ang * 0.5)
  const n2 = fbm3(p.seed + 9, t * 0.13, ang * 0.35 + 3)
  out.set(
    Math.sin(phi) * Math.cos(ang) * r * (1 + 0.22 * n1),
    y + (n2 - 0.5) * R * 0.3 + Math.sin(t * 0.35 + p.seed) * 0.5,
    Math.sin(phi) * Math.sin(ang) * r * (1 + 0.22 * n2),
  )
  return p.size * (0.45 + 0.95 * growth) * (0.78 + 0.45 * n1)
}

/** Underside glow — hot illuminated bottom of the cap. */
const capGlowShape = (p: CellParams, t: number, out: THREE.Vector3): number => {
  const R = capRadius(t)
  const h = columnHeight(t)
  const cy = h * 0.98 + R * 0.38
  const ang = p.v * TAU + t * p.rotSpeed * 0.7
  const r = R * 0.72 * Math.pow(p.u, 0.55)
  const n = fbm3(p.seed, t * 0.18, ang)
  out.set(
    Math.cos(ang) * r * (1 + 0.1 * n),
    cy - R * 0.3 - R * 0.32 * p.dist + Math.sin(t * 0.5 + p.seed) * 0.3,
    Math.sin(ang) * r * (1 + 0.1 * n),
  )
  return p.size * (0.9 + 0.5 * n)
}

/** Ground skirt — thick dusty base. */
const baseShape = (p: CellParams, t: number, out: THREE.Vector3): number => {
  const ang = p.v * TAU + t * 0.03 * p.rotSpeed
  const r = 2.4 + 8.5 * p.dist * smooth((t - 34) / 12)
  const n = fbm3(p.seed + 7, t * 0.06, ang)
  out.set(Math.cos(ang) * r * (1 + 0.2 * n), 0.3 + p.u * 1.8 + n * 0.6, Math.sin(ang) * r * (1 + 0.2 * n))
  return p.size * (0.8 + 0.4 * n)
}

const fadeIn = (p: CellParams, t: number, dur = 2.6): number => smooth((t - p.spawn) / dur)
const fadeOut = (_p: CellParams, t: number): number => 1 - smooth((t - 98) / 28)

/** Ember cells — rising sparks around the stem/cap, deterministic in t. */
function emberSpawnTime(p: CellParams): number {
  return 28 + (p.seed / 40) * 7 + p.v * 0.4
}

const emberShape = (p: CellParams, t: number, out: THREE.Vector3): number => {
  const spawnT = emberSpawnTime(p)
  const u = t - spawnT
  if (u < 0 || u > 4.6) {
    out.set(0, -60, 0)
    return 0
  }
  const R = capRadius(t)
  const h = columnHeight(t)
  const ang = p.seed * TAU * 3 + t * 0.06
  const rr = (0.4 + p.dist * 0.6) * Math.max(1.5, R * 0.55) * (0.3 + 0.55 * (u / 4.6))
  const yy = h * (0.2 + 0.6 * (u / 4.6)) + 1.6 * Math.sin(u * 1.7 + p.seed * 9)
  out.set(Math.cos(ang) * rr, yy, Math.sin(ang) * rr)
  return p.size * (1.3 - 0.6 * (u / 4.6))
}

const emberAlpha = (p: CellParams, t: number): number => {
  const u = t - emberSpawnTime(p)
  return smooth(u / 0.5) * (1 - smooth((u - 3.4) / 1.2))
}

/* ------------------------------------------------------------------ */
/*  MushroomCloud                                                      */
/* ------------------------------------------------------------------ */

/**
 * Hybrid procedural mushroom cloud. Nine GPU point layers (~1000 cells)
 * build the volume: hot core -> inner -> mid -> outer smoke -> rim
 * turbulence, plus underside glow, base skirt and embers. Cells are
 * large overlapping puffs positioned per frame by noise-driven shape
 * functions (lobed flattened cap with curled rim, wasp-waist helical
 * stem). Camera-aware alpha modulation fakes volumetric occlusion:
 * dark smoke is denser in front, glow is stronger behind.
 */
export class MushroomCloud {
  readonly group = new THREE.Group()

  private hotCore: CloudLayer
  private capInner: CloudLayer
  private capMid: CloudLayer
  private capOuter: CloudLayer
  private capEdge: CloudLayer
  private stemInner: CloudLayer
  private stemOuter: CloudLayer
  private capGlow: CloudLayer
  private baseSkirt: CloudLayer
  private embers: CloudLayer

  private macroSprites: THREE.Sprite[]
  private macroMats: THREE.SpriteMaterial[]
  private glowSprites: THREE.Sprite[]
  private glowMats: THREE.SpriteMaterial[]

  constructor(textures: GeneratedTextures) {
    const L = (opts: Partial<LayerOptions> & { blending: THREE.Blending; renderOrder: number; darken: number; depth: LayerOptions['depth']; alphaScale: number }): LayerOptions => ({
      globalAlpha: 0.65,
      ...opts,
    })

    this.hotCore = new CloudLayer(60, textures, stemShape, (p, t) => fadeIn(p, t, 1.8) * fadeOut(p, t) * 0.85, 4001, 32, 8, 2.4, 2.6, L({ blending: THREE.AdditiveBlending, renderOrder: 1, darken: 0, depth: 'glow', alphaScale: 0.4, globalAlpha: 0.6 }))
    this.hotCore.setTints(() => 1)

    this.capInner = new CloudLayer(120, textures, capShape, (p, t) => fadeIn(p, t, 2.8) * fadeOut(p, t), 4101, 41, 12, 5, 5, L({ blending: THREE.NormalBlending, renderOrder: 4, darken: 0.3, depth: 'smoke', alphaScale: 0.5 }))
    this.capInner.setTints((c) => 0.4 + (1 - c.u) * 0.25)

    this.capMid = new CloudLayer(160, textures, capShape, (p, t) => fadeIn(p, t, 3.2) * fadeOut(p, t), 4202, 42, 14, 6.5, 6.5, L({ blending: THREE.NormalBlending, renderOrder: 5, darken: 0.6, depth: 'smoke', alphaScale: 0.55 }))
    this.capMid.setTints((c) => 0.18 + (1 - c.u) * 0.17)

    this.capOuter = new CloudLayer(180, textures, capShape, (p, t) => fadeIn(p, t, 4) * fadeOut(p, t), 4303, 44, 16, 8.5, 9.5, L({ blending: THREE.NormalBlending, renderOrder: 6, darken: 0.9, depth: 'smoke', alphaScale: 0.9 }))
    this.capOuter.setTints((c) => 0.04 + c.dist * 0.1)

    this.capEdge = new CloudLayer(100, textures, capShape, (p, t) => fadeIn(p, t, 5) * fadeOut(p, t), 4404, 47, 18, 11, 13, L({ blending: THREE.NormalBlending, renderOrder: 7, darken: 1, depth: 'smoke', alphaScale: 1.0 }))
    this.capEdge.setTints(() => 0.0)

    this.stemInner = new CloudLayer(80, textures, stemShape, (p, t) => fadeIn(p, t, 2.2) * fadeOut(p, t) * 0.9, 4505, 32.5, 9, 4, 4, L({ blending: THREE.AdditiveBlending, renderOrder: 2, darken: 0.05, depth: 'glow', alphaScale: 0.35, globalAlpha: 0.55 }))
    this.stemInner.setTints((c) => 0.6 + c.u * 0.35)

    this.stemOuter = new CloudLayer(150, textures, stemShape, (p, t) => fadeIn(p, t, 3) * fadeOut(p, t), 4606, 33, 11, 7, 8, L({ blending: THREE.NormalBlending, renderOrder: 5, darken: 0.85, depth: 'smoke', alphaScale: 0.85 }))
    this.stemOuter.setTints((c) => 0.04 + c.u * 0.12)

    this.capGlow = new CloudLayer(55, textures, capGlowShape, (p, t) => fadeIn(p, t, 2.4) * fadeOut(p, t), 4707, 42, 10, 3.6, 3, L({ blending: THREE.AdditiveBlending, renderOrder: 3, darken: 0, depth: 'glow', alphaScale: 0.55, globalAlpha: 0.5 }))
    this.capGlow.setTints(() => 1)

    this.baseSkirt = new CloudLayer(70, textures, baseShape, (p, t) => fadeIn(p, t, 2.8) * fadeOut(p, t), 4808, 34, 10, 4.5, 3.5, L({ blending: THREE.NormalBlending, renderOrder: 0, darken: 0.8, depth: 'smoke', alphaScale: 0.8 }))
    this.baseSkirt.setTints((c) => 0.06 + c.u * 0.16)

    // deterministic ember layer — a pure function of t (seeking replays it
    // identically, unlike time-integrated particles)
    this.embers = new CloudLayer(140, textures, emberShape, emberAlpha, 4909, 28, 7, 0.6, 1.0, L({ blending: THREE.AdditiveBlending, renderOrder: 8, darken: 0, depth: 'glow', alphaScale: 0.8, globalAlpha: 0.85 }))
    this.embers.setTints(() => 1)

    // macro rolling smoke masses around the cap rim
    this.macroSprites = []
    this.macroMats = []
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.SpriteMaterial({
        map: textures.puff,
        color: 0x0b0806,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
      const s = new THREE.Sprite(mat)
      s.renderOrder = 6
      this.macroSprites.push(s)
      this.macroMats.push(mat)
      this.group.add(s)
    }
    this.glowSprites = []
    this.glowMats = []
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.SpriteMaterial({
        map: textures.glow,
        color: 0xff8a3c,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const s = new THREE.Sprite(mat)
      s.renderOrder = 3
      this.glowSprites.push(s)
      this.glowMats.push(mat)
      this.group.add(s)
    }

    this.group.add(
      this.baseSkirt.points,
      this.stemOuter.points,
      this.capEdge.points,
      this.capOuter.points,
      this.capMid.points,
      this.capInner.points,
      this.hotCore.points,
      this.stemInner.points,
      this.capGlow.points,
      this.embers.points,
    )
  }

  get pointsCount(): number {
    return (
      this.hotCore.cells.length +
      this.capInner.cells.length +
      this.capMid.cells.length +
      this.capOuter.cells.length +
      this.capEdge.cells.length +
      this.stemInner.cells.length +
      this.stemOuter.cells.length +
      this.capGlow.cells.length +
      this.baseSkirt.cells.length +
      this.embers.cells.length
    )
  }

  update(_dt: number, t: number, viewH: number, cameraPos: THREE.Vector3, dayFactor: number): void {
    const dim = 1 - fadeToDark(t) * 0.82
    const glow = glowLevel(t)
    // against a bright day sky the additive glow must recede and the
    // dark smoke must thicken, or the cloud washes out to white
    const glowDim = 1 - dayFactor * 0.8
    const smokeBoost = 1 + dayFactor * 1.1

    for (const layer of [this.hotCore, this.capInner, this.capMid, this.capOuter, this.capEdge, this.baseSkirt]) {
      layer.setGlobalAlpha(dim * smokeBoost)
      layer.update(t, viewH, cameraPos)
    }
    for (const layer of [this.stemInner, this.stemOuter]) {
      layer.setGlobalAlpha(dim * (layer === this.stemInner ? glowDim : smokeBoost))
      layer.update(t, viewH, cameraPos)
    }
    this.capGlow.setGlobalAlpha(dim * glow * 0.9 * glowDim)
    this.capGlow.update(t, viewH, cameraPos)
    this.embers.setGlobalAlpha(dim * glowDim)

    // macro rolling rim masses
    const R = capRadius(t)
    const h = columnHeight(t)
    const cy = h * 0.98 + R * 0.38
    const rimActive = R > 4
    for (let i = 0; i < this.macroSprites.length; i++) {
      const s = this.macroSprites[i]
      const m = this.macroMats[i]
      const ang = (i / this.macroSprites.length) * TAU + t * 0.022 * (i % 2 === 0 ? 1 : -1)
      const rr = R * (1.04 + 0.1 * Math.sin(t * 0.13 + i * 2.1))
      s.position.set(Math.cos(ang) * rr, cy - R * 0.1 + Math.sin(t * 0.2 + i) * R * 0.1, Math.sin(ang) * rr)
      const sc = R * (0.9 + 0.25 * Math.sin(t * 0.1 + i * 1.7))
      s.scale.set(sc, sc * 0.82, 1)
      m.rotation = t * 0.03 * (i % 2 === 0 ? 1 : -1) + i * 1.3
      m.opacity = rimActive ? 0.5 * dim * (0.6 + 0.4 * Math.sin(t * 0.17 + i)) : 0
    }
    for (let i = 0; i < this.glowSprites.length; i++) {
      const s = this.glowSprites[i]
      const m = this.glowMats[i]
      const ang = (i / this.glowSprites.length) * TAU + t * 0.03
      const rr = R * (0.4 + 0.2 * i)
      s.position.set(Math.cos(ang) * rr, cy - R * 0.46, Math.sin(ang) * rr)
      const sc = R * (0.5 + 0.14 * i)
      s.scale.set(sc, sc * 0.7, 1)
      m.opacity = rimActive ? (0.2 + 0.08 * i) * dim * glow : 0
    }

    // deterministic ember layer (pure function of t)
    this.embers.update(t, viewH, cameraPos)
  }

  onSeek(): void {
    /* all layers are pure functions of t — nothing to reset */
  }

  dispose(): void {
    for (const l of [this.hotCore, this.capInner, this.capMid, this.capOuter, this.capEdge, this.stemInner, this.stemOuter, this.capGlow, this.baseSkirt]) l.dispose()
    this.embers.dispose()
    for (const m of this.macroMats) m.dispose()
    for (const m of this.glowMats) m.dispose()
  }
}
