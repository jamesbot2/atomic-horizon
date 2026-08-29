import * as THREE from 'three'
import { clamp01, smooth } from '../core/Curves'

/**
 * TIME OF DAY — independent from SIMULATION TIME.
 *
 * Represents the fictional local clock time (00:00–23:59) at which the
 * cinematic detonation takes place. Owns a simplified artistic solar
 * cycle: sun elevation/azimuth, daylight/twilight factors, sky and
 * horizon colors, sun light color/intensity. NOT an astronomical
 * simulation — believable lighting only.
 */
export class TimeOfDayController {
  /** Minutes since midnight: 0 = 00:00, 720 = 12:00, 1439 = 23:59. */
  private minutes = 1110 // default 18:30 (sunset)

  /** Fired on every time change (UI subscribes to re-render). */
  onChange: (() => void) | null = null

  // cached derived values
  sunElevation = 0
  sunAzimuth = 0
  daylightFactor = 0
  nightFactor = 1
  sunriseFactor = 0
  sunsetFactor = 0
  dayPhase = 'NIGHT'

  readonly skyZenith = new THREE.Color()
  readonly skyHorizon = new THREE.Color()
  readonly sunColor = new THREE.Color()
  readonly ambientColor = new THREE.Color()
  sunIntensity = 0

  constructor() {
    try {
      const saved = parseInt(localStorage.getItem('atomic-horizon-time-of-day') ?? '', 10)
      if (Number.isFinite(saved) && saved >= 0 && saved <= 1439) this.minutes = saved
    } catch {
      /* ignore */
    }
    this.recompute()
  }

  /* ---------------- accessors ---------------- */

  getMinutes(): number {
    return this.minutes
  }

  getHours(): number {
    return Math.floor(this.minutes / 60)
  }

  getMinutesPart(): number {
    return this.minutes % 60
  }

  /** 0..1 across the full day (0 = 00:00, 1 = 24:00). */
  getNormalized(): number {
    return this.minutes / 1440
  }

  formatHHMM(): string {
    const h = String(this.getHours()).padStart(2, '0')
    const m = String(this.getMinutesPart()).padStart(2, '0')
    return `${h}:${m}`
  }

  /* ---------------- setters ---------------- */

  setTime(hours: number, minutes: number): void {
    this.setMinutes(Math.floor(hours) * 60 + Math.floor(minutes))
  }

  setMinutes(m: number): void {
    this.minutes = ((Math.round(m) % 1440) + 1440) % 1440
    try {
      localStorage.setItem('atomic-horizon-time-of-day', String(this.minutes))
    } catch {
      /* ignore */
    }
    this.recompute()
    this.onChange?.()
  }

  setNormalized(v: number): void {
    this.setMinutes(clamp01(v) * 1440)
  }

  /* ---------------- solar model ---------------- */

  /**
   * Simplified solar cycle. Sun elevation follows a cosine arc shifted so
   * sunrise ≈ 06:30 and sunset ≈ 18:30 (day length 12h, artistic choice).
   */
  private recompute(): void {
    const t = this.minutes / 60 // hours, fractional
    // elevation: max at 12:30 (noon-ish), zero crossings at 06:30 / 18:30
    const phase = ((t - 6.5) / 12) * Math.PI
    const elev = Math.sin(phase) * Math.PI / 2 // -90°..90°
    this.sunElevation = elev
    // azimuth: east at sunrise -> west at sunset
    this.sunAzimuth = -Math.PI / 2 + ((t - 6.5) / 12) * Math.PI

    // smooth factor ramps
    const sunAlt = Math.sin(elev) // -1..1
    const above = smooth((sunAlt + 0.12) / 0.35) // daylight ramp
    const below = smooth((-sunAlt + 0.1) / 0.4) // night ramp
    this.daylightFactor = above
    this.nightFactor = below

    // twilight bands: near the horizon crossings
    this.sunriseFactor = smooth(1 - Math.abs(sunAlt + 0.04) / 0.16) * (t < 12 ? 1 : 0)
    this.sunsetFactor = smooth(1 - Math.abs(sunAlt + 0.04) / 0.16) * (t >= 12 ? 1 : 0)

    this.computeColors(sunAlt)
    this.computePhase(sunAlt)
  }

  private computeColors(sunAlt: number): void {
    const night = this.nightFactor
    const day = this.daylightFactor
    const warm = this.sunriseFactor + this.sunsetFactor

    // sky zenith: deep night blue -> bright day blue -> twilight purple
    this.skyZenith
      .set(0x02050d)
      .lerp(new THREE.Color(0x7fb4e0), day * 0.9)
      .lerp(new THREE.Color(0x3a2a55), warm * 0.55)

    // horizon: near-black -> pale -> strong warm band at twilight
    this.skyHorizon
      .set(0x030608)
      .lerp(new THREE.Color(0xbcd6e8), day * 0.85)
      .lerp(new THREE.Color(0xff8a3c), warm * 0.95)

    // sun disc / directional light
    this.sunColor
      .set(0xffffff)
      .lerp(new THREE.Color(0xffd9a0), warm * 0.65)
      .lerp(new THREE.Color(0xff7a2a), Math.max(0, this.sunsetFactor * 0.8 - 0.1) * 1.2)

    this.sunIntensity = Math.max(0, sunAlt) * (1.1 + warm * 0.3) * 2.6

    // ambient: skylight for shadows + hemisphere
    this.ambientColor
      .set(0x0a1420)
      .lerp(new THREE.Color(0x9db8d0), day * 0.35)
      .lerp(new THREE.Color(0x3a2a50), warm * 0.2)

    void night
  }

  private computePhase(sunAlt: number): void {
    const t = this.minutes / 60
    if (sunAlt > 0.25) this.dayPhase = 'DAY'
    else if (sunAlt > -0.03) this.dayPhase = 'SUNRISE/SUNSET'
    else if (this.nightFactor > 0.55 && (t < 4.5 || t > 20.5)) this.dayPhase = 'DEEP NIGHT'
    else if (sunAlt > -0.16) this.dayPhase = 'TWILIGHT'
    else this.dayPhase = 'NIGHT'
  }
}
