import type { TimeOfDayController } from '../environment/TimeOfDayController'

interface Preset {
  label: string
  h: number
  m: number
}

const PRESETS: Preset[] = [
  { label: 'MIDNIGHT', h: 0, m: 0 },
  { label: 'DAWN', h: 5, m: 30 },
  { label: 'SUNRISE', h: 6, m: 30 },
  { label: 'MORNING', h: 9, m: 0 },
  { label: 'NOON', h: 12, m: 0 },
  { label: 'AFTERNOON', h: 15, m: 30 },
  { label: 'GOLDEN', h: 17, m: 30 },
  { label: 'SUNSET', h: 18, m: 30 },
  { label: 'DUSK', h: 19, m: 30 },
  { label: 'NIGHT', h: 22, m: 0 },
]

/**
 * ENVIRONMENT TIME panel — selects the fictional LOCAL CLOCK TIME of the
 * detonation. Clearly separated from the SIMULATION timeline bar.
 */
export class TimeOfDayUI {
  private clockEl: HTMLElement
  private phaseEl: HTMLElement
  private sliderEl: HTMLInputElement
  private presetsEl: HTMLElement
  private dragging = false

  constructor(
    private tod: TimeOfDayController,
    private onGesture: () => void,
  ) {
    this.clockEl = document.getElementById('tod-clock') as HTMLElement
    this.phaseEl = document.getElementById('tod-phase') as HTMLElement
    this.sliderEl = document.getElementById('tod-slider') as HTMLInputElement
    this.presetsEl = document.getElementById('tod-presets') as HTMLElement

    this.sliderEl.min = '0'
    this.sliderEl.max = '1439'
    this.sliderEl.step = '1'
    this.sliderEl.value = String(tod.getMinutes())

    this.sliderEl.addEventListener('pointerdown', () => {
      this.onGesture()
      this.dragging = true
    })
    this.sliderEl.addEventListener('input', () => {
      this.tod.setMinutes(parseInt(this.sliderEl.value, 10))
    })
    this.sliderEl.addEventListener('pointerup', () => {
      this.dragging = false
    })

    // re-render whenever the time changes (UI, debug handle, persistence)
    this.tod.onChange = () => this.render()

    this.buildPresets()
    this.render()
  }

  private buildPresets(): void {
    this.presetsEl.innerHTML = ''
    for (const p of PRESETS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'tod-chip'
      b.textContent = p.label
      b.addEventListener('click', () => {
        this.onGesture()
        this.tod.setTime(p.h, p.m)
      })
      this.presetsEl.appendChild(b)
    }
  }

  render(): void {
    this.clockEl.textContent = this.tod.formatHHMM()
    this.phaseEl.textContent = this.tod.dayPhase
    if (!this.dragging) this.sliderEl.value = String(this.tod.getMinutes())
  }
}
