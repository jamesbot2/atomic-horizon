import * as THREE from 'three'
import fireballVert from '../shaders/fireball.vert?raw'
import fireballFrag from '../shaders/fireball.frag?raw'
import { fireballIntensity, fireballRadius, glowLevel } from '../core/Curves'
import { mulberry32 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import { Particles } from './Particles'

/**
 * Layered procedural fireball:
 *   - noise-displaced shader core (white-hot centre -> smoke edge)
 *   - three additive glow sprite halos
 *   - rising ember particles
 */
export class Fireball {
  readonly group = new THREE.Group()
  readonly embers: Particles

  private core: THREE.Mesh
  private coreMat: THREE.ShaderMaterial
  private halos: THREE.Sprite[]
  private haloMats: THREE.SpriteMaterial[]
  private spawnAccum = 0

  private readonly HALO_SPECS = [
    { color: 0xfff3d8, base: 9, growth: 1.4 },
    { color: 0xff9a3c, base: 22, growth: 1.7 },
    { color: 0xff5a1a, base: 44, growth: 2.0 },
  ] as const

  constructor(textures: GeneratedTextures) {
    // turbulent core
    const geo = new THREE.IcosahedronGeometry(1, 4)
    this.coreMat = new THREE.ShaderMaterial({
      vertexShader: fireballVert,
      fragmentShader: fireballFrag,
      uniforms: {
        uTime: { value: 0 },
        uAmp: { value: 0.34 },
        uIntensity: { value: 0 },
      },
    })
    this.core = new THREE.Mesh(geo, this.coreMat)
    this.core.frustumCulled = false
    this.core.visible = false
    this.group.add(this.core)

    // glow halos
    this.halos = []
    this.haloMats = []
    for (const spec of this.HALO_SPECS) {
      const mat = new THREE.SpriteMaterial({
        map: textures.glow,
        color: spec.color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const sprite = new THREE.Sprite(mat)
      sprite.position.y = 1.6
      sprite.visible = false
      this.halos.push(sprite)
      this.haloMats.push(mat)
      this.group.add(sprite)
    }

    // embers
    this.embers = new Particles(260, textures, { blending: THREE.AdditiveBlending })
    this.embers.setGlobalAlpha(1)
    this.group.add(this.embers.points)
  }

  get pointsCount(): number {
    return this.embers.count
  }

  update(dt: number, t: number): void {
    const radius = fireballRadius(t)
    const intensity = fireballIntensity(t)
    const active = radius > 0.01 && intensity > 0.001
    this.core.visible = active
    for (const h of this.halos) h.visible = active

    if (!active) {
      this.embers.clear()
      this.embers.update(dt)
      return
    }

    this.core.scale.setScalar(radius)
    this.coreMat.uniforms.uTime.value = t
    this.coreMat.uniforms.uIntensity.value = Math.min(3.2, intensity * 1.35)

    const f = Math.max(0, t - 27)
    this.halos.forEach((sprite, i) => {
      const spec = this.HALO_SPECS[i]
      const scale = spec.base + f * spec.growth
      sprite.scale.set(scale, scale, 1)
      const mat = this.haloMats[i]
      mat.opacity = Math.min(0.85, intensity * (i === 0 ? 0.5 : i === 1 ? 0.34 : 0.2))
    })

    // ember spawn
    const rnd = mulberry32(Math.floor(t * 30) + 11)
    const rate = 26 + 70 * Math.exp(-f / 6)
    this.spawnAccum += rate * dt
    const v = new THREE.Vector3()
    while (this.spawnAccum >= 1) {
      this.spawnAccum -= 1
      const ang = rnd() * Math.PI * 2
      const r = radius * (0.25 + rnd() * 0.75)
      v.set(Math.cos(ang) * r, radius * (0.2 + rnd() * 0.8), Math.sin(ang) * r)
      this.embers.spawn({
        pos: v,
        vel: new THREE.Vector3((rnd() - 0.5) * 6, 6 + rnd() * 14, (rnd() - 0.5) * 6),
        life: 0.8 + rnd() * 1.8,
        size0: 1.2 + rnd() * 1.6,
        size1: 0.2,
        tint: 1,
        grav: 1,
        drag: 0.5,
      })
    }
    this.embers.update(dt)
  }

  /** Light the city/ground uniformly — kept for API symmetry. */
  envGlow(t: number): number {
    return glowLevel(t)
  }

  dispose(): void {
    this.core.geometry.dispose()
    this.coreMat.dispose()
    for (const m of this.haloMats) m.dispose()
    this.embers.dispose()
  }
}
