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
}

type ShapeFn = (p: CellParams, t: number, out: THREE.Vector3) => number
type AlphaFn = (p: CellParams, t: number) => number

class CloudLayer {
  readonly points: THREE.Points
  readonly material: THREE.ShaderMaterial
  readonly cells: CellParams[]

  private posAttr: THREE.BufferAttribute
  private sizeAttr: THREE.BufferAttribute
  private alphaAttr: THREE.BufferAttribute
  private shape: ShapeFn
  private alpha: AlphaFn

  constructor(
    count: number,
    textures: GeneratedTextures,
    blending: THREE.Blending,
    shape: ShapeFn,
    alpha: AlphaFn,
    seedBase: number,
    spawnMin: number,
    spawnSpan: number,
  ) {
    this.shape = shape
    this.alpha = alpha

    const geo = new THREE.BufferGeometry()
    this.posAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(count), 1)
    this.alphaAttr = new THREE.BufferAttribute(new Float32Array(count), 1)
    const tintAttr = new THREE.BufferAttribute(new Float32Array(count), 1)
    const seedAttr = new THREE.BufferAttribute(new Float32Array(count), 1)
    this.posAttr.setUsage(THREE.DynamicDrawUsage)
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage)
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('position', this.posAttr)
    geo.setAttribute('aSize', this.sizeAttr)
    geo.setAttribute('aAlpha', this.alphaAttr)
    geo.setAttribute('aTint', tintAttr)
    geo.setAttribute('aSeed', seedAttr)
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 20, 0), 400)

    this.material = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        uniform float uPixelRatio;
        uniform float uScale;
        uniform float uViewScale;
        attribute float aSize;
        attribute float aAlpha;
        attribute float aTint;
        attribute float aSeed;
        varying float vAlpha; varying float vTint; varying float vSeed;
        void main() {
          vAlpha = aAlpha; vTint = aTint; vSeed = aSeed;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale * uViewScale * uPixelRatio * (260.0 / max(0.5, -mv.z));
          gl_PointSize = min(gl_PointSize, 420.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        uniform float uGlobalAlpha;
        varying float vAlpha; varying float vTint; varying float vSeed;
        void main() {
          vec4 tex = texture2D(uTex, gl_PointCoord);
          vec3 smoke = vec3(0.085, 0.058, 0.042);
          vec3 warm = vec3(1.0, 0.55, 0.18);
          vec3 hot = vec3(1.05, 0.85, 0.5);
          vec3 col = mix(smoke, warm, clamp(vTint, 0.0, 1.0));
          col = mix(col, hot, clamp(vTint - 0.55, 0.0, 1.0) * 2.2);
          col *= 0.85 + vSeed * 0.45;
          float a = tex.a * vAlpha * uGlobalAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(col, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending,
      uniforms: {
        uTex: { value: textures.puff },
        uGlobalAlpha: { value: 1 },
        uPixelRatio: { value: 1 },
        uScale: { value: 1 },
        uViewScale: { value: 1 },
      },
    })

    this.points = new THREE.Points(geo, this.material)
    this.points.frustumCulled = false

    // build cells
    this.cells = []
    const rnd = mulberry32(seedBase)
    for (let i = 0; i < count; i++) {
      const c: CellParams = {
        u: rnd(),
        v: rnd(),
        seed: rnd() * 40,
        spawn: spawnMin + rnd() * spawnSpan,
        size: 2.2 + rnd() * 2.4,
        tint: 0,
        rotSpeed: (rnd() - 0.5) * 0.14,
        dist: rnd(),
      }
      this.cells.push(c)
      seedAttr.setX(i, rnd())
    }
    this.material.uniforms.uTex.value = textures.puff
  }

  setTints(fn: (c: CellParams) => number): void {
    const tintAttr = this.points.geometry.getAttribute('aTint') as THREE.BufferAttribute
    this.cells.forEach((c, i) => tintAttr.setX(i, fn(c)))
    tintAttr.needsUpdate = true
  }

  update(t: number, viewH: number, globalAlpha: number): void {
    updateCloudUniforms(this.material, viewH)
    this.material.uniforms.uGlobalAlpha.value = globalAlpha
    const out = new THREE.Vector3()
    for (let i = 0; i < this.cells.length; i++) {
      const c = this.cells[i]
      const size = this.shape(c, t, out)
      this.posAttr.setXYZ(i, out.x, out.y, out.z)
      this.sizeAttr.setX(i, size)
      this.alphaAttr.setX(i, this.alpha(c, t))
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
  const base = 2.3 + Math.min(3.2, Math.max(0, t - 32) * 0.06)
  const skirt = base * 1.35 * Math.pow(1 - u, 1.7)
  const waist = -1.15 * Math.sin(Math.PI * Math.min(1, u * 1.05))
  const top = 1.25 * Math.pow(u, 2.2)
  return Math.max(0.12, skirt + waist + top + 0.5) * (0.55 + 0.45 * Math.min(1, h / 30))
}

const stemShape = (p: CellParams, t: number, out: THREE.Vector3): number => {
  const h = columnHeight(t)
  const u = Math.pow(p.u, 0.72)
  const y = h * u
  const ang = p.v * Math.PI * 2 + t * p.rotSpeed
  const n = fbm3(Math.cos(ang) * 1.6, u * 3.2, p.seed + t * 0.22)
  const r = stemRadius(u, h, t) * (0.35 + 0.75 * n)
  out.set(Math.cos(ang) * r, y, Math.sin(ang) * r)
  return p.size * (0.75 + 0.45 * n)
}

const capShape = (p: CellParams, t: number, out: THREE.Vector3): number => {
  const R = capRadius(t)
  if (R < 0.05) {
    out.set(0, -50, 0)
    return 0
  }
  const growth = 1 - Math.exp(-Math.max(0, t - 40) / 6)
  const phi = p.u * 1.38
  const ang = p.v * Math.PI * 2 + t * p.rotSpeed
  const h = columnHeight(t)
  const cy = h * 0.96 + R * 0.5
  const r = R * (0.62 + 0.38 * p.dist)
  const n1 = fbm3(p.seed, t * 0.1, ang * 0.6)
  const n2 = fbm3(p.seed + 9, t * 0.14, ang * 0.4 + 2)
  out.set(
    Math.sin(phi) * Math.cos(ang) * r * (1 + 0.16 * n1),
    cy + Math.cos(phi) * r * 0.6 * (1 + 0.12 * n2) + Math.sin(t * 0.4 + p.seed) * 0.35,
    Math.sin(phi) * Math.sin(ang) * r * (1 + 0.16 * n2),
  )
  return p.size * (0.5 + 0.85 * growth) * (0.8 + 0.4 * n1)
}

const capGlowShape = (p: CellParams, t: number, out: THREE.Vector3): number => {
  const R = capRadius(t)
  const h = columnHeight(t)
  const cy = h * 0.96 + R * 0.5
  const ang = p.v * Math.PI * 2 + t * p.rotSpeed * 0.7
  const r = R * 0.72 * Math.pow(p.u, 0.55)
  const n = fbm3(p.seed, t * 0.18, ang)
  out.set(
    Math.cos(ang) * r * (1 + 0.1 * n),
    cy - R * 0.32 - R * 0.3 * p.dist + Math.sin(t * 0.5 + p.seed) * 0.3,
    Math.sin(ang) * r * (1 + 0.1 * n),
  )
  return p.size * (0.9 + 0.5 * n)
}

const outerShape = (p: CellParams, t: number, out: THREE.Vector3): number => {
  const R = capRadius(t)
  const h = columnHeight(t)
  const cy = h * 0.96 + R * 0.5
  const phi = 0.9 + p.u * 0.75
  const ang = p.v * Math.PI * 2 + t * p.rotSpeed * 0.5
  const r = R * (1.02 + 0.3 * p.dist)
  const n = fbm3(p.seed + 3, t * 0.08, ang * 0.5)
  out.set(
    Math.sin(phi) * Math.cos(ang) * r * (1 + 0.2 * n),
    cy + Math.cos(phi) * r * 0.5 * (1 + 0.15 * n),
    Math.sin(phi) * Math.sin(ang) * r * (1 + 0.2 * n),
  )
  return p.size * (0.7 + 0.3 * n)
}

const baseShape = (p: CellParams, t: number, out: THREE.Vector3): number => {
  const ang = p.v * Math.PI * 2 + t * 0.02 * p.rotSpeed
  const r = 2.2 + 7.5 * p.dist * smooth((t - 34) / 10)
  const n = fbm3(p.seed + 7, t * 0.06, ang)
  out.set(Math.cos(ang) * r * (1 + 0.2 * n), 0.25 + p.u * 1.4 + n * 0.5, Math.sin(ang) * r * (1 + 0.2 * n))
  return p.size * (0.8 + 0.4 * n)
}

const fadeIn = (p: CellParams, t: number, dur = 2.2): number => smooth((t - p.spawn) / dur)
const fadeOut = (_p: CellParams, t: number): number => 1 - smooth((t - 96) / 30)

/**
 * Hybrid procedural mushroom cloud: stem, cap, underside glow, outer smoke
 * and base skirt are all GPU point layers whose cells are positioned per
 * frame by deterministic noise-driven shape functions. Nothing is a solid
 * primitive — the cloud is alive and asymmetrical by construction.
 */
export class MushroomCloud {
  readonly group = new THREE.Group()

  private stemSmoke: CloudLayer
  private stemGlow: CloudLayer
  private cap: CloudLayer
  private capGlow: CloudLayer
  private outer: CloudLayer
  private base: CloudLayer
  readonly embers: Particles

  private spawnAccum = 0

  constructor(textures: GeneratedTextures) {
    this.stemSmoke = new CloudLayer(150, textures, THREE.NormalBlending, stemShape, (p, t) => fadeIn(p, t, 3) * fadeOut(p, t), 4101, 33, 12)
    this.stemSmoke.setTints((c) => 0.08 + c.u * 0.3)
    this.stemGlow = new CloudLayer(100, textures, THREE.AdditiveBlending, stemShape, (p, t) => fadeIn(p, t, 2.4) * fadeOut(p, t) * 0.55, 4202, 32.5, 10)
    this.stemGlow.setTints((c) => 0.6 + c.u * 0.4)
    this.cap = new CloudLayer(130, textures, THREE.NormalBlending, capShape, (p, t) => fadeIn(p, t, 3.2) * fadeOut(p, t), 4303, 41, 14)
    this.cap.setTints((c) => 0.3 + (1 - c.u) * 0.45)
    this.capGlow = new CloudLayer(60, textures, THREE.AdditiveBlending, capGlowShape, (p, t) => fadeIn(p, t, 2.6) * fadeOut(p, t), 4404, 42, 10)
    this.capGlow.setTints(() => 1)
    this.outer = new CloudLayer(80, textures, THREE.NormalBlending, outerShape, (p, t) => fadeIn(p, t, 4) * fadeOut(p, t), 4505, 45, 16)
    this.outer.setTints((c) => 0.1 + c.dist * 0.25)
    this.base = new CloudLayer(60, textures, THREE.NormalBlending, baseShape, (p, t) => fadeIn(p, t, 2.8) * fadeOut(p, t), 4606, 34, 10)
    this.base.setTints((c) => 0.15 + c.u * 0.3)

    this.embers = new Particles(180, textures, { blending: THREE.AdditiveBlending })
    this.group.add(
      this.stemSmoke.points,
      this.stemGlow.points,
      this.cap.points,
      this.capGlow.points,
      this.outer.points,
      this.base.points,
      this.embers.points,
    )

    this.stemSmoke.points.renderOrder = 1
    this.outer.points.renderOrder = 2
    this.base.points.renderOrder = 3
    this.cap.points.renderOrder = 4
    this.stemGlow.points.renderOrder = 5
    this.capGlow.points.renderOrder = 6
    this.embers.points.renderOrder = 7
  }

  get pointsCount(): number {
    return (
      this.cap.cells.length +
      this.capGlow.cells.length +
      this.stemGlow.cells.length +
      this.stemSmoke.cells.length +
      this.outer.cells.length +
      this.base.cells.length +
      this.embers.count
    )
  }

  update(dt: number, t: number, viewH: number): void {
    const dim = 1 - fadeToDark(t) * 0.82
    this.stemSmoke.update(t, viewH, dim)
    this.stemGlow.update(t, viewH, dim)
    this.cap.update(t, viewH, dim)
    this.capGlow.update(t, viewH, dim * glowLevel(t) * 0.9)
    this.outer.update(t, viewH, dim)
    this.base.update(t, viewH, dim)

    // embers drifting around the stem / under the cap
    const R = capRadius(t)
    const h = columnHeight(t)
    const glow = glowLevel(t)
    const rate = R > 1 ? 14 + 26 * glow : 0
    this.spawnAccum += rate * dt
    const rnd = mulberry32(Math.floor(t * 13) + 3)
    const v = new THREE.Vector3()
    while (this.spawnAccum >= 1) {
      this.spawnAccum -= 1
      const ang = rnd() * Math.PI * 2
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
    for (const l of [this.stemSmoke, this.stemGlow, this.cap, this.capGlow, this.outer, this.base]) l.dispose()
    this.embers.dispose()
  }
}
