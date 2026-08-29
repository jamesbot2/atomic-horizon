import * as THREE from 'three'
import { C, clamp01, smooth } from './Curves'
import { fbm1 } from './Noise'

interface Shot {
  pos: THREE.Vector3
  look: THREE.Vector3
  fov: number
  shake: number
}

export interface CameraContext {
  payload: THREE.Vector3
}

const V3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)
const tmp = new THREE.Vector3()

/**
 * Cinematic camera — every shot is a pure function of timeline time, then
 * smoothed with exponential damping. OrbitControls may override in the
 * final scene.
 */
export class CameraController {
  camera: THREE.PerspectiveCamera
  orbitActive = false

  private pos = new THREE.Vector3()
  private look = new THREE.Vector3()
  private fov = 56
  private inited = false

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera
  }

  /** Snap instantly to the current shot (used after seeks / restarts). */
  reset(t: number, ctx: CameraContext): void {
    const shot = this.shotAt(t, ctx)
    this.pos.copy(shot.pos)
    this.look.copy(shot.look)
    this.fov = shot.fov
    this.inited = false
  }

  update(dt: number, t: number, ctx: CameraContext): void {
    const shot = this.shotAt(t, ctx)

    const k = this.inited ? 1 - Math.exp(-dt * 2.6) : 1
    this.pos.lerp(shot.pos, k)
    this.look.lerp(shot.look, k)
    this.fov += (shot.fov - this.fov) * (1 - Math.exp(-dt * 3.2))
    this.inited = true

    // deterministic pseudo shake
    const sh = shot.shake
    this.camera.position
      .copy(this.pos)
      .add(
        tmp.set(
          (fbm1(t * 9.3 + 11) - 0.5) * sh,
          (fbm1(t * 8.1 + 47) - 0.5) * sh * 0.7,
          (fbm1(t * 7.4 + 93) - 0.5) * sh,
        ),
      )
    this.camera.lookAt(this.look)
    this.camera.rotation.z += (fbm1(t * 6.2) - 0.5) * sh * 0.35

    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov
      this.camera.updateProjectionMatrix()
    }
  }

  private shotAt(t: number, ctx: CameraContext): Shot {
    const p = ctx.payload

    // ---- APPROACH 0-8: high altitude, drifting wide shot ----
    if (t < C.RELEASE) {
      const u = t / C.RELEASE
      return {
        pos: V3(46 - u * 14, 24 - u * 5, 46 - u * 14),
        look: V3(0, 4, -70),
        fov: 58,
        shake: 0.06 + u * 0.02,
      }
    }

    // ---- RELEASE 8-13: near the platform, watching the payload drop ----
    if (t < C.DESCENT) {
      const u = (t - C.RELEASE) / (C.DESCENT - C.RELEASE)
      return {
        pos: V3(34 + u * 2, 19 - u * 3, 34 - u * 9),
        look: V3(p.x * 0.6, Math.max(4, p.y), p.z * 0.6 - 4),
        fov: 54,
        shake: 0.08,
      }
    }

    // ---- DESCENT 13-22: chase the payload ----
    if (t < C.FINAL_DESCENT) {
      const u = (t - C.DESCENT) / (C.FINAL_DESCENT - C.DESCENT)
      const off = tmp.set(6 - u * 3, -3 + u * 4.5, 10 - u * 2)
      return {
        pos: V3(p.x + off.x, Math.max(2, p.y + off.y), p.z + off.z),
        look: V3(p.x, p.y, p.z),
        fov: 55 + u * 5,
        shake: 0.1 + u * 0.25,
      }
    }

    // ---- FINAL DESCENT 22-27: pull away wide, city horizon ----
    if (t < C.FLASH) {
      const u = (t - C.FINAL_DESCENT) / (C.FLASH - C.FINAL_DESCENT)
      return {
        pos: V3(2 - 2 * u, 6 + u, 40 - 6 * u),
        look: V3(0, 3, 0),
        fov: 60 + u * 4,
        shake: 0.12 + u * 0.2,
      }
    }

    // ---- FLASH 27-30.5: far wide, heavy shake ----
    if (t < C.FIREBALL) {
      const u = (t - C.FLASH) / (C.FIREBALL - C.FLASH)
      return {
        pos: V3(0, 6, 42),
        look: V3(0, 5, 0),
        fov: 64 - u * 6,
        shake: 0.5 * (1 - u * 0.8),
      }
    }

    // ---- FIREBALL 30.5-36: slow push in ----
    if (t < C.SHOCKWAVE) {
      const u = (t - C.FIREBALL) / (C.SHOCKWAVE - C.FIREBALL)
      return {
        pos: V3(0, 6 - u * 1.5, 42 - u * 8),
        look: V3(0, 6 + u * 3, 0),
        fov: 58,
        shake: 0.22 * (1 - u),
      }
    }

    // ---- SHOCKWAVE 36-42: low wide angle ----
    if (t < C.COLUMN) {
      const u = (t - C.SHOCKWAVE) / (C.COLUMN - C.SHOCKWAVE)
      return {
        pos: V3(22 - u * 2, 2.5 + u * 0.5, 30 - u * 2),
        look: V3(0, 10 + u * 8, 0),
        fov: 55,
        shake: 0.18 * (1 - u) + 0.04,
      }
    }

    // ---- COLUMN 42-55: rising alongside the stem ----
    if (t < C.MUSHROOM) {
      const u = (t - C.COLUMN) / (C.MUSHROOM - C.COLUMN)
      return {
        pos: V3(20 + u * 6, 8 + u * 8, 34 - u * 4),
        look: V3(0, 20 + u * 8, 0),
        fov: 54,
        shake: 0.1 * (1 - u) + 0.03,
      }
    }

    // ---- MUSHROOM 55-95: slow wide orbit, whole cloud in frame ----
    if (t < C.FINAL) {
      const a = (t - C.MUSHROOM) * 0.04
      return {
        pos: V3(Math.cos(a) * 54, 14 + Math.sin(a * 0.7) * 3, Math.sin(a) * 54),
        look: V3(0, 28, 0),
        fov: 58,
        shake: 0.05,
      }
    }

    // ---- FINAL 95+: settle into the wide reference composition ----
    const u = clamp01((t - C.FINAL) / 10)
    return {
      pos: V3(0, 12, 64),
      look: V3(0, 26, 0),
      fov: 62,
      shake: 0.04 * smooth(1 - u) + 0.015,
    }
  }
}
