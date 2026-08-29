import * as THREE from 'three'
import type { TimeOfDayController } from './TimeOfDayController'
import type { SkySystem } from './SkySystem'

/**
 * Environment lighting: directional sun (with soft shadows), hemisphere
 * sky bounce. The detonation light is a SEPARATE system — the sun must
 * never drive the explosion.
 */
export class LightingSystem {
  readonly sunLight: THREE.DirectionalLight
  readonly hemi: THREE.HemisphereLight

  private shadowTargets: THREE.Object3D[] = []

  constructor(sky: SkySystem) {
    this.sunLight = new THREE.DirectionalLight(0xffffff, 0)
    this.sunLight.castShadow = true
    this.sunLight.shadow.mapSize.set(2048, 2048)
    this.sunLight.shadow.camera.left = -80
    this.sunLight.shadow.camera.right = 80
    this.sunLight.shadow.camera.top = 80
    this.sunLight.shadow.camera.bottom = -80
    this.sunLight.shadow.camera.near = 1
    this.sunLight.shadow.camera.far = 600
    this.sunLight.shadow.bias = -0.0004
    this.sunLight.shadow.normalBias = 0.02
    this.sunLight.position.copy(sky.getSunDirection()).multiplyScalar(300)
    this.sunLight.target.position.set(0, 0, -20)

    this.hemi = new THREE.HemisphereLight(0x0a1420, 0x020408, 0)
  }

  /** Register objects that should receive/cast sun shadows. */
  registerShadowTargets(...objects: THREE.Object3D[]): void {
    for (const o of objects) {
      o.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.castShadow = true
          c.receiveShadow = true
        }
      })
      this.shadowTargets.push(o)
    }
  }

  update(tod: TimeOfDayController, sky: SkySystem, detonationGlow: number): void {
    const dir = sky.getSunDirection()
    this.sunLight.position.copy(dir).multiplyScalar(300)
    this.sunLight.target.position.set(0, 0, -20)
    this.sunLight.target.updateMatrixWorld()

    this.sunLight.color.copy(tod.sunColor)
    // sun contribution fades with detonation dominance (cinematic choice)
    this.sunLight.intensity = tod.sunIntensity * (1 - detonationGlow * 0.45)
    this.sunLight.castShadow = tod.sunElevation > 0.05 && detonationGlow < 0.6

    this.hemi.color.copy(tod.skyZenith).lerp(new THREE.Color(0xffffff), 0.15)
    this.hemi.groundColor.copy(tod.ambientColor).multiplyScalar(0.6)
    // subtle sky bounce: day ~0.30, twilight warm, night minimal
    this.hemi.intensity = 0.08 + tod.daylightFactor * 0.22 + (tod.sunriseFactor + tod.sunsetFactor) * 0.1 + tod.nightFactor * 0.03
  }

  dispose(): void {
    this.sunLight.dispose()
    this.hemi.dispose()
  }
}
