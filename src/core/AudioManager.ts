/**
 * Audio manager STUB.
 *
 * The simulation is intentionally silent for now. This class exists so
 * audio can be added later without restructuring: an AudioManager with a
 * WebAudio graph (whoosh, distant rumble, flash crack) would plug in here,
 * driven by the same TimelineController events. Toggle with M.
 */
export class AudioManager {
  muted = false
  initialized = false

  init(): string {
    this.initialized = true
    return 'AUDIO: STUB — NO TRACKS LOADED (INTERFACE READY)'
  }

  toggleMute(): boolean {
    this.muted = !this.muted
    return this.muted
  }

  /** Placeholder for future per-event playback. */
  play(_event: string): void {
    /* no-op until audio tracks are added */
  }
}
