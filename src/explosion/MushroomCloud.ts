import * as THREE from 'three'
import { capRadius, columnHeight, fadeToDark, glowLevel, smooth } from '../core/Curves'
import { fbm3, mulberry32 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import { Particles, updateCloudUniforms } from './Particles'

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
          vec3 smoke = vec3(0.075, 0.05, 0.037);
          vec3 warm = vec3(1.0, 0.55, 0.18);
          vec3 hot = vec3(1.05, 0.85, 0.5);
          vec3 col = mix(smoke, warm, clamp(vTint, 0.0, 1.0));
          col = mix(col, hot, clamp(vTint - 0.55, 0.0, 1.0) * 2.2);
          col *= 0.8 + vSeed * 0.5;
          col = mix(col, vec3(0.045, 0.034, 0.028), uDarken * (1.0 - vTint * 0.75));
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
      let a = this.alpha(c, t)
      if (this.opts.depth !== 'none') {
        const d = out.distanceTo(cameraPos)
        const depth01 = Math.min(1, Math.max(0, (d - 18) / 90))
        a *= this.opts.depth === 'smoke' ? 0.55 + 0.85 * depth01 : 0.3 + 0.7 * depth01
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
  readonly embers: Particles

  private macroSprites: THREE.Sprite[]
  private macroMats: THREE.SpriteMaterial[]
  private glowSprites: THREE.Sprite[]
  private glowMats: THREE.SpriteMaterial[]

  private spawnAccum = 0

  constructor(textures: GeneratedTextures) {
    const L = (opts: Partial<LayerOptions> & { blending: THREE.Blending; renderOrder: number; darken: number; depth: LayerOptions['depth'] }): LayerOptions => ({
      globalAlpha: 0.8,
      ...opts,
    })

    this.hotCore = new CloudLayer(60, textures, stemShape, (p, t) => fadeIn(p, t, 1.8) * fadeOut(p, t) * 0.85, 4001, 32, 8, 2.4, 2.6, L({ blending: THREE.AdditiveBlending, renderOrder: 7, darken: 0, depth: 'glow' }))
    this.hotCore.setTints(() => 1)

    this.capInner = new CloudLayer(120, textures, capShape, (p, t) => fadeIn(p, t, 2.8) * fadeOut(p, t), 4101, 41, 12, 5, 5, L({ blending: THREE.NormalBlending, renderOrder: 6, darken: 0.15, depth: 'smoke' }))
    this.capInner.setTints((c) => 0.5 + (1 - c.u) * 0.3)

    this.capMid = new CloudLayer(160, textures, capShape, (p, t) => fadeIn(p, t, 3.2) * fadeOut(p, t), 4202, 42, 14, 6.5, 6.5, L({ blending: THREE.NormalBlending, renderOrder: 5, darken: 0.4, depth: 'smoke' }))
    this.capMid.setTints((c) => 0.25 + (1 - c.u) * 0.25)

    this.capOuter = new CloudLayer(180, textures, capShape, (p, t) => fadeIn(p, t, 4) * fadeOut(p, t), 4303, 44, 16, 8.5, 9.5, L({ blending: THREE.NormalBlending, renderOrder: 4, darken: 0.75, depth: 'smoke' }))
    this.capOuter.setTints((c) => 0.05 + c.dist * 0.16)

    this.capEdge = new CloudLayer(100, textures, capShape, (p, t) => fadeIn(p, t, 5) * fadeOut(p, t), 4404, 47, 18, 11, 13, L({ blending: THREE.NormalBlending, renderOrder: 3, darken: 1, depth: 'smoke' }))
    this.capEdge.setTints(() => 0.0)

    this.stemInner = new CloudLayer(80, textures, stemShape, (p, t) => fadeIn(p, t, 2.2) * fadeOut(p, t) * 0.9, 4505, 32.5, 9, 4, 4, L({ blending: THREE.AdditiveBlending, renderOrder: 7, darken: 0.05, depth: 'glow' }))
    this.stemInner.setTints((c) => 0.6 + c.u * 0.35)

    this.stemOuter = new CloudLayer(150, textures, stemShape, (p, t) => fadeIn(p, t, 3) * fadeOut(p, t), 4606, 33, 11, 7, 8, L({ blending: THREE.NormalBlending, renderOrder: 2, darken: 0.7, depth: 'smoke' }))
    this.stemOuter.setTints((c) => 0.05 + c.u * 0.16)

    this.capGlow = new CloudLayer(55, textures, capGlowShape, (p, t) => fadeIn(p, t, 2.4) * fadeOut(p, t), 4707, 42, 10, 3.6, 3, L({ blending: THREE.AdditiveBlending, renderOrder: 8, darken: 0, depth: 'glow' }))
    this.capGlow.setTints(() => 1)

    this.baseSkirt = new CloudLayer(70, textures, baseShape, (p, t) => fadeIn(p, t, 2.8) * fadeOut(p, t), 4808, 34, 10, 4.5, 3.5, L({ blending: THREE.NormalBlending, renderOrder: 1, darken: 0.5, depth: 'smoke' }))
    this.baseSkirt.setTints((c) => 0.08 + c.u * 0.2)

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
      s.renderOrder = 3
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
      s.renderOrder = 8
      this.glowSprites.push(s)
      this.glowMats.push(mat)
      this.group.add(s)
    }

    this.embers = new Particles(180, textures, { blending: THREE.AdditiveBlending })
    this.embers.points.renderOrder = 9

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
      this.embers.count
    )
  }

  update(dt: number, t: number, viewH: number, cameraPos: THREE.Vector3): void {
    const dim = 1 - fadeToDark(t) * 0.82
    const glow = glowLevel(t)

    for (const layer of [this.hotCore, this.capInner, this.capMid, this.capOuter, this.capEdge, this.stemInner, this.stemOuter, this.baseSkirt]) {
      layer.setGlobalAlpha(dim)
      layer.update(t, viewH, cameraPos)
    }
    this.capGlow.setGlobalAlpha(dim * glow * 0.9)
    this.capGlow.update(t, viewH, cameraPos)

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

    // embers drifting around the stem / under the cap
    const rate = R > 1 ? 12 + 26 * glow : 0
    this.spawnAccum += rate * dt
    const rnd = mulberry32(Math.floor(t * 13) + 3)
    const v = new THREE.Vector3()
    while (this.spawnAccum >= 1) {
      this.spawnAccum -= 1
      const ang = rnd() * TAU
      const r = Math.max(1.5, R * 0.5) * (0.4 + rnd() * 0.6)
      v.set(Math.cos(ang) * r, h * (0.55 + rnd() * 0.4), Math.sin(ang) * r)
      this.embers.spawn({
        pos: v,
        vel: new THREE.Vector3((rnd() - 0.5) * 3, 1.5 + rnd() * 3, (rnd() - 0.5) * 3),
        life: 1.4 + rnd() * 2.2,
        size0: 0.7 + rnd() * 1,
        size1: 0.1,
        tint: 1,
        grav: 0.5,
        drag: 0.4,
      })
    }
    this.embers.update(dt)
  }

  onSeek(): void {
    this.embers.clear()
  }

  dispose(): void {
    for (const l of [this.hotCore, this.capInner, this.capMid, this.capOuter, this.capEdge, this.stemInner, this.stemOuter, this.capGlow, this.baseSkirt]) l.dispose()
    this.embers.dispose()
    for (const m of this.macroMats) m.dispose()
    for (const m of this.glowMats) m.dispose()
  }
}
