import type { TimelineController } from '../core/TimelineController'
import type { HudSnapshot } from '../core/SceneManager'

export interface SceneJump {
  key: string
  label: string
  t: number
}

export const SCENE_JUMPS: SceneJump[] = [
  { key: '1', label: 'APPROACH', t: 0 },
  { key: '2', label: 'RELEASE', t: 8 },
  { key: '3', label: 'DESCENT', t: 13 },
  { key: '4', label: 'FLASH', t: 27 },
  { key: '5', label: 'FIREBALL', t: 30.5 },
  { key: '6', label: 'MUSHROOM', t: 55 },
  { key: '7', label: 'FINAL', t: 95 },
]

const SPEEDS = [0.25, 0.5, 1, 2]

function formatTime(t: number): string {
  const s = Math.max(0, t)
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  const cs = Math.floor((s % 1) * 100)
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
}

export function formatTimelineTime(t: number): string {
  return formatTime(t)
}

/**
 * Cinematic interactive timeline: phase jump chips, scrub track with phase
 * markers, time readout, playback speed selector and status. Scrubbing
 * pauses the timeline and resumes it afterwards.
 */
export class TimelineUI {
  private phasesEl: HTMLElement
  private currentEl: HTMLElement
  private totalEl: HTMLElement
  private phaseLabelEl: HTMLElement
  private trackEl: HTMLElement
  private fillEl: HTMLElement
  private handleEl: HTMLElement
  private speedEl: HTMLElement
  private statusEl: HTMLElement

  private dragging = false
  private wasRunning = false
  private lastRendered = -1
  private lastPaused = false

  constructor(
    private timeline: TimelineController,
    private onJump: (t: number) => void,
    private onGesture: () => void,
  ) {
    this.phasesEl = document.getElementById('tl-phases') as HTMLElement
    this.currentEl = document.getElementById('tl-current') as HTMLElement
    this.totalEl = document.getElementById('tl-total') as HTMLElement
    this.phaseLabelEl = document.getElementById('tl-phase-label') as HTMLElement
    this.trackEl = document.getElementById('tl-track') as HTMLElement
    this.fillEl = document.getElementById('tl-fill') as HTMLElement
    this.handleEl = document.getElementById('tl-handle') as HTMLElement
    this.speedEl = document.getElementById('tl-speed') as HTMLElement
    this.statusEl = document.getElementById('hud-status') as HTMLElement

    this.totalEl.textContent = formatTime(timeline.duration)

    this.buildPhaseChips()
    this.buildMarkers()
    this.buildSpeedButtons()

    this.trackEl.addEventListener('pointerdown', this.onTrackDown)
    this.trackEl.addEventListener('pointermove', this.onTrackMove)
    this.trackEl.addEventListener('pointerup', this.onTrackUp)
    this.trackEl.addEventListener('pointercancel', this.onTrackUp)
  }

  private buildPhaseChips(): void {
    this.phasesEl.innerHTML = ''
    for (const jump of SCENE_JUMPS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'tl-chip'
      btn.innerHTML = `<b>${jump.key}</b> ${jump.label}`
      btn.addEventListener('click', () => {
        this.onGesture()
        this.onJump(jump.t)
      })
      this.phasesEl.appendChild(btn)
    }
  }

  private buildMarkers(): void {
    const markersEl = document.getElementById('tl-markers') as HTMLElement
    const phases = [
      { label: 'APPROACH', t: 0 },
      { label: 'RELEASE', t: 8 },
      { label: 'DESCENT', t: 13 },
      { label: 'FINAL DESCENT', t: 22 },
      { label: 'FLASH', t: 27 },
      { label: 'FIREBALL', t: 30.5 },
      { label: 'SHOCKWAVE', t: 36 },
      { label: 'COLUMN', t: 42 },
      { label: 'MUSHROOM', t: 55 },
      { label: 'FINAL', t: 95 },
    ]
    for (const p of phases) {
      const m = document.createElement('div')
      m.className = 'tl-marker' + (p.t === 27 ? ' det' : '')
      m.style.left = `${(p.t / this.timeline.duration) * 100}%`
      m.title = `${p.label} @ ${formatTime(p.t)}`
      const tick = document.createElement('div')
      tick.className = 'tl-tick'
      const label = document.createElement('div')
      label.className = 'tl-marker-label'
      label.textContent = p.label
      m.append(tick, label)
      markersEl.appendChild(m)
    }
  }

  private buildSpeedButtons(): void {
    this.speedEl.innerHTML = ''
    for (const v of SPEEDS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'tl-speed-btn'
      btn.textContent = `${v}x`
      btn.addEventListener('click', () => {
        this.onGesture()
        this.timeline.setSpeed(v)
        try {
          localStorage.setItem('atomic-horizon-speed', String(v))
        } catch {
          /* ignore */
        }
        this.updateSpeedActive()
      })
      this.speedEl.appendChild(btn)
    }
    // restore persisted speed
    try {
      const saved = parseFloat(localStorage.getItem('atomic-horizon-speed') ?? '1')
      if (SPEEDS.includes(saved)) this.timeline.setSpeed(saved)
    } catch {
      /* ignore */
    }
    this.updateSpeedActive()
  }

  private updateSpeedActive(): void {
    const btns = this.speedEl.querySelectorAll('.tl-speed-btn')
    btns.forEach((b, i) => b.classList.toggle('active', SPEEDS[i] === this.timeline.speed))
  }

  /* ---------------- scrubbing ---------------- */

  private onTrackDown = (e: PointerEvent): void => {
    this.onGesture()
    this.dragging = true
    this.wasRunning = this.timeline.running
    if (this.wasRunning) this.timeline.pause()
    this.trackEl.setPointerCapture(e.pointerId)
    this.scrubFromEvent(e)
  }

  private onTrackMove = (e: PointerEvent): void => {
    if (!this.dragging) return
    this.scrubFromEvent(e)
  }

  private onTrackUp = (): void => {
    if (!this.dragging) return
    this.dragging = false
    if (this.wasRunning) this.timeline.resume()
  }

  private scrubFromEvent(e: PointerEvent): void {
    const rect = this.trackEl.getBoundingClientRect()
    if (rect.width <= 0) return
    const p = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
    const t = p * this.timeline.duration
    this.timeline.seek(t, false) // no event spam while scrubbing
    this.onJump(t)
  }

  /* ---------------- per-frame update ---------------- */

  update(s: HudSnapshot): void {
    const t = s.t
    const tChanged = Math.abs(t - this.lastRendered) > 0.02
    const pausedChanged = s.paused !== this.lastPaused
    if (!tChanged && !pausedChanged && !this.dragging) return
    this.lastRendered = t
    this.lastPaused = s.paused

    const pct = (t / this.timeline.duration) * 100
    this.fillEl.style.width = `${pct}%`
    this.handleEl.style.left = `${pct}%`
    this.currentEl.textContent = `T+ ${formatTime(t)}`
    this.phaseLabelEl.textContent = `PHASE: ${s.scene}`

    if (s.paused) {
      this.statusEl.textContent = 'PAUSED'
      this.statusEl.classList.add('st-paused')
    } else {
      this.statusEl.textContent = 'RUNNING'
      this.statusEl.classList.remove('st-paused')
    }
  }
}
