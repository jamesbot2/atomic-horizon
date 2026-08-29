import { fbm1 } from '../core/Noise'
import { flashCurve, smooth } from '../core/Curves'
import type { TimelineController, TimelineEvent } from '../core/TimelineController'
import type { HudSnapshot } from '../core/SceneManager'

/**
 * DOM terminal HUD — diagnostics, telemetry, event feed, countdown,
 * announcements, flash overlay, letterbox.
 */
export class HUD {
  private els: Record<string, HTMLElement>
  private feedEl: HTMLElement
  private announceEl: HTMLElement
  private flashEl: HTMLElement
  private darkEl: HTMLElement
  private letterTop: HTMLElement
  private letterBottom: HTMLElement

  constructor(timeline: TimelineController) {
    const ids = [
      'alt-line', 'conv-bar', 'dist-val', 'countdown', 'hud-scene', 'hud-t',
      'hud-fps', 'hud-pts', 'hud-res', 'hud-audio', 'hud-vol',
    ]
    this.els = {}
    for (const id of ids) this.els[id] = document.getElementById(id) as HTMLElement
    this.feedEl = document.getElementById('feed') as HTMLElement
    this.announceEl = document.getElementById('announce') as HTMLElement
    this.flashEl = document.getElementById('flash-overlay') as HTMLElement
    this.darkEl = document.getElementById('dark-overlay') as HTMLElement
    this.letterTop = document.querySelector('.letterbox-top') as HTMLElement
    this.letterBottom = document.querySelector('.letterbox-bottom') as HTMLElement

    timeline.onEvent = (e) => this.feed(e)
  }

  feed(e: TimelineEvent): void {
    const line = document.createElement('div')
    line.className = 'feed-line'
    line.textContent = `[T+${e.time.toFixed(1).padStart(6, '0')}] ${e.text}`
    this.feedEl.prepend(line)
    while (this.feedEl.children.length > 7) this.feedEl.lastElementChild?.remove()
  }

  feedText(text: string): void {
    const line = document.createElement('div')
    line.className = 'feed-line'
    line.textContent = text
    this.feedEl.prepend(line)
    while (this.feedEl.children.length > 7) this.feedEl.lastElementChild?.remove()
  }

  clearFeed(): void {
    this.feedEl.innerHTML = ''
  }

  update(s: HudSnapshot): void {
    const t = s.t

    this.els['hud-scene'].textContent = s.scene
    this.els['hud-t'].textContent = t.toFixed(2)
    this.els['hud-fps'].textContent = String(s.fps)
    this.els['hud-pts'].textContent = s.pts >= 1000 ? `${(s.pts / 1000).toFixed(1)}k` : String(s.pts)
    this.els['hud-res'].textContent = `${s.w}x${s.h}`

    // playback status is rendered by the TimelineUI bottom bar

    // animated diagnostics (fictional values)
    const filled = Math.max(0, Math.min(10, Math.round(5 + 4 * Math.sin(t * 2.7) + 2 * fbm1(t * 3))))
    this.els['conv-bar'].textContent = '█'.repeat(filled) + '░'.repeat(10 - filled)
    this.els['dist-val'].textContent = (0.3 + 0.5 * fbm1(t * 1.3)).toFixed(2)

    if (t < 13) {
      const alt = Math.min(10, Math.max(0, Math.round(10 - (t / 13) * 10)))
      this.els['alt-line'].textContent = '█'.repeat(alt) + '░'.repeat(10 - alt)
    } else {
      this.els['alt-line'].textContent = 'TRACKING'
    }

    // countdown
    const cd = this.els['countdown']
    if (t >= 24 && t < 27) {
      cd.textContent = `T-${(27 - t).toFixed(2)}`
      cd.classList.toggle('blink', t > 26)
    } else if (t >= 27 && t < 30) {
      cd.textContent = `T+${(t - 27).toFixed(2)}`
      cd.classList.remove('blink')
    } else {
      cd.textContent = '---'
      cd.classList.remove('blink')
    }

    // announcements
    if (t >= 26.4 && t < 27) this.announce('DETONATION IMMINENT', true)
    else if (t >= 27 && t < 29.5) this.announce('DETONATION', false)
    else if (t >= 95 && t < 98) this.announce('SEQUENCE COMPLETE', false)
    else this.announce(null, false)

    // screen overlays
    const flash = flashCurve(t)
    this.flashEl.style.opacity = String(Math.min(1, flash))
    // dark frame right before the flash
    const dark = t >= 26.4 && t < 27 ? smooth((t - 26.4) / 0.6) * 0.55 : 0
    this.darkEl.style.opacity = String(dark)

    // letterbox during the detonation act
    let lb = 0
    if (t >= 25 && t < 60) lb = smooth((t - 25) / 2.2) * 0.055
    else if (t >= 60 && t < 72) lb = (1 - smooth((t - 60) / 12)) * 0.055
    this.letterTop.style.height = `${lb * 100}vh`
    this.letterBottom.style.height = `${lb * 100}vh`
  }

  /** Playback state + audio indicator for the top-right telemetry. */
  setAudio(active: boolean, muted: boolean, volume: number): void {
    this.els['hud-audio'].textContent = !active ? 'LOCKED' : muted ? 'MUTED' : 'ACTIVE'
    this.els['hud-vol'].textContent = `${Math.round(volume * 100)}%`
  }

  private announce(text: string | null, blink: boolean): void {
    if (text === null) {
      this.announceEl.classList.remove('show', 'blink')
      this.announceEl.textContent = ''
      return
    }
    if (this.announceEl.textContent !== text) this.announceEl.textContent = text
    this.announceEl.classList.add('show')
    this.announceEl.classList.toggle('blink', blink)
  }
}
