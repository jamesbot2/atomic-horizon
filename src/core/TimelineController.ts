import { C } from './Curves'

export interface TimelinePhase {
  id: string
  label: string
  t0: number
}

export const PHASES: TimelinePhase[] = [
  { id: 'APPROACH', label: 'APPROACH', t0: 0 },
  { id: 'RELEASE', label: 'RELEASE', t0: C.RELEASE },
  { id: 'DESCENT', label: 'DESCENT', t0: C.DESCENT },
  { id: 'FINAL_DESCENT', label: 'FINAL DESCENT', t0: C.FINAL_DESCENT },
  { id: 'FLASH', label: 'FLASH', t0: C.FLASH },
  { id: 'FIREBALL', label: 'FIREBALL', t0: C.FIREBALL },
  { id: 'SHOCKWAVE', label: 'SHOCKWAVE', t0: C.SHOCKWAVE },
  { id: 'COLUMN', label: 'COLUMN', t0: C.COLUMN },
  { id: 'MUSHROOM', label: 'MUSHROOM', t0: C.MUSHROOM },
  { id: 'FINAL', label: 'FINAL', t0: C.FINAL },
]

export interface TimelineEvent {
  time: number
  text: string
}

/** Fictional event feed — cinematic log lines only. */
const EVENTS: TimelineEvent[] = [
  { time: 0.0, text: 'SYSTEM ONLINE' },
  { time: 0.8, text: 'SCENE: APPROACH' },
  { time: 2.4, text: 'TRACKING: ACTIVE' },
  { time: 4.2, text: 'SIGNAL: NOMINAL' },
  { time: 8.0, text: 'PAYLOAD RELEASED' },
  { time: 8.6, text: 'TRACKING OBJECT' },
  { time: 13.0, text: 'TRAJECTORY LOCKED' },
  { time: 18.0, text: 'ALTITUDE: LOWER BAND' },
  { time: 22.0, text: 'DISTANCE CLOSING' },
  { time: 25.0, text: 'CORE READY' },
  { time: 26.0, text: 'SIGNAL STABLE' },
  { time: 26.4, text: 'FINAL SEQUENCE' },
  { time: 26.55, text: 'DETONATION IMMINENT' },
  { time: 27.0, text: 'DETONATION' },
  { time: 30.5, text: 'FIREBALL FORMING' },
  { time: 36.0, text: 'SHOCKWAVE PROPAGATING' },
  { time: 42.0, text: 'COLUMN FORMATION' },
  { time: 55.0, text: 'MUSHROOM CLOUD EVOLVING' },
  { time: 78.0, text: 'ATMOSPHERE: DUST SETTLING' },
  { time: 95.0, text: 'SEQUENCE COMPLETE' },
  { time: 110.0, text: 'MONITORING' },
]

/**
 * Deterministic cinematic timeline. Every visual system derives its state
 * purely from `time`, so pause freezes everything and seek always replays
 * identically.
 */
export class TimelineController {
  /** Current timeline position in seconds (deterministic source of truth). */
  time = 0
  running = true
  /** Playback speed multiplier — affects timeline only, not seek targets. */
  speed = 1
  /** Total simulation duration in seconds. */
  readonly duration = 120

  onEvent: ((e: TimelineEvent) => void) | null = null
  onSeek: (() => void) | null = null

  private fired = new Set<number>()

  setSpeed(v: number): void {
    this.speed = Math.min(4, Math.max(0.1, v))
  }

  update(dt: number): void {
    if (!this.running) return
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0
    this.time = Math.min(this.time + safeDt * this.speed, this.duration)
    for (let i = 0; i < EVENTS.length; i++) {
      const e = EVENTS[i]
      if (!this.fired.has(i) && e.time <= this.time) {
        this.fired.add(i)
        this.onEvent?.(e)
      }
    }
  }

  pause(): void {
    this.running = false
  }

  resume(): void {
    this.running = true
  }

  toggle(): boolean {
    this.running = !this.running
    return this.running
  }

  seek(t: number, fireEvents = true): void {
    this.time = Math.min(Math.max(t, 0), this.duration)
    this.fired.clear()
    if (fireEvents) {
      for (let i = 0; i < EVENTS.length; i++) {
        if (EVENTS[i].time <= this.time) {
          this.fired.add(i)
          this.onEvent?.(EVENTS[i])
        }
      }
    }
    this.onSeek?.()
  }

  reset(): void {
    this.time = 0
    this.running = true
    this.fired.clear()
    this.onSeek?.()
    for (let i = 0; i < EVENTS.length; i++) {
      if (EVENTS[i].time <= 0) {
        this.fired.add(i)
        this.onEvent?.(EVENTS[i])
      }
    }
  }

  get phaseIndex(): number {
    let idx = 0
    for (let i = 0; i < PHASES.length; i++) {
      if (this.time >= PHASES[i].t0) idx = i
    }
    return idx
  }

  get phase(): TimelinePhase {
    return PHASES[this.phaseIndex]
  }

  /** Seconds since the current phase started. */
  get local(): number {
    return this.time - this.phase.t0
  }
}
