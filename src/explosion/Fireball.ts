import * as THREE from 'three'
import fireballVert from '../shaders/fireball.vert?raw'
import fireballFrag from '../shaders/fireball.frag?raw'
import { fireballIntensity, fireballRadius, glowLevel, smooth } from '../core/Curves'
import { mulberry32 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import { Particles } from './Particles'

const LOBE_OFFSETS = [
  [0.55, 0.25, 0.35],
  [-0.4, 0.5, -0.4],
  [0.25, -0.35, 0.55],
  [-0.55, -0.2, -0.3],
] as const

/**
 * Layered procedural fireball:
 *   - noise-displaced shader core (white-hot -> smoke edge ramp)
 *   - four secondary displaced fire lobes for turbulent breakup
 *   - three additive glow sprite halos
 *   - rising ember particles
 * Color evolves with age: pure white -> white-yellow -> orange -> smoke.
 */
export class Fireball {
  readonly group = new THREE.Group()
  readonly embers: Particles

  private core: THREE.Mesh
  private coreMat: THREE.ShaderMaterial
  private lobes: THREE.Mesh[]
  private halos: THREE.Sprite[]
  private haloMats: THREE.SpriteMaterial[]
  private spawnAccum = 0

  private readonly HALO_SPECS = [
    { color: 0xfff3d8, base: 9, growth: 1.4 },
    { color: 0xff9a3c, base: 22, growth: 1.7 },
    { color: 0xff5a1a, base: 44, growth: 2.0 },
  ] as const

  constructor(textures: GeneratedTextures) {
    const geo = new THREE.IcosahedronGeometry(1, 4)
    this.coreMat = new THREE.ShaderMaterial({
      vertexShader: fireballVert,
      fragmentShader: fireballFrag,
      uniforms: {
        uTime: { value: 0 },
        uAmp: { value: 0.3 },
        uIntensity: { value: 0 },
        uAge: { value: 0 },
        uSmokeMix: { value: 0 },
      },
    })
    this.core = new THREE.Mesh(geo, this.coreMat)
    this.core.frustumCulled = false
    this.core.visible = false
    this.group.add(this.core)

    // secondary turbulent lobes (share the core material)
    this.lobes = []
    for (let i = 0; i < LOBE_OFFSETS.length; i++) {
      const lobeGeo = new THREE.IcosahedronGeometry(1, 3)
      const lobe = new THREE.Mesh(lobeGeo, this.coreMat)
      lobe.frustumCulled = false
      lobe.visible = false
      this.lobes.push(lobe)
      this.group.add(lobe)
    }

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

    this.embers = new Particles(260, textures, { blending: THREE.AdditiveBlending })
    this.embers.setGlobalAlpha(1)
    this.group.add(this.embers.points)
  }

  get pointsCount(): number {
    return this.embers.count
  }

  onSeek(): void {
    this.embers.clear()
  }

  update(dt: number, t: number, dayFactor = 0): void {
    const radius = fireballRadius(t)
    const intensity = fireballIntensity(t)
    const f = Math.max(0, t - 27)
    const active = radius > 0.01 && intensity > 0.001
    this.core.visible = active
    for (const l of this.lobes) l.visible = active
    for (const h of this.halos) h.visible = active

    if (!active) {
      this.embers.clear()
      this.embers.update(dt)
      return
    }

    this.core.scale.setScalar(radius)
    const u = this.coreMat.uniforms
    u.uTime.value = t * 1.15
    u.uAmp.value = 0.3 + Math.min(0.28, f * 0.02)
    u.uIntensity.value = Math.min(3.2, intensity * 1.35)
    // age: white-hot -> yellow -> orange
    u.uAge.value = Math.min(1, f / 5)
    // later the core dissolves into dark smoke (transition into the column)
    u.uSmokeMix.value = smooth((f - 7) / 15)

    // secondary lobes roll outward, appearing as the surface breaks up
    for (let i = 0; i < this.lobes.length; i++) {
      const lobe = this.lobes[i]
      const [ox, oy, oz] = LOBE_OFFSETS[i]
      const appear = smooth((f - 4.2 - i * 0.7) / 1.6)
      const r = radius * (0.42 + 0.14 * Math.sin(t * 0.8 + i * 2.4))
      lobe.scale.setScalar(r * (0.4 + 0.6 * appear))
      lobe.position.set(ox * radius * 0.55, oy * radius * 0.55 + f * 0.35, oz * radius * 0.55)
      lobe.rotation.set(t * 0.5 + i, t * 0.37 + i * 1.7, t * 0.29)
      lobe.visible = appear > 0.05
    }

    const haloFade = (1 - u.uSmokeMix.value * 0.85) * (1 - dayFactor * 0.7)
    this.halos.forEach((sprite, i) => {
      const spec = this.HALO_SPECS[i]
      const scale = spec.base + f * spec.growth
      sprite.scale.set(scale, scale, 1)
      this.haloMats[i].opacity = Math.min(0.85, intensity * (i === 0 ? 0.5 : i === 1 ? 0.34 : 0.2)) * haloFade
    })

    // ember spawn
    const rnd = mulberry32(Math.floor(t * 30) + 11)
    const rate = (26 + 70 * Math.exp(-f / 6)) * (1 - u.uSmokeMix.value * 0.7)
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

  envGlow(t: number): number {
    return glowLevel(t)
  }

  dispose(): void {
    this.core.geometry.dispose()
    for (const l of this.lobes) l.geometry.dispose()
    this.coreMat.dispose()
    for (const m of this.haloMats) m.dispose()
    this.embers.dispose()
  }
}
