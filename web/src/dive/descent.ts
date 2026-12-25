/** Timing of a descent. Pure functions of elapsed time, so a dropped frame never changes the route. */

const TOP_APPARENT_SPEED = 2.6

export interface Descent {
  from: number
  to: number
  durationMs: number
}

/** Longer descents take longer, but not in proportion: 500 m must not take fifty times as long as 10 m. */
export function planDescent(from: number, to: number): Descent {
  const durationMs = from === to ? 0 : Math.round(2500 + 3200 * Math.log1p(Math.abs(to - from) / 15))
  return { from, to, durationMs }
}

/** Zero speed and zero acceleration at both ends, like a vehicle that has mass. */
export function ease(progress: number): number {
  const t = Math.min(1, Math.max(0, progress))
  return t * t * t * (t * (t * 6 - 15) + 10)
}

export function depthAt({ from, to, durationMs }: Descent, elapsedMs: number): number {
  return isComplete({ from, to, durationMs }, elapsedMs) ? to : from + (to - from) * ease(elapsedMs / durationMs)
}

export function isComplete({ durationMs }: Descent, elapsedMs: number): boolean {
  return elapsedMs >= durationMs
}

/**
 * How fast the water appears to stream past. A long descent covers hundreds of
 * metres in seconds; at true speed the particles would be a blur, so the visible
 * speed levels off at a believable one.
 */
export function apparentSpeed(metresPerSecond: number): number {
  const speed = Math.abs(metresPerSecond)
  return Math.sign(metresPerSecond) * TOP_APPARENT_SPEED * (1 - Math.exp(-speed / TOP_APPARENT_SPEED))
}
