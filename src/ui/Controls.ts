export interface ControlActions {
  unlock: () => void
  pauseToggle: () => void
  restart: () => void
  seekPhase: (index: number) => void
  toggleHud: () => void
  fullscreen: () => void
  toggleMute: () => void
  volumeUp: () => void
  volumeDown: () => void
}

const PHASE_KEYS = ['1', '2', '3', '4', '5', '6', '7']

/** Keyboard controls for the simulation interface. */
export class Controls {
  constructor(private actions: ControlActions) {
    window.addEventListener('keydown', this.onKey)
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey)
  }

  private onKey = (e: KeyboardEvent): void => {
    // any key is a valid user gesture for unlocking audio
    this.actions.unlock()

    const t = e.target as HTMLElement | null
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
    if (e.ctrlKey || e.metaKey || e.altKey) return

    switch (e.key) {
      case ' ':
        e.preventDefault()
        this.actions.pauseToggle()
        break
      case 'r':
      case 'R':
        this.actions.restart()
        break
      case 'f':
      case 'F':
        this.actions.fullscreen()
        break
      case 'h':
      case 'H':
        this.actions.toggleHud()
        break
      case 'm':
      case 'M':
        this.actions.toggleMute()
        break
      case '+':
      case '=':
        this.actions.volumeUp()
        break
      case '-':
      case '_':
        this.actions.volumeDown()
        break
      default:
        if (PHASE_KEYS.includes(e.key)) {
          this.actions.seekPhase(Number(e.key) - 1)
        }
    }
  }
}
