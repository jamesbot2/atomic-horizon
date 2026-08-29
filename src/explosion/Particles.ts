import * as THREE from 'three'
import cloudVert from '../shaders/cloud.vert?raw'
import cloudFrag from '../shaders/cloud.frag?raw'
import type { GeneratedTextures } from '../core/Textures'

export interface ParticleSpawn {
  pos: THREE.Vector3
  vel: THREE.Vector3
  life: number
  size0: number
  size1: number
  tint: number
  grav: number
  drag: number
}

export interface CloudMaterialOptions {
  blending?: THREE.Blending
  depthWrite?: boolean
}

/** Shared soft-puff material factory for point-cloud layers. */
export function makeCloudMaterial(
  textures: GeneratedTextures,
  opts: CloudMaterialOptions = {},
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: cloudVert,
    fragmentShader: cloudFrag,
    transparent: true,
    depthWrite: opts.depthWrite ?? false,
    blending: opts.blending ?? THREE.NormalBlending,
    uniforms: {
      uTex: { value: textures.puff },
      uGlobalAlpha: { value: 1 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uScale: { value: 1 },
      uViewScale: { value: 1 },
    },
  })
}

/** Sets shared view-dependent uniforms on a cloud material. */
export function updateCloudUniforms(mat: THREE.ShaderMaterial, viewH: number): void {
  mat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2)
  mat.uniforms.uViewScale.value = Math.max(0.4, viewH / 900)
}

/**
 * Generic pooled GPU point particles with per-particle life/velocity.
 * Attributes are written every frame from CPU-side simulation state.
 */
export class Particles {
  readonly points: THREE.Points
  readonly material: THREE.ShaderMaterial
  count = 0

  private capacity: number
  private posAttr: THREE.BufferAttribute
  private sizeAttr: THREE.BufferAttribute
  private alphaAttr: THREE.BufferAttribute
  private tintAttr: THREE.BufferAttribute
  private seedAttr: THREE.BufferAttribute

  // CPU state
  private px: Float32Array
  private py: Float32Array
  private pz: Float32Array
  private vx: Float32Array
  private vy: Float32Array
  private vz: Float32Array
  private life: Float32Array
  private maxLife: Float32Array
  private s0: Float32Array
  private s1: Float32Array
  private tint: Float32Array

  constructor(capacity: number, textures: GeneratedTextures, opts: CloudMaterialOptions = {}) {
    this.capacity = capacity
    this.material = makeCloudMaterial(textures, opts)

    const geo = new THREE.BufferGeometry()
    this.posAttr = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3)
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(capacity), 1)
    this.alphaAttr = new THREE.BufferAttribute(new Float32Array(capacity), 1)
    this.tintAttr = new THREE.BufferAttribute(new Float32Array(capacity), 1)
    this.seedAttr = new THREE.BufferAttribute(new Float32Array(capacity), 1)
    this.posAttr.setUsage(THREE.DynamicDrawUsage)
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage)
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage)
    this.tintAttr.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('position', this.posAttr)
    geo.setAttribute('aSize', this.sizeAttr)
    geo.setAttribute('aAlpha', this.alphaAttr)
    geo.setAttribute('aTint', this.tintAttr)
    geo.setAttribute('aSeed', this.seedAttr)
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400)

    this.points = new THREE.Points(geo, this.material)
    this.points.frustumCulled = false

    this.px = new Float32Array(capacity)
    this.py = new Float32Array(capacity)
    this.pz = new Float32Array(capacity)
    this.vx = new Float32Array(capacity)
    this.vy = new Float32Array(capacity)
    this.vz = new Float32Array(capacity)
    this.life = new Float32Array(capacity)
    this.maxLife = new Float32Array(capacity)
    this.s0 = new Float32Array(capacity)
    this.s1 = new Float32Array(capacity)
    this.tint = new Float32Array(capacity)

    const seeds = new Float32Array(capacity)
    const rots = new Float32Array(capacity)
    for (let i = 0; i < capacity; i++) {
      seeds[i] = Math.random()
      rots[i] = Math.random() * Math.PI * 2
    }
    this.seedAttr.set(seeds)
    const rotAttr = new THREE.BufferAttribute(rots, 1)
    geo.setAttribute('aRot', rotAttr)
  }

  spawn(p: ParticleSpawn): void {
    const i = this.cursor()
    this.px[i] = p.pos.x
    this.py[i] = p.pos.y
    this.pz[i] = p.pos.z
    this.vx[i] = p.vel.x
    this.vy[i] = p.vel.y
    this.vz[i] = p.vel.z
    this.life[i] = p.life
    this.maxLife[i] = p.life
    this.s0[i] = p.size0
    this.s1[i] = p.size1
    this.tint[i] = p.tint
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) this.life[i] = 0
    this.count = 0
  }

  setGlobalAlpha(a: number): void {
    this.material.uniforms.uGlobalAlpha.value = a
  }

  update(dt: number): void {
    let active = 0
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) {
        this.alphaAttr.setX(i, 0)
        continue
      }
      this.life[i] -= dt
      if (this.life[i] <= 0) {
        this.alphaAttr.setX(i, 0)
        continue
      }
      const drag = Math.max(0, 1 - 0.6 * dt)
      this.vx[i] *= drag
      this.vy[i] = this.vy[i] * drag - 2.2 * dt // gentle gravity
      this.vz[i] *= drag
      this.px[i] += this.vx[i] * dt
      this.py[i] += this.vy[i] * dt
      this.pz[i] += this.vz[i] * dt

      const u = 1 - this.life[i] / this.maxLife[i]
      this.posAttr.setXYZ(i, this.px[i], this.py[i], this.pz[i])
      this.sizeAttr.setX(i, this.s0[i] + (this.s1[i] - this.s0[i]) * u)
      this.alphaAttr.setX(i, u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85)
      this.tintAttr.setX(i, this.tint[i])
      active++
    }
    this.posAttr.needsUpdate = true
    this.sizeAttr.needsUpdate = true
    this.alphaAttr.needsUpdate = true
    this.tintAttr.needsUpdate = true
    this.count = active
  }

  dispose(): void {
    this.points.geometry.dispose()
    this.material.dispose()
  }

  private cursorIndex = 0
  private cursor(): number {
    const i = this.cursorIndex
    this.cursorIndex = (this.cursorIndex + 1) % this.capacity
    return i
  }
}
