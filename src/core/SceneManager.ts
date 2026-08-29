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
  glowLevel,
  smooth,
  C,
} from './Curves'
import { TimeOfDayController } from '../environment/TimeOfDayController'
import { SkySystem } from '../environment/SkySystem'
import { LightingSystem } from '../environment/LightingSystem'
import { Ground, type TerrainTextures } from '../environment/Ground'
import { City } from '../environment/City'
import { Atmosphere } from '../environment/Atmosphere'
import { ApproachScene } from '../scenes/ApproachScene'
import { DropSequence } from '../scenes/DropSequence'
import { DetonationSequence } from '../scenes/DetonationSequence'

export interface LoadedAssets {
  aircraftModel: THREE.Object3D | null
  payloadModel: THREE.Object3D | null
  heroesModel: THREE.Object3D | null
  terrain: TerrainTextures | null
  windowAlbedo: THREE.Texture | null
  windowEmissive: THREE.Texture | null
  panelTexture: THREE.Texture | null
}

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

const SCENE_TIMES = [0, C.RELEASE, C.DESCENT, C.FLASH, C.FIREBALL, C.MUSHROOM, C.FINAL]

const WARM_FOG = new THREE.Color(0x2a150c)

export class SceneManager {
  readonly timeline = new TimelineController()
  readonly tod = new TimeOfDayController()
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

  private sky: SkySystem
  private lighting: LightingSystem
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

  constructor(container: HTMLElement, assets: LoadedAssets) {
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

    // environment: sky + sun lighting + terrain + city + atmosphere
    this.sky = new SkySystem(textures)
    this.lighting = new LightingSystem(this.sky)
    this.ground = new Ground(assets.terrain)
    this.city = new City(assets.heroesModel, assets.windowAlbedo, assets.windowEmissive)
    this.atmosphere = new Atmosphere(textures)

    // cinematic sequences
    this.approach = new ApproachScene(textures, assets.aircraftModel, assets.payloadModel)
    this.drop = new DropSequence(textures)
    this.detonation = new DetonationSequence(textures)

    this.scene.add(
      this.sky.group,
      this.lighting.sunLight,
      this.lighting.sunLight.target,
      this.lighting.hemi,
      this.ground.mesh,
      this.city.group,
      this.atmosphere.group,
      this.approach.group,
      this.drop.group,
      this.detonation.group,
    )

    this.lighting.registerShadowTargets(this.approach.group, this.city.group, this.ground.mesh)
    this.ground.mesh.receiveShadow = true

    this.cameraCtrl.reset(0, { payload: this.approach.payloadPos })
    // NOTE: the render loop is started explicitly via start().
  }

  /** Applies the aircraft panel normal texture once it finishes loading. */
  setPanelTexture(tex: THREE.Texture | null): void {
    this.approach.applyPanelTexture(tex)
  }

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
    this.detonation.update(dt, tt, this.renderer.height, this.camera.position, this.tod.daylightFactor)

    // ---- environment (time-of-day driven) ----
    const dust = dustLevel(tt)
    const glow = glowLevel(tt)
    const fogMix = fogColorMix(tt)
    this.fogColor
      .copy(this.tod.skyHorizon)
      .multiplyScalar(0.55 + this.tod.nightFactor * 0.15)
      .lerp(WARM_FOG, fogMix)
    const fog = this.scene.fog as THREE.FogExp2
    fog.color.copy(this.fogColor)
    fog.density = this.tod.fogDensity + dust * 0.012

    this.sky.update(this.tod, glow)
    this.lighting.update(this.tod, this.sky, glow)
    this.atmosphere.update(dt, tt, this.tod)
    this.ground.update(tt, this.fogColor, dust, this.tod, this.sky.getSunDirection())
    this.city.update(tt, this.fogColor, dust, this.tod)

    // ---- postprocessing: environment exposure (camera-style: day stops
    // down, night opens up) x detonation response (flash dominates then
    // recovers) ----
    const detLight = smooth((tt - 27) / 6)
    const detBase = THREE.MathUtils.lerp(1.0, 1.08, detLight)
    const exposureBase = this.tod.envExposure * detBase
    // bloom threshold in linear space: the daylight sky must never bloom;
    // only the fireball core, sun disc and emissive surfaces pass at day
    const bloomThr = 0.16 + this.tod.daylightFactor * 1.9 + (this.tod.sunriseFactor + this.tod.sunsetFactor) * 0.25
    this.renderer.setBloom(
      bloomCurve(tt) * (0.65 + this.tod.nightFactor * 0.3) * (1 - this.tod.daylightFactor * 0.4),
      bloomThr,
    )
    this.renderer.setExposure(Math.max(0.4, exposureBase * exposureCurve(tt)))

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
    this.sky.dispose()
    this.lighting.dispose()
    this.ground.dispose()
    this.city.dispose()
    this.atmosphere.dispose()
    this.approach.dispose()
    this.drop.dispose()
    this.detonation.dispose()
    this.renderer.dispose()
  }
}
