import './styles/main.css'
import * as THREE from 'three'
import { SceneManager, type LoadedAssets } from './core/SceneManager'
import { AssetManager } from './core/AssetManager'
import { HUD } from './ui/HUD'
import { Controls } from './ui/Controls'
import { TimelineUI, formatTimelineTime } from './ui/TimelineUI'
import { TimeOfDayUI } from './ui/TimeOfDayUI'
import { AudioManager } from './core/AudioManager'

/* ---------------- terminal loading screen ---------------- */

const bootEl = document.getElementById('boot') as HTMLElement
const bootLinesEl = document.getElementById('boot-lines') as HTMLElement
const bootEnterEl = document.getElementById('boot-enter') as HTMLElement

function bootLine(name: string, pct: number): void {
  let el = bootLinesEl.querySelector<HTMLElement>(`[data-boot="${name}"]`)
  if (!el) {
    el = document.createElement('div')
    el.className = 'boot-line'
    el.dataset.boot = name
    el.innerHTML = `<span class="bl-name"></span><span class="bl-bar"></span><span class="bl-pct"></span>`
    bootLinesEl.appendChild(el)
  }
  el.querySelector<HTMLElement>('.bl-name')!.textContent = name
  const p = Math.max(0, Math.min(100, Math.round(pct)))
  el.querySelector<HTMLElement>('.bl-bar')!.textContent = '█'.repeat(Math.floor(p / 10)) + '░'.repeat(10 - Math.floor(p / 10))
  el.querySelector<HTMLElement>('.bl-pct')!.textContent = `${p}%`
}

/* ---------------- asset loading (critical path) ---------------- */

const assets = new AssetManager()

async function loadAll(): Promise<LoadedAssets> {
  bootLine('SHADERS', 20)
  bootLine('AIRCRAFT MODEL', 0)
  bootLine('PAYLOAD MODEL', 0)
  bootLine('CITY ASSETS', 0)
  bootLine('TERRAIN', 0)
  bootLine('AUDIO', 0)

  let models = null
  try {
    models = await assets.loadHeroModels()
    bootLine('AIRCRAFT MODEL', 100)
    bootLine('PAYLOAD MODEL', 100)
    bootLine('CITY ASSETS', 100)
  } catch (e) {
    console.error('hero model load failed — using procedural fallback', e)
    bootLine('AIRCRAFT MODEL', 100)
    bootLine('PAYLOAD MODEL', 100)
    bootLine('CITY ASSETS', 100)
  }

  let terrain = null
  try {
    terrain = await assets.loadTerrainTextures()
    bootLine('TERRAIN', 100)
  } catch (e) {
    console.error('terrain texture load failed — using flat shader', e)
    bootLine('TERRAIN', 100)
  }

  let windows = null
  try {
    windows = await assets.loadWindowTextures()
  } catch (e) {
    console.error('window texture load failed', e)
  }

  let panelTexture = null
  try {
    panelTexture = await assets.loadPanelTexture()
  } catch (e) {
    console.error('panel texture load failed', e)
  }

  bootLine('AUDIO', 100)
  return {
    aircraftModel: models?.aircraft ?? null,
    payloadModel: models?.payload ?? null,
    heroesModel: models?.heroes ?? null,
    terrain,
    windowAlbedo: windows?.albedo ?? null,
    windowEmissive: windows?.emissive ?? null,
    panelTexture,
  }
}

declare global {
  interface Window {
    __atomic?: {
      timeline: SceneManager['timeline']
      audio: AudioManager
      tod: SceneManager['tod']
      sm: SceneManager
      seekTo: (t: number) => void
    }
  }
}

/* ---------------- boot ---------------- */

const container = document.getElementById('viewport') as HTMLElement
let sceneManager: SceneManager | null = null
let hud: HUD | null = null
const audio = new AudioManager()

function unlockAudio(): void {
  if (audio.unlock()) {
    hud?.feedText('AUDIO ENGINE ONLINE — WEBAUDIO')
  }
}

void loadAll().then((loaded) => {
  sceneManager = new SceneManager(container, loaded)
  wireApp(sceneManager, loaded.panelTexture)
  bootLine('SYSTEM', 100)
  bootEnterEl.classList.remove('hidden')
  bootEnterEl.addEventListener(
    'click',
    () => {
      unlockAudio()
      bootEl.classList.add('hidden-boot')
      setTimeout(() => bootEl.remove(), 800)
      sceneManager?.start()
      hud?.feedText('SIMULATION ACTIVE')
    },
    { once: true },
  )
})

function wireApp(sceneManager: SceneManager, panelTexture: THREE.Texture | null): void {
  hud = new HUD(sceneManager.timeline)
  sceneManager.setPanelTexture(panelTexture)
  const timelineUI = new TimelineUI(
    sceneManager.timeline,
    (t) => {
      sceneManager.seekTo(t)
    },
    () => unlockAudio(),
  )
  const todUI = new TimeOfDayUI(sceneManager.tod, () => unlockAudio())

  sceneManager.onSnapshot = (s) => {
    hud!.update(s)
    timelineUI.update(s)
  }

  /* ---------------- audio wiring ---------------- */

  audio.onStateChange = () => {
    hud!.setAudio(audio.unlocked, audio.muted, audio.volume)
  }

  sceneManager.audioTick = (t, running) => audio.update(t, running)
  sceneManager.audioSeek = () => audio.resetPlaythrough()

  window.addEventListener('pointerdown', () => unlockAudio(), { passive: true })

  /* ---------------- controls ---------------- */

  new Controls({
    unlock: () => unlockAudio(),
    pauseToggle: () => {
      sceneManager.togglePause()
    },
    restart: () => {
      sceneManager.restart()
      hud!.clearFeed()
      hud!.feedText('SIMULATION RESTARTED')
    },
    seekPhase: (index) => {
      sceneManager.seekPhase(index)
      hud!.feedText(`SCENE JUMP -> ${index + 1}`)
    },
    toggleHud: () => {
      document.body.classList.toggle('hud-hidden')
    },
    fullscreen: () => {
      if (document.fullscreenElement) {
        void document.exitFullscreen()
      } else {
        void document.documentElement.requestFullscreen()
      }
    },
    toggleMute: () => {
      const muted = audio.toggleMute()
      hud!.feedText(muted ? 'AUDIO: MUTED' : 'AUDIO: UNMUTED')
    },
    volumeUp: () => {
      audio.volumeUp()
      hud!.feedText(`MASTER VOLUME ${Math.round(audio.volume * 100)}%`)
    },
    volumeDown: () => {
      audio.volumeDown()
      hud!.feedText(`MASTER VOLUME ${Math.round(audio.volume * 100)}%`)
    },
  })

  hud.feedText('DETONATION TERMINAL v2.0.0 — FICTIONAL CINEMATIC SIMULATION')
  hud.feedText('AUDIO SYSTEM LOCKED — PRESS ANY KEY TO ENABLE')
  hud.setAudio(false, false, audio.volume)
  todUI.render()

  /* ---------------- debug / verification handle ---------------- */

  window.__atomic = {
    timeline: sceneManager.timeline,
    audio,
    tod: sceneManager.tod,
    sm: sceneManager,
    seekTo: (t) => sceneManager.seekTo(t),
  }

  void formatTimelineTime
}
