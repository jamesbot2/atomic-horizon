import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Renderer } from './Renderer'
import { TimelineController } from './TimelineController'
import { CameraController } from './CameraController'
import { generateTextures } from './Textures'
import {
  bloomCurve,
  dustLevel,
  exposureCurve,
  fogColorMix,
  fogDensity,
  flashCurve,
  C,
} from './Curves'
import { Ground } from '../environment/Ground'
import { City } from '../environment/City'
import { Atmosphere } from '../environment/Atmosphere'
import { ApproachScene } from '../scenes/ApproachScene'
import { DropSequence } from '../scenes/DropSequence'
import { DetonationSequence } from '../scenes/DetonationSequence'

export interface HudSnapshot {
  scene: string
  t: number
  fps: number
  pts: number
  w: number
  h: number
  paused: boolean
  speed: number
  duration: number
}

const COLD_FOG = new THREE.Color(0x04060a)
const WARM_FOG = new THREE.Color(0x2a150c)

/** Number keys 1-7 jump to the canonical scenes (per project spec). */
const SCENE_TIMES = [0, C.RELEASE, C.DESCENT, C.FLASH, C.FIREBALL, C.MUSHROOM, C.FINAL]

export class SceneManager {
  readonly timeline = new TimelineController()
  onSnapshot: ((s: HudSnapshot) => void) | null = null

  /** Per-frame audio synchronization hook (t, running). */
  audioTick: ((t: number, running: boolean) => void) | null = null
  /** Called after every seek so audio one-shots reset their guards. */
  audioSeek: (() => void) | null = null

  private renderer: Renderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private cameraCtrl: CameraController
  private orbit: OrbitControls

  private ground: Ground
  private city: City
  private atmosphere: Atmosphere
  private approach: ApproachScene
  private drop: DropSequence
  private detonation: DetonationSequence

  private raf = 0
  private lastTime = performance.now()
  private frames = 0
  private fpsAccum = 0
  private fps = 60
  private disposed = false

  private fogColor = new THREE.Color()

  constructor(container: HTMLElement) {
    this.renderer = new Renderer(container)
    this.scene.fog = new THREE.FogExp2(0x04060a, 0.008)

    this.camera = new THREE.PerspectiveCamera(56, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 600)
    this.cameraCtrl = new CameraController(this.camera)

    this.orbit = new OrbitControls(this.camera, this.renderer.domElement)
    this.orbit.enableDamping = true
    this.orbit.dampingFactor = 0.08
    this.orbit.enablePan = false
    this.orbit.minDistance = 12
    this.orbit.maxDistance = 110
    this.orbit.rotateSpeed = 0.5
    this.orbit.enabled = false
    this.orbit.addEventListener('start', () => {
      this.cameraCtrl.orbitActive = true
    })

    const textures = generateTextures()
    this.ground = new Ground()
    this.city = new City()
    this.atmosphere = new Atmosphere(textures)
    this.approach = new ApproachScene(textures)
    this.drop = new DropSequence(textures)
    this.detonation = new DetonationSequence(textures)

    this.scene.add(
      this.ground.mesh,
      this.city.group,
      this.atmosphere.group,
      this.approach.group,
      this.drop.group,
      this.detonation.group,
    )

    this.cameraCtrl.reset(0, { payload: this.approach.payloadPos })
    // NOTE: the render loop is started explicitly via start().
  }

  /** Jump to an arbitrary timeline position (forward or backward). */
  seekTo(t: number): void {
    this.timeline.seek(t, true)
    this.handleSeek()
  }

  seekPhase(index: number): void {
    const i = Math.min(Math.max(index, 0), SCENE_TIMES.length - 1)
    this.seekTo(SCENE_TIMES[i])
  }

  restart(): void {
    this.timeline.reset()
    this.handleSeek()
  }

  togglePause(): boolean {
    return this.timeline.toggle()
  }

  private handleSeek(): void {
    this.approach.onSeek()
    this.drop.onSeek()
    this.detonation.onSeek()
    this.atmosphere.onSeek()
    this.audioSeek?.()
    this.cameraCtrl.orbitActive = false
    this.orbit.enabled = false
    this.cameraCtrl.reset(this.timeline.time, { payload: this.approach.payloadPos })
    this.emitSnapshot(true)
  }

  private loop = (now: number): void => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.loop)

    const rawDt = (now - this.lastTime) / 1000
    this.lastTime = now
    const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, 0.1) : 0
    const t = this.timeline.time

    this.timeline.update(dt)
    const tt = this.timeline.time
    this.audioTick?.(tt, this.timeline.running)

    // ---- update systems ----
    const ctx = { payload: this.approach.payloadPos }
    if (!this.cameraCtrl.orbitActive) this.cameraCtrl.update(dt, tt, ctx)
    else this.orbit.update()

    this.approach.update(dt, tt)
    this.drop.update(dt, tt)
    this.detonation.update(dt, tt, this.renderer.height, this.camera.position)

    // atmosphere state
    const dust = dustLevel(tt)
    this.fogColor.copy(COLD_FOG).lerp(WARM_FOG, fogColorMix(tt))
    const fog = this.scene.fog as THREE.FogExp2
    fog.color.copy(this.fogColor)
    fog.density = fogDensity(tt)
    this.atmosphere.update(dt, tt)
    this.ground.update(tt, this.fogColor, dust)
    this.city.update(tt, this.fogColor, dust)

    // postprocessing
    this.renderer.setBloom(bloomCurve(tt))
    this.renderer.setExposure(exposureCurve(tt))
    const flash = flashCurve(tt)
    this.renderer.setFilm(0.045 + flash * 0.03, 0.0035 + flash * 0.006, 0.55)

    // orbit controls active only in the final scene
    const finalActive = tt >= C.FINAL
    if (this.orbit.enabled !== finalActive) {
      this.orbit.enabled = finalActive
      if (finalActive) this.orbit.target.set(0, 18, 0)
    }

    this.renderer.render(this.scene, this.camera, dt)

    // fps + snapshot (HUD updates every frame for smooth countdown/overlays)
    this.frames++
    this.fpsAccum += rawDt
    if (this.fpsAccum >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsAccum)
      this.frames = 0
      this.fpsAccum = 0
    }
    this.emitSnapshot(false)

    void t
  }

  get pointsCount(): number {
    return this.approach.pointsCount + this.drop.pointsCount + this.detonation.pointsCount
  }

  private emitSnapshot(force: boolean): void {
    void force
    this.onSnapshot?.({
      scene: this.timeline.phase.label,
      t: this.timeline.time,
      fps: this.fps,
      pts: this.pointsCount,
      w: this.renderer.width,
      h: this.renderer.height,
      paused: !this.timeline.running,
      speed: this.timeline.speed,
      duration: this.timeline.duration,
    })
  }

  start(): void {
    this.lastTime = performance.now()
    this.raf = requestAnimationFrame(this.loop)
  }

  dispose(): void {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.orbit.dispose()
    this.ground.dispose()
    this.city.dispose()
    this.atmosphere.dispose()
    this.approach.dispose()
    this.drop.dispose()
    this.detonation.dispose()
    this.renderer.dispose()
  }
}
