import * as THREE from 'three'
import { C, easeIn, smooth } from '../core/Curves'
import { fbm1 } from '../core/Noise'
import type { GeneratedTextures } from '../core/Textures'
import { Particles } from '../explosion/Particles'

/**
 * Abstract delivery platform + generic fictional payload.
 * Deliberately NOT a realistic aircraft or weapon — a dark silhouette
 * of boxes with blinking nav lights, and a capsule-shaped object.
 */
export class ApproachScene {
  readonly group = new THREE.Group()
  readonly streaks: Particles

  payloadPos = new THREE.Vector3()
  payloadVisible = true

  private platform: THREE.Group
  private payload: THREE.Group
  private navLights: THREE.Sprite[]
  private navMats: THREE.SpriteMaterial[]

  private readonly P0 = new THREE.Vector3(38, 20, 30)
  private readonly P1 = new THREE.Vector3(-6, 19, 22)
  private readonly P2 = new THREE.Vector3(-60, 18, 8)

  private spawnAccum = 0

  constructor(textures: GeneratedTextures) {
    // platform silhouette
    this.platform = new THREE.Group()
    const dark = new THREE.MeshBasicMaterial({ color: 0x0a0d10 })
    const box = (w: number, h: number, d: number, x: number, y: number, z: number): void => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), dark)
      m.position.set(x, y, z)
      this.platform.add(m)
    }
    box(7, 1.1, 1.5, 0, 0.6, 0) // fuselage
    box(9.5, 0.22, 2.2, 0, 0.45, 0) // wing
    box(1.2, 2.6, 1.1, -3.2, 1.6, 0) // tail fin
    box(2.4, 0.4, 0.7, -3.4, 0.2, 0) // tail plane
    box(0.9, 0.9, 0.9, -2.2, 0.9, 0) // engine block

    // nav lights
    this.navLights = []
    this.navMats = []
    const lightSpecs: Array<[number, number, number, number]> = [
      // x, y, z, color
      [3.6, 0.5, 0, 0xff5040],
      [-3.8, 0.5, 0, 0x40ff70],
      [0, 1.3, 0, 0xffb040],
    ]
    for (const [x, y, z, color] of lightSpecs) {
      const mat = new THREE.SpriteMaterial({
        map: textures.glow,
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const s = new THREE.Sprite(mat)
      s.position.set(x, y, z)
      s.scale.setScalar(0.55)
      this.platform.add(s)
      this.navLights.push(s)
      this.navMats.push(mat)
    }

    // payload (generic capsule + fins)
    this.payload = new THREE.Group()
    const bodyMat = new THREE.MeshBasicMaterial({ color: 0x14181c })
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.5, 12), bodyMat)
    body.position.y = -0.75
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 12), bodyMat)
    nose.position.y = 0.2
    const finMat = new THREE.MeshBasicMaterial({ color: 0x1d232a })
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.4), finMat)
      fin.position.set(Math.cos((i * Math.PI) / 2) * 0.24, -1.1, Math.sin((i * Math.PI) / 2) * 0.24)
      this.payload.add(fin)
    }
    this.payload.add(body, nose)
    this.payload.visible = false

    this.streaks = new Particles(240, textures, { blending: THREE.AdditiveBlending })
    this.streaks.setGlobalAlpha(0.6)

    this.group.add(this.platform, this.payload, this.streaks.points)
  }

  get pointsCount(): number {
    return this.streaks.count
  }

  update(dt: number, t: number): void {
    // platform path: approach -> release -> exit
    if (t < C.RELEASE) {
      const u = t / C.RELEASE
      this.platform.position.lerpVectors(this.P0, this.P1, smooth(u))
    } else if (t < C.DESCENT) {
      const u = (t - C.RELEASE) / (C.DESCENT - C.RELEASE)
      this.platform.position.lerpVectors(this.P1, this.P2, smooth(u))
    }
    this.platform.position.y += Math.sin(t * 0.7) * 0.25
    this.platform.visible = t < C.DESCENT + 2
    for (const m of this.navMats) m.opacity = 0.5 + 0.5 * Math.sin(t * 3.1 + m.color.getHex())

    // payload lifecycle
    this.payloadVisible = t < C.FLASH
    this.payload.visible = this.payloadVisible

    if (t < C.RELEASE) {
      // attached under the platform
      this.payloadPos.copy(this.platform.position).add(new THREE.Vector3(0, -1.9, 0))
      this.payload.position.copy(this.payloadPos)
      this.payload.rotation.set(0, 0, 0)
    } else if (t < C.DESCENT) {
      // separation: slow initial drop with forward momentum
      const u = (t - C.RELEASE) / (C.DESCENT - C.RELEASE)
      const x = this.platform.position.x + (0 - this.platform.position.x) * u * 0.5
      const y = this.platform.position.y - 1.9 - 1.6 * smooth(u)
      const z = this.platform.position.z - 6 * u
      this.payloadPos.set(x, y, z)
      this.payload.position.copy(this.payloadPos)
      this.payload.rotation.z += dt * 0.9
    } else if (t < C.FLASH) {
      // accelerating fall toward the city centre (fictional ease-in)
      const u = (t - C.DESCENT) / (C.FLASH - C.DESCENT)
      const e = easeIn(u)
      const x = (1 - e) * this.payloadPos.x
      const z = (1 - e) * this.payloadPos.z
      const y = 15.5 - 14.3 * e
      const sway = Math.sin(t * 1.3) * 0.4 * (1 - e)
      this.payloadPos.set(x + sway, Math.max(0.9, y), z)
      this.payload.position.copy(this.payloadPos)
      this.payload.rotation.z += dt * 1.6
      this.payload.rotation.x += dt * 0.35

      // motion streaks while falling
      const speed = 0.4 + u * 2.6
      const rate = 8 + 40 * u
      this.spawnAccum += rate * dt
      const v = new THREE.Vector3()
      while (this.spawnAccum >= 1) {
        this.spawnAccum -= 1
        v.set(
          this.payloadPos.x + (fbm1(t * 9 + 3) - 0.5) * 1.2,
          this.payloadPos.y + 0.4 + (fbm1(t * 8 + 17) - 0.5) * 1.4,
          this.payloadPos.z + (fbm1(t * 7 + 41) - 0.5) * 1.2,
        )
        this.streaks.spawn({
          pos: v,
          vel: new THREE.Vector3((fbm1(t * 6 + 5) - 0.5) * 5, 7 + speed * 6, (fbm1(t * 5 + 9) - 0.5) * 5),
          life: 0.16 + 0.14 * (1 - u),
          size0: 0.5,
          size1: 0.12,
          tint: 0.9,
          grav: 0,
          drag: 0.2,
        })
      }
      void speed
    }
    this.streaks.update(dt)

    // platform bank
    this.platform.rotation.z = Math.sin(t * 0.35) * 0.06
    this.platform.rotation.y = -0.12
  }

  onSeek(): void {
    this.streaks.clear()
  }

  dispose(): void {
    this.streaks.dispose()
    for (const m of this.navMats) m.dispose()
    this.platform.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose()
    })
    this.payload.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose()
    })
  }
}
