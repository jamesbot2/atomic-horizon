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

  /** Environment exposure: daylight is LOWER (camera stops down), night HIGHER. */
  envExposure = 0.9
  /** FogExp2 density matching this time of day (subtle atmospheric perspective). */
  fogDensity = 0.0025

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
    this.computeExposureFog()
  }

  /**
   * Camera-style exposure: bright daylight -> stopped down, dark night ->
   * opened up. Keyframed across the day.
   */
  private computeExposureFog(): void {
    const t = this.minutes / 60
    const KEYS: Array<[number, number, number]> = [
      // hour, exposure, fog density
      [0, 0.92, 0.0022],
      [5.5, 0.8, 0.0026],
      [6.5, 0.7, 0.003],
      [9, 0.58, 0.0042],
      [12, 0.5, 0.0048],
      [15, 0.55, 0.0045],
      [17.5, 0.62, 0.0042],
      [18.5, 0.72, 0.0036],
      [19.5, 0.8, 0.003],
      [22, 0.9, 0.0024],
    ]
    for (let i = 0; i < KEYS.length - 1; i++) {
      const [t0, e0, f0] = KEYS[i]
      const [t1, e1, f1] = KEYS[i + 1]
      if (t >= t0 && t <= t1) {
        const u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)))
        const s = u * u * (3 - 2 * u)
        this.envExposure = e0 + (e1 - e0) * s
        this.fogDensity = f0 + (f1 - f0) * s
        return
      }
    }
    this.envExposure = 0.9
    this.fogDensity = 0.0022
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

    // horizon: never pure white — soft atmospheric blue, warm band only at twilight
    this.skyHorizon
      .set(0x030608)
      .lerp(new THREE.Color(0x8fb4cc), day * 0.62)
      .lerp(new THREE.Color(0xff8a3c), warm * 0.9)

    // sun disc / directional light
    this.sunColor
      .set(0xffffff)
      .lerp(new THREE.Color(0xffd9a0), warm * 0.65)
      .lerp(new THREE.Color(0xff7a2a), Math.max(0, this.sunsetFactor * 0.8 - 0.1) * 1.2)

    this.sunIntensity = Math.max(0, sunAlt) * (1.15 + warm * 0.25) * 1.45

    // ambient: skylight for shadows + hemisphere
    this.ambientColor
      .set(0x0a1420)
      .lerp(new THREE.Color(0x9db8d0), day * 0.35)
      .lerp(new THREE.Color(0x3a2a50), warm * 0.2)

    void night
  }

  /** Phase strictly from solar elevation (deg). */
  private computePhase(elevRad: number): void {
    const deg = (elevRad * 180) / Math.PI
    if (deg > 15) this.dayPhase = 'DAY'
    else if (deg > 6) this.dayPhase = 'GOLDEN HOUR'
    else if (deg > 0) this.dayPhase = 'SUNRISE / SUNSET'
    else if (deg > -6) this.dayPhase = 'CIVIL TWILIGHT'
    else if (deg > -12) this.dayPhase = 'TWILIGHT'
    else this.dayPhase = 'NIGHT'
  }
}
