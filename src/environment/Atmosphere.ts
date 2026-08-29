import * as THREE from 'three'
import { dustLevel, glowLevel, fogColorMix } from '../core/Curves'
import { mulberry32 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import { Particles } from '../explosion/Particles'

const COLD_HAZE = new THREE.Color(0x1a232c)
const WARM_HAZE = new THREE.Color(0x6e3a18)

/**
 * Sky dome stars + horizon haze sprites + post-blast drifting ash.
 * Haze warms and thickens as dust rises after the fictional detonation;
 * stars surrender to the explosion glow so it stays the dominant light.
 */
export class Atmosphere {
  readonly group = new THREE.Group()
  private stars: THREE.Points
  private haze: THREE.Sprite[]
  private hazeMats: THREE.SpriteMaterial[]
  private ash: Particles
  private spawnAccum = 0

  constructor(textures: GeneratedTextures) {
    // stars
    const n = 650
    const rnd = mulberry32(777)
    const pos = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const theta = rnd() * Math.PI * 2
      const phi = Math.acos(2 * rnd() - 1)
      const r = 170 + rnd() * 30
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      pos[i * 3 + 1] = Math.abs(r * Math.cos(phi)) * 0.9 + 6 // bias above horizon
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const starMat = new THREE.PointsMaterial({
      color: 0x9fb4c8,
      size: 1.7,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      fog: false,
    })
    this.stars = new THREE.Points(starGeo, starMat)
    this.group.add(this.stars)

    // horizon haze layers
    this.haze = []
    this.hazeMats = []
    const hazeSpecs: Array<[number, number, number, number, number]> = [
      // x, y, z, width, height
      [0, 3.4, -110, 220, 26],
      [-40, 2.2, -85, 130, 20],
      [46, 2.8, -60, 110, 17],
      [0, 1.6, -135, 260, 30],
      [20, 4.2, -95, 90, 14],
    ]
    for (const [x, y, z, w, h] of hazeSpecs) {
      const mat = new THREE.SpriteMaterial({
        map: textures.glow,
        color: COLD_HAZE.clone(),
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.NormalBlending,
      })
      const sprite = new THREE.Sprite(mat)
      sprite.position.set(x, y, z)
      sprite.scale.set(w, h, 1)
      this.haze.push(sprite)
      this.hazeMats.push(mat)
      this.group.add(sprite)
    }

    // drifting ash after the blast
    this.ash = new Particles(140, textures, { blending: THREE.NormalBlending })
    this.ash.setGlobalAlpha(0.7)
    this.group.add(this.ash.points)
  }

  update(dt: number, t: number): void {
    const dust = dustLevel(t)
    const glow = glowLevel(t)
    const mix = fogColorMix(t)

    for (const m of this.hazeMats) {
      m.color.copy(COLD_HAZE).lerp(WARM_HAZE, mix)
      m.opacity = 0.34 + dust * 0.3 + glow * 0.08
    }

    // stars dim hard while the scene is bright — the blast is the only light
    ;(this.stars.material as THREE.PointsMaterial).opacity = 0.75 * (1 - glow * 0.95)

    // ash drifts down after t=32
    const rate = t > 32 ? dust * 26 : 0
    this.spawnAccum += rate * dt
    const rnd = mulberry32(Math.floor(t * 7) + 91)
    const v = new THREE.Vector3()
    while (this.spawnAccum >= 1) {
      this.spawnAccum -= 1
      v.set(-30 + rnd() * 60, 7 + rnd() * 16, -55 + rnd() * 55)
      this.ash.spawn({
        pos: v,
        vel: new THREE.Vector3((rnd() - 0.5) * 1.6, -0.7 - rnd() * 0.8, (rnd() - 0.5) * 1.6 + 0.4),
        life: 6 + rnd() * 5,
        size0: 0.5 + rnd() * 0.8,
        size1: 0.8 + rnd() * 0.9,
        tint: 0.16 + rnd() * 0.2,
        grav: 0.25,
        drag: 0.15,
      })
    }
    this.ash.update(dt)
  }

  onSeek(): void {
    this.ash.clear()
  }

  dispose(): void {
    this.stars.geometry.dispose()
    ;(this.stars.material as THREE.PointsMaterial).dispose()
    for (const m of this.hazeMats) m.dispose()
    this.ash.dispose()
  }
}
