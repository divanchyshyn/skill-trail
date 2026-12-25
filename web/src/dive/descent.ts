/** Timing of the dive. Pure functions of elapsed time, so a dropped frame never changes the route. */

export const STOPS = [15, 90, 600] as const

const HOLD_MS = 2000
const REDUCED_HOLD_MS = 3500
const TOP_APPARENT_SPEED = 2.6

export interface DescentLeg {
  from: number
  to: number
  startMs: number
  durationMs: number
}

export interface DescentPlan {
  legs: readonly DescentLeg[]
  totalMs: number
}

export interface DescentOptions {
  /** Cut between the stops instead of travelling. */
  reducedMotion?: boolean
}

/** Longer legs take longer, but not in proportion: 510 m must not take seven times as long as 75 m. */
export function legDurationMs(metres: number): number {
  return Math.round(2500 + 3200 * Math.log1p(Math.abs(metres) / 15))
}

export function planDescent(from: number, to: number, options: DescentOptions = {}): DescentPlan {
  const down = to >= from
  const between = STOPS.filter((stop) =>
    down ? stop > from && stop < to : stop < from && stop > to,
  )
  const waypoints: number[] = [from, ...(down ? between : [...between].reverse()), to]
  const hold = options.reducedMotion ? REDUCED_HOLD_MS : HOLD_MS

  const legs: DescentLeg[] = []
  let clock = options.reducedMotion ? hold : 0
  for (let index = 1; index < waypoints.length; index += 1) {
    const start = waypoints[index - 1]
    const end = waypoints[index]
    const durationMs = options.reducedMotion || start === end ? 0 : legDurationMs(end - start)
    legs.push({ from: start, to: end, startMs: clock, durationMs })
    clock += durationMs + (index < waypoints.length - 1 ? hold : 0)
  }
  return { legs, totalMs: clock }
}

/** Zero speed and zero acceleration at both ends, like a vehicle that has mass. */
export function ease(progress: number): number {
  const t = Math.min(1, Math.max(0, progress))
  return t * t * t * (t * (t * 6 - 15) + 10)
}

export function depthAt(plan: DescentPlan, elapsedMs: number): number {
  let depth = plan.legs[0].from
  for (const leg of plan.legs) {
    if (elapsedMs < leg.startMs) return depth
    const progress = leg.durationMs === 0 ? 1 : (elapsedMs - leg.startMs) / leg.durationMs
    depth = leg.from + (leg.to - leg.from) * ease(progress)
  }
  return depth
}

export function isComplete(plan: DescentPlan, elapsedMs: number): boolean {
  return elapsedMs >= plan.totalMs
}

/**
 * How fast the water appears to stream past. The dive covers hundreds of metres
 * in seconds; at true speed the particles would be a blur, so the visible speed
 * levels off at a believable one.
 */
export function apparentSpeed(metresPerSecond: number): number {
  const speed = Math.abs(metresPerSecond)
  return Math.sign(metresPerSecond) * TOP_APPARENT_SPEED * (1 - Math.exp(-speed / TOP_APPARENT_SPEED))
}
