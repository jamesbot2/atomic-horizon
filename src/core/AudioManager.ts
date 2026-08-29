/**
 * Procedural cinematic soundscape — fully generated with the Web Audio API,
 * no external audio files. All continuous layers (rumble / wind / tension
 * tone) are pure functions of timeline time; one-shot events (release thump,
 * flash crack, delayed boom, shockwave swell) fire through windowed guards
 * so they never repeat while scrubbing the timeline.
 *
 * Autoplay policy: nothing plays until unlock() is called from a real user
 * gesture. Everything else degrades to a silent no-op.
 */

const STORAGE_VOLUME = 'atomic-horizon-volume'

export class AudioManager {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  // compressor is local to unlock(); kept out of fields since it never changes

  private noiseBuffer: AudioBuffer | null = null

  private rumbleGain: GainNode | null = null
  private windGain: GainNode | null = null
  private windFilter: BiquadFilterNode | null = null
  private toneGain: GainNode | null = null

  /** One-shot windows: only play when crossing the event while running. */
  private fired = new Set<string>()

  private _muted = false
  private _volume = 0.72
  private _unlocked = false

  onStateChange: (() => void) | null = null

  constructor() {
    try {
      const saved = parseFloat(localStorage.getItem(STORAGE_VOLUME) ?? '')
      if (Number.isFinite(saved) && saved >= 0 && saved <= 1) this._volume = saved
    } catch {
      /* ignore */
    }
  }

  get unlocked(): boolean {
    return this._unlocked
  }

  get muted(): boolean {
    return this._muted
  }

  get volume(): number {
    return this._volume
  }

  get active(): boolean {
    return this._unlocked && !this._muted
  }

