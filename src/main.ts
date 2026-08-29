import './styles/main.css'
import { SceneManager } from './core/SceneManager'
import { HUD } from './ui/HUD'
import { Controls } from './ui/Controls'
import { AudioManager } from './core/AudioManager'

const container = document.getElementById('viewport') as HTMLElement
const sceneManager = new SceneManager(container)
const hud = new HUD(sceneManager.timeline)
const audio = new AudioManager()

sceneManager.onSnapshot = (s) => hud.update(s)

new Controls({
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
    hud.feedText(muted ? 'AUDIO: MUTED' : 'AUDIO: UNMUTED (STUB)')
  },
})

sceneManager.start()

hud.feedText(audio.init())
hud.feedText('DETONATION TERMINAL v1.0.0 — FICTIONAL CINEMATIC SIMULATION')
