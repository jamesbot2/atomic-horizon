import * as THREE from 'three'
import { dustLevel, glowLevel } from '../core/Curves'
import { mulberry32 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import { Particles } from '../explosion/Particles'
import type { TimeOfDayController } from './TimeOfDayController'

const WARM_HAZE = new THREE.Color(0x6e3a18)

/**
 * Horizon haze sprites + post-blast drifting ash. Haze color follows the
 * time of day (cold at night, bright near noon, warm at sunset) and is
 * thickened by detonation dust. Stars live in SkySystem.
 */
export class Atmosphere {
  readonly group = new THREE.Group()
  private haze: THREE.Sprite[]
  private hazeMats: THREE.SpriteMaterial[]
  private ash: Particles
  private spawnAccum = 0

  constructor(textures: GeneratedTextures) {
    this.haze = []
    this.hazeMats = []
    const hazeSpecs: Array<[number, number, number, number, number]> = [
      [0, 3.4, -110, 220, 26],
      [-40, 2.2, -85, 130, 20],
      [46, 2.8, -60, 110, 17],
      [0, 1.6, -135, 260, 30],
      [20, 4.2, -95, 90, 14],
    ]
    for (const [x, y, z, w, h] of hazeSpecs) {
      const mat = new THREE.SpriteMaterial({
        map: textures.glow,
        color: 0x1a232c,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        blending: THREE.NormalBlending,
        fog: false,
      })
      const sprite = new THREE.Sprite(mat)
      sprite.position.set(x, y, z)
      sprite.scale.set(w, h, 1)
      this.haze.push(sprite)
      this.hazeMats.push(mat)
      this.group.add(sprite)
    }

    this.ash = new Particles(140, textures, { blending: THREE.NormalBlending })
    this.ash.setGlobalAlpha(0.7)
    this.group.add(this.ash.points)
  }

  update(dt: number, t: number, tod: TimeOfDayController): void {
    const dust = dustLevel(t)
    const glow = glowLevel(t)

    for (const m of this.hazeMats) {
      // base haze from sky horizon color, warmed by dust/glow
      m.color.copy(tod.skyHorizon).lerp(WARM_HAZE, glow * 0.55 + dust * 0.4)
      m.opacity = 0.05 + dust * 0.16 + glow * 0.05 + tod.sunriseFactor * 0.04 + tod.sunsetFactor * 0.06
    }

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
    for (const m of this.hazeMats) m.dispose()
    this.ash.dispose()
  }
}