  /** Must be called from a user gesture (click / keydown). */
  unlock(): boolean {
    if (this._unlocked) return true
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return false
      const ctx = new Ctor()
      if (ctx.state === 'suspended') void ctx.resume()

      // master chain: gain -> compressor -> destination
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -16
      comp.knee.value = 24
      comp.ratio.value = 8
      comp.attack.value = 0.003
      comp.release.value = 0.35
      comp.connect(ctx.destination)

      const master = ctx.createGain()
      master.gain.value = 0
      master.connect(comp)

      const noise = this.makeNoiseBuffer(ctx)

      // ---- continuous rumble layer: brown-ish noise -> lowpass ----
      const rumbleSrc = ctx.createBufferSource()
      rumbleSrc.buffer = noise
      rumbleSrc.loop = true
      const rumbleFilter = ctx.createBiquadFilter()
      rumbleFilter.type = 'lowpass'
      rumbleFilter.frequency.value = 90
      rumbleFilter.Q.value = 0.7
      const rumbleGain = ctx.createGain()
      rumbleGain.gain.value = 0
      rumbleSrc.connect(rumbleFilter).connect(rumbleGain).connect(master)
      rumbleSrc.start()

      // ---- wind layer: noise -> bandpass with LFO wobble ----
      const windSrc = ctx.createBufferSource()
      windSrc.buffer = noise
      windSrc.loop = true
      windSrc.playbackRate.value = 1.35
      const windFilter = ctx.createBiquadFilter()
      windFilter.type = 'bandpass'
      windFilter.frequency.value = 420
      windFilter.Q.value = 0.8
      const windGain = ctx.createGain()
      windGain.gain.value = 0
      windSrc.connect(windFilter).connect(windGain).connect(master)
      windSrc.start()
      const windLfo = ctx.createOscillator()
      windLfo.frequency.value = 0.13
      const windLfoGain = ctx.createGain()
      windLfoGain.gain.value = 180
      windLfo.connect(windLfoGain).connect(windFilter.frequency)
      windLfo.start()

      // ---- tension tone: two detuned oscillators, very quiet ----
      const toneOsc1 = ctx.createOscillator()
      toneOsc1.type = 'sine'
      toneOsc1.frequency.value = 108
      const toneOsc2 = ctx.createOscillator()
      toneOsc2.type = 'sine'
      toneOsc2.frequency.value = 162.5
      const toneGain = ctx.createGain()
      toneGain.gain.value = 0
      toneOsc1.connect(toneGain)
      toneOsc2.connect(toneGain)
      toneGain.connect(master)
      toneOsc1.start()
      toneOsc2.start()

      this.ctx = ctx
      this.master = master
      this.noiseBuffer = noise
      this.rumbleGain = rumbleGain
      this.windGain = windGain
      this.windFilter = windFilter
      this.toneGain = toneGain
      this._unlocked = true
      this.applyVolume()
      this.onStateChange?.()
      return true
    } catch {
      return false
    }
  }

  toggleMute(): boolean {
    this._muted = !this._muted
    this.applyVolume()
    this.onStateChange?.()
    return this._muted
  }

  setVolume(v: number): void {
    this._volume = Math.min(1, Math.max(0, v))
    try {
      localStorage.setItem(STORAGE_VOLUME, String(this._volume))
    } catch {
      /* ignore */
    }
    this.applyVolume()
    this.onStateChange?.()
  }

  volumeUp(step = 0.05): void {
    this.setVolume(this._volume + step)
  }

  volumeDown(step = 0.05): void {
    this.setVolume(this._volume - step)
  }

  /** Clears one-shot guards after a seek so events can fire again when crossed. */
  resetPlaythrough(): void {
    this.fired.clear()
  }

  private applyVolume(): void {
    if (!this.ctx || !this.master) return
    const target = this._muted ? 0 : this._volume * 0.9
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06)
  }

  /**
   * Per-frame sync. Continuous layer gains are functions of timeline t;
   * one-shot events use a narrow window guard so they trigger exactly once
   * when the timeline crosses them while running.
   */
  update(t: number, running: boolean): void {
    if (!this.ctx || !this.master || !this.rumbleGain || !this.windGain || !this.windFilter || !this.toneGain) return
    const now = this.ctx.currentTime

    if (!running) {
      this.master.gain.setTargetAtTime(0, now, 0.08)
      return
    }
    this.applyVolume()

    // --- continuous envelopes (fictional cinematic curves) ---
    const rumble = this.rumbleCurve(t)
    this.rumbleGain.gain.setTargetAtTime(rumble, now, 0.12)

    const wind = this.windCurve(t)
    this.windGain.gain.setTargetAtTime(wind, now, 0.1)
    this.windFilter.frequency.setTargetAtTime(280 + wind * 2600 + Math.sin(t * 0.5) * 90, now, 0.25)

    const tone = this.toneCurve(t)
    this.toneGain.gain.setTargetAtTime(tone, now, 0.08)

    // --- one-shot windows (play only when crossing while running) ---
    this.oneShot('release', 8, 0.35, t, () => this.playReleaseThump())
    this.oneShot('crack', 27, 0.12, t, () => this.playFlashCrack())
    this.oneShot('boom', 28.1, 0.3, t, () => this.playBoom())
    this.oneShot('shock', 31.6, 0.3, t, () => this.playShockSwell())
  }

  /**
   * Fires fn exactly once, and only when the running timeline crosses the
   * event time. Seeks that land past the event do not replay it, and
   * scrubbing (paused) never triggers it.
   */
  private oneShot(id: string, at: number, window: number, t: number, fn: () => void): void {
    if (!this.ctx || this.fired.has(id)) return
    if (t >= at && t - at < window) {
      this.fired.add(id)
      fn()
    }
  }

  /* ---------------- continuous envelopes (all fictional values) ---------------- */

  private rumbleCurve(t: number): number {
    if (t < 8) return 0.05 + 0.015 * Math.sin(t * 0.4)
    if (t < 13) return 0.07 + 0.02 * Math.sin(t * 0.6)
    if (t < 22) return 0.08 + 0.03 * Math.min(1, (t - 13) / 9)
    if (t < 26.5) return 0.11
    if (t < 27) return 0.05 // quiet moment before detonation
    if (t < 29.5) return 0.02 // flash silence, boom carries the impact
    if (t < 42) return 0.15 * Math.exp(-Math.max(0, t - 29.5) / 14)
    if (t < 90) return 0.13 + 0.03 * Math.sin(t * 0.22)
    return Math.max(0.02, 0.15 * Math.exp(-(t - 90) / 35))
  }

  private windCurve(t: number): number {
    let w = 0.03
    if (t >= 13 && t < 22) w = 0.03 + 0.09 * ((t - 13) / 9)
    else if (t >= 22 && t < 26.5) w = 0.13 + 0.04 * ((t - 22) / 4.5)
    else if (t >= 26.5 && t < 27) w = 0.05
    else if (t >= 27 && t < 90) w = 0.12 * Math.exp(-Math.max(0, t - 30) / 40) + 0.05
    else w = 0.05 * Math.exp(-(t - 90) / 30) + 0.02
    return w
  }

  private toneCurve(t: number): number {
    if (t >= 22 && t < 26.5) return 0.012 + 0.03 * ((t - 22) / 4.5)
    return 0
  }

  /* ---------------- one-shot builders ---------------- */

  private playReleaseThump(): void {
    if (!this.ctx || !this.master) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(85, now)
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.3)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(0.4, now + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45)
    osc.connect(g).connect(this.master)
    osc.start(now)
    osc.stop(now + 0.5)
    this.noiseBurst(0.03, 1800, 'highpass', 0.18, now)
  }

  private playFlashCrack(): void {
    if (!this.ctx) return
    this.noiseBurst(0.07, 2200, 'highpass', 0.65, this.ctx.currentTime)
    // sharp initial tick
    const ctx = this.ctx
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.setValueAtTime(2400, now)
    osc.frequency.exponentialRampToValueAtTime(300, now + 0.05)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.25, now)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07)
    osc.connect(g).connect(this.master!)
    osc.start(now)
    osc.stop(now + 0.09)
  }

  private playBoom(): void {
    if (!this.ctx || !this.master) return
    const ctx = this.ctx
    const now = ctx.currentTime

    // sub sine sweep 55 -> 24 Hz
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(56, now)
    osc.frequency.exponentialRampToValueAtTime(24, now + 2.6)
    const og = ctx.createGain()
    og.gain.setValueAtTime(0.0001, now)
    og.gain.exponentialRampToValueAtTime(1.0, now + 0.12)
    og.gain.exponentialRampToValueAtTime(0.0001, now + 3.4)
    osc.connect(og).connect(this.master)
    osc.start(now)
    osc.stop(now + 3.6)

    // wide low noise body
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer!
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(140, now)
    f.frequency.exponentialRampToValueAtTime(50, now + 3)
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(0.0001, now)
    ng.gain.exponentialRampToValueAtTime(0.6, now + 0.25)
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 3.6)
    src.connect(f).connect(ng).connect(this.master)
    src.start(now)
    src.stop(now + 3.8)
  }

  private playShockSwell(): void {
    if (!this.ctx) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer!
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(240, now)
    f.frequency.exponentialRampToValueAtTime(70, now + 2.4)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(0.4, now + 0.7)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 3.4)
    src.connect(f).connect(g).connect(this.master!)
    src.start(now)
    src.stop(now + 3.6)
  }

  private noiseBurst(dur: number, freq: number, type: BiquadFilterType, peak: number, at: number): void {
    if (!this.ctx || !this.master) return
    const ctx = this.ctx
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(peak, at + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(at, 0, dur + 0.05)
    src.stop(at + dur + 0.1)
  }

  /** 2 seconds of white noise, reused by every layer. */
  private makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    return buf
  }

  dispose(): void {
    try {
      void this.ctx?.close()
    } catch {
      /* ignore */
    }
    this.ctx = null
    this._unlocked = false
  }
}
