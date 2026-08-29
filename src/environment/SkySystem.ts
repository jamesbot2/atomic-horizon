import * as THREE from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { mulberry32 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import type { TimeOfDayController } from './TimeOfDayController'

const SUN_DIST = 400

/**
 * Procedural sky: three.js atmospheric Sky object driven by the sun
 * position, plus a visible sun disc and a star dome that fades with
 * daylight and with the detonation glow.
 */
export class SkySystem {
  readonly group = new THREE.Group()

  private sky: Sky
  private stars: THREE.Points
  private starMat: THREE.PointsMaterial
  private sunDisc: THREE.Sprite
  private sunMat: THREE.SpriteMaterial

  private sunDir = new THREE.Vector3()

  constructor(textures: GeneratedTextures) {
    this.sky = new Sky()
    this.sky.scale.setScalar(5000)
    this.sky.renderOrder = -10 // paint first, never over opaque scene content
    this.group.add(this.sky)
    const u = this.sky.material.uniforms
    u.turbidity.value = 7
    u.rayleigh.value = 1.15
    u.mieCoefficient.value = 0.002
    u.mieDirectionalG.value = 0.8

    // star dome
    const n = 800
    const rnd = mulberry32(4242)
    const pos = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const theta = rnd() * Math.PI * 2
      const phi = Math.acos(2 * rnd() - 1)
      const r = 400 + rnd() * 60
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      pos[i * 3 + 1] = Math.abs(r * Math.cos(phi)) + 4
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.starMat = new THREE.PointsMaterial({
      color: 0xcdd8e8,
      size: 2.1,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    })
    this.stars = new THREE.Points(starGeo, this.starMat)
    this.group.add(this.stars)

    // sun disc
    this.sunMat = new THREE.SpriteMaterial({
      map: textures.glow,
      color: 0xfff2d0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
    this.sunDisc = new THREE.Sprite(this.sunMat)
    this.sunDisc.scale.setScalar(90)
    this.group.add(this.sunDisc)
  }

  /** Sun direction in world space (also used by the directional light). */
  getSunDirection(): THREE.Vector3 {
    return this.sunDir
  }

  update(tod: TimeOfDayController, detonationGlow: number): void {
    const elev = tod.sunElevation
    const az = tod.sunAzimuth

    this.sunDir
      .set(Math.cos(elev) * Math.cos(az), Math.sin(elev), Math.cos(elev) * Math.sin(az))
      .normalize()

    const u = this.sky.material.uniforms
    u.sunPosition.value.copy(this.sunDir).multiplyScalar(SUN_DIST)

    // stars: night sky minus detonation dominance
    const starTarget = tod.nightFactor * 0.9 * (1 - detonationGlow * 0.95)
    this.starMat.opacity = starTarget

    // sun disc fades near the horizon and hides below it
    const visible = elev > -0.06
    this.sunDisc.visible = visible
    if (visible) {
      this.sunDisc.position.copy(this.sunDir).multiplyScalar(SUN_DIST)
      const edge = Math.min(1, Math.max(0, (elev + 0.06) / 0.2))
      this.sunMat.opacity = edge * 0.85 * (1 - detonationGlow * 0.6)
      this.sunMat.color.copy(tod.sunColor)
      const s = 70 + (1 - edge) * 70
      this.sunDisc.scale.setScalar(s)
    }
  }

  dispose(): void {
    this.sky.geometry.dispose()
    ;(this.sky.material as THREE.Material).dispose()
    this.stars.geometry.dispose()
    this.starMat.dispose()
    this.sunMat.dispose()
  }
}
