import * as THREE from 'three'
import { dustLevel, smooth } from '../core/Curves'
import { fbm3, mulberry32 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import { makeCloudMaterial, updateCloudUniforms } from './Particles'

interface DustCell {
  ang: number
  dist: number
  u: number
  seed: number
  size: number
}

/**
 * Lingering ground-dust field around ground zero — a slowly rotating,
 * slowly expanding ring of dark puffs.
 */
export class GroundDust {
  readonly points: THREE.Points
  private material: THREE.ShaderMaterial
  private cells: DustCell[]
  private posAttr: THREE.BufferAttribute
  private sizeAttr: THREE.BufferAttribute
  private alphaAttr: THREE.BufferAttribute

  constructor(textures: GeneratedTextures) {
    const count = 96
    const rnd = mulberry32(5551)
    this.cells = []
    for (let i = 0; i < count; i++) {
      // denser toward the horizon (city side, -z) for depth
      const ang = rnd() < 0.62 ? -Math.PI / 2 + (rnd() - 0.5) * 2.2 : rnd() * Math.PI * 2
      this.cells.push({ ang, dist: Math.pow(rnd(), 0.7), u: rnd(), seed: rnd() * 30, size: 1.6 + rnd() * 2.2 })
    }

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
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 300)

    this.material = makeCloudMaterial(textures, { blending: THREE.NormalBlending })
    this.material.uniforms.uGlobalAlpha.value = 0.9

    this.cells.forEach((c, i) => {
      tintAttr.setX(i, 0.06 + c.u * 0.22)
      seedAttr.setX(i, c.seed)
    })

    this.points = new THREE.Points(geo, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = 2
  }

  update(t: number, viewH: number): void {
    updateCloudUniforms(this.material, viewH)
    const dust = dustLevel(t)
    const grow = smooth((t - 32) / 16)
    for (let i = 0; i < this.cells.length; i++) {
      const c = this.cells[i]
      const ang = c.ang + t * 0.02
      const r = (1.4 + 9.5 * c.dist) * grow
      const n = fbm3(c.seed, t * 0.05, c.ang)
      this.posAttr.setXYZ(
        i,
        Math.cos(ang) * r * (1 + 0.25 * n),
        0.2 + c.u * 1.3,
        Math.sin(ang) * r * (1 + 0.25 * n),
      )
      this.sizeAttr.setX(i, c.size * (0.6 + 0.5 * grow))
      this.alphaAttr.setX(i, dust * (0.85 - c.dist * 0.5) * (1 - r / 16))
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
