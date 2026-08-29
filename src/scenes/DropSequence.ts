import * as THREE from 'three'
import { C, dustLevel, smooth } from '../core/Curves'
import { fbm1 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import { Particles } from '../explosion/Particles'

/**
 * Descent sequence atmosphere: high cloud layers the payload punches
 * through, and wind-blown dust particles streaming past the camera.
 */
export class DropSequence {
  readonly group = new THREE.Group()
  readonly wind: Particles

  private clouds: THREE.Sprite[]
  private cloudMats: THREE.SpriteMaterial[]
  private spawnAccum = 0

  constructor(textures: GeneratedTextures) {
    // thin cloud banks
    this.clouds = []
    this.cloudMats = []
    const specs: Array<[number, number, number, number, number]> = [
      [-18, 11, -16, 42, 9],
      [14, 13.5, -8, 38, 8],
      [30, 10, -30, 52, 10],
      [-40, 14.5, -42, 46, 8],
      [8, 9.5, -52, 60, 10],
    ]
    for (const [x, y, z, w, h] of specs) {
      const mat = new THREE.SpriteMaterial({
        map: textures.puff,
        color: 0x131a20,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        fog: false,
      })
      const s = new THREE.Sprite(mat)
      s.position.set(x, y, z)
      s.scale.set(w, h, 1)
      this.group.add(s)
      this.clouds.push(s)
      this.cloudMats.push(mat)
    }

    this.wind = new Particles(160, textures, { blending: THREE.AdditiveBlending })
    this.wind.setGlobalAlpha(0.35)
    this.group.add(this.wind.points)
  }

  get pointsCount(): number {
    return this.wind.count
  }

  update(dt: number, t: number): void {
    const dust = dustLevel(t)
    const descent = t > C.DESCENT && t < C.FLASH
    const windSpeed = descent ? 3 + (t - C.DESCENT) * 1.1 : dust > 0.02 ? 2.5 + dust * 6 : 0.4

    for (const [i, cloud] of this.clouds.entries()) {
      cloud.position.x += windSpeed * 0.35 * dt * (i % 2 === 0 ? 1 : -0.7)
      if (cloud.position.x > 80) cloud.position.x = -80
      if (cloud.position.x < -80) cloud.position.x = 80
      this.cloudMats[i].opacity = 0.14 + dust * 0.2
    }

    const rate = descent ? 10 + (t - C.DESCENT) * 6 : dust * 30
    this.spawnAccum += rate * dt
    const v = new THREE.Vector3()
    while (this.spawnAccum >= 1) {
      this.spawnAccum -= 1
      v.set(
        -20 + fbm1(t * 3 + 7) * 40,
        1 + fbm1(t * 4 + 13) * 14,
        -30 + fbm1(t * 2.7 + 29) * 40,
      )
      this.wind.spawn({
        pos: v,
        vel: new THREE.Vector3(windSpeed * (1.6 + fbm1(t + 1)), 0.4, windSpeed * 0.4),
        life: 1.1 + fbm1(t * 5) * 1.6,
        size0: 0.5,
        size1: 1.4,
        tint: 0.5,
        grav: 0,
        drag: 0.15,
      })
    }
    this.wind.update(dt)
    void smooth
  }

  onSeek(): void {
    this.wind.clear()
  }

  dispose(): void {
    this.wind.dispose()
    for (const m of this.cloudMats) m.dispose()
  }
}
