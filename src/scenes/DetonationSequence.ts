import * as THREE from 'three'
import { Fireball } from '../explosion/Fireball'
import { Shockwave } from '../explosion/Shockwave'
import { MushroomCloud } from '../explosion/MushroomCloud'
import { GroundDust } from '../explosion/GroundDust'
import type { GeneratedTextures } from '../core/Textures'

/** Composition root for the detonation visual systems. */
export class DetonationSequence {
  readonly group = new THREE.Group()

  private fireball: Fireball
  private shockwave: Shockwave
  private cloud: MushroomCloud
  private dust: GroundDust

  constructor(textures: GeneratedTextures) {
    this.fireball = new Fireball(textures)
    this.shockwave = new Shockwave(textures)
    this.cloud = new MushroomCloud(textures)
    this.dust = new GroundDust(textures)

    this.group.add(this.fireball.group, this.shockwave.group, this.cloud.group, this.dust.points)
  }

  get pointsCount(): number {
    return this.fireball.pointsCount + this.shockwave.pointsCount + this.cloud.pointsCount
  }

  update(dt: number, t: number, viewH: number, cameraPos: THREE.Vector3, dayFactor = 0): void {
    this.fireball.update(dt, t, dayFactor)
    this.shockwave.update(dt, t)
    this.cloud.update(dt, t, viewH, cameraPos, dayFactor)
    this.dust.update(t, viewH)
  }

  onSeek(): void {
    this.fireball.onSeek()
    this.shockwave.onSeek()
    this.cloud.onSeek()
  }

  dispose(): void {
    this.fireball.dispose()
    this.shockwave.dispose()
    this.cloud.dispose()
    this.dust.dispose()
  }
}
