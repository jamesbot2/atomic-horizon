import './styles/main.css'
import { SceneManager } from './core/SceneManager'
import { HUD } from './ui/HUD'
import { Controls } from './ui/Controls'
import { TimelineUI, formatTimelineTime } from './ui/TimelineUI'
import { AudioManager } from './core/AudioManager'

const container = document.getElementById('viewport') as HTMLElement
const sceneManager = new SceneManager(container)
const hud = new HUD(sceneManager.timeline)
const audio = new AudioManager()

const timelineUI = new TimelineUI(
  sceneManager.timeline,
  (t) => {
    sceneManager.seekTo(t)
  },
  () => unlockAudio(),
)

sceneManager.onSnapshot = (s) => {
  hud.update(s)
  timelineUI.update(s)
}

/* ---------------- audio wiring ---------------- */

function unlockAudio(): void {
  if (audio.unlock()) {
    hud.feedText('AUDIO ENGINE ONLINE — WEBAUDIO')
  }
}

audio.onStateChange = () => {
  hud.setAudio(audio.unlocked, audio.muted, audio.volume)
}

sceneManager.audioTick = (t, running) => audio.update(t, running)
sceneManager.audioSeek = () => audio.resetPlaythrough()

// first user gesture anywhere unlocks audio (autoplay policy)
window.addEventListener('pointerdown', () => unlockAudio(), { passive: true })

/* ---------------- controls ---------------- */

new Controls({
  unlock: () => unlockAudio(),
  pauseToggle: () => {
    sceneManager.togglePause()
  },
  restart: () => {
    sceneManager.restart()
    hud.clearFeed()
    hud.feedText('SIMULATION RESTARTED')
  },
  seekPhase: (index) => {
    sceneManager.seekPhase(index)
    hud.feedText(`SCENE JUMP -> ${index + 1}`)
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
    hud.feedText(muted ? 'AUDIO: MUTED' : 'AUDIO: UNMUTED')
  },
  volumeUp: () => {
    audio.volumeUp()
    hud.feedText(`MASTER VOLUME ${Math.round(audio.volume * 100)}%`)
  },
  volumeDown: () => {
    audio.volumeDown()
    hud.feedText(`MASTER VOLUME ${Math.round(audio.volume * 100)}%`)
  },
})

sceneManager.start()

hud.feedText('DETONATION TERMINAL v1.1.0 — FICTIONAL CINEMATIC SIMULATION')
hud.feedText('AUDIO SYSTEM LOCKED — PRESS ANY KEY TO ENABLE')
hud.setAudio(false, false, audio.volume)

/* ---------------- debug / verification handle ---------------- */

declare global {
  interface Window {
    __atomic?: {
      timeline: SceneManager['timeline']
      audio: AudioManager
      seekTo: (t: number) => void
    }
  }
}

window.__atomic = {
  timeline: sceneManager.timeline,
  audio,
  seekTo: (t) => sceneManager.seekTo(t),
}

void formatTimelineTime
