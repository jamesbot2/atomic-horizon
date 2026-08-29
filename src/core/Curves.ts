/**
 * Cinematic animation curves — every value here is a fictional, visually
 * tuned number. NOTHING in this file models real nuclear physics.
 */

export const C = {
  RELEASE: 8,
  DESCENT: 13,
  FINAL_DESCENT: 22,
  FLASH: 27,
  FIREBALL: 30.5,
  SHOCKWAVE: 36,
  COLUMN: 42,
  MUSHROOM: 55,
  FINAL: 95,
} as const

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))
export const smooth = (x: number): number => {
  const c = clamp01(x)
  return c * c * (3 - 2 * c)
}
export const easeIn = (x: number): number => {
  const c = clamp01(x)
  return c * c
}
export const easeOut = (x: number): number => {
  const c = clamp01(x)
  return 1 - (1 - c) * (1 - c)
}

/** Screen flash overlay: pre-glow from 26.55s, spike at 27s, decay. */
export function flashCurve(t: number): number {
  if (t < 26.55) return 0
  if (t < 27) return 0.22 * smooth((t - 26.55) / 0.45)
  const f = t - 27
  if (f < 0.14) return smooth(f / 0.14)
  return Math.max(0, 1 - (f - 0.14) / 2.1)
}

/** Fireball radius (world units), grows from the flash moment. */
export function fireballRadius(t: number): number {
  const f = Math.max(0, t - C.FLASH)
  if (f <= 0) return 0
  const grow = 1 - Math.exp(-f / 1.15)
  return 0.3 + 13 * grow + Math.max(0, f - 8) * 0.055
}

/** Fireball brightness / intensity driver. */
export function fireballIntensity(t: number): number {
  const f = t - C.FLASH
  if (f < 0) return 0
  const rise = smooth(f / 0.4)
  const decay = Math.exp(-f / 4.2)
  return rise * decay * 2.1 + flashCurve(t) * 2.6
}

/** Warm illumination of the environment (city / ground / haze). */
export function glowLevel(t: number): number {
  const f = t - C.FLASH
  if (f < 0) return 0
  const body = Math.exp(-Math.max(0, f - 1) / 9)
  const column =
    f > 15 ? 0.5 * smooth((f - 15) / 8) * Math.exp(-Math.max(0, f - 42) / 50) : 0
  return clamp01(flashCurve(t) * 1.05 + body + column)
}

/** Shockwave ground-ring radius. */
export function shockRadius(t: number): number {
  const f = t - 30
  if (f < 0) return 0
  return 3 + 60 * (1 - Math.exp(-f / 3.4))
}

/** Rising column height. */
export function columnHeight(t: number): number {
  const f = t - 32
  if (f < 0) return 0
  return (1 - Math.exp(-f / 6.5)) * 40
}

/** Mushroom cap radius — dominates the composition once formed. */
export function capRadius(t: number): number {
  const f = t - 40
  if (f < 0) return 0
  return 2 + (1 - Math.exp(-f / 5)) * 19
}

/** Overall dust / haze level. */
export function dustLevel(t: number): number {
  const f = t - 30
  if (f < 0) return 0
  const rise = 1 - Math.exp(-f / 5)
  const fade = t > 80 ? Math.exp(-(t - 80) / 26) : 1
  return (0.22 + 0.55 * rise) * fade
}

/** Slow dimming of the final scene into the dark mushroom silhouette. */
export function fadeToDark(t: number): number {
  if (t < C.FINAL) return 0
  return smooth((t - C.FINAL) / 32)
}

/** Renderer exposure (tone mapping) curve. */
export function exposureCurve(t: number): number {
  if (t < 26.4) return 1.0
  if (t < 27) return 1.0 - 0.5 * smooth((t - 26.4) / 0.6) // dark frame before flash
  const f = t - 27
  if (f < 0.5) return 0.6 + 1.5 * smooth(f / 0.5) // overexpose spike
  if (f < 8) return 2.1 - 0.8 * smooth((f - 0.5) / 7.5)
  return 1.3 - 0.3 * smooth((f - 8) / 12)
}

/** Bloom strength curve. */
export function bloomCurve(t: number): number {
  const base = 0.9
  const flash = flashCurve(t) * 1.7
  const f = t - C.FLASH
  const body = f > 0 ? 0.75 * Math.exp(-f / 6) : 0
  const cloud = f > 20 ? 0.45 * Math.exp(-Math.max(0, f - 20) / 30) : 0
  return base + flash + body + cloud
}

/** Scene fog density. */
export function fogDensity(t: number): number {
  return 0.008 + dustLevel(t) * 0.02
}

/** Scene fog color — shifts from cold night to warm dust haze. */
export function fogColorMix(t: number): number {
  return clamp01(glowLevel(t) * 0.75 + dustLevel(t) * 0.35)
}
