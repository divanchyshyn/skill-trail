import { describe, expect, it } from 'vitest'
import { apparentSpeed, depthAt, ease, isComplete, legDurationMs, planDescent, STOPS } from './descent'

describe('descent plan', () => {
  const plan = planDescent(15, 600)

  it('starts and ends exactly on the requested depths', () => {
    expect(depthAt(plan, 0)).toBe(15)
    expect(depthAt(plan, plan.totalMs)).toBe(600)
    expect(depthAt(plan, plan.totalMs + 60_000)).toBe(600)
    expect(depthAt(plan, -100)).toBe(15)
  })

  it('never rises on the way down', () => {
    let previous = 0
    for (let ms = 0; ms <= plan.totalMs; ms += 50) {
      const depth = depthAt(plan, ms)
      expect(depth).toBeGreaterThanOrEqual(previous)
      previous = depth
    }
  })

  it('pauses at the 90 m stop', () => {
    const [first, second] = plan.legs
    const arrival = first.startMs + first.durationMs
    expect(second.startMs).toBeGreaterThan(arrival)
    expect(depthAt(plan, arrival)).toBe(90)
    expect(depthAt(plan, (arrival + second.startMs) / 2)).toBe(90)
  })

  it('takes a watchable amount of time', () => {
    expect(plan.totalMs).toBeGreaterThan(15_000)
    expect(plan.totalMs).toBeLessThan(35_000)
    expect(legDurationMs(510)).toBeLessThan(legDurationMs(75) * 2)
  })

  it('is complete only at the end', () => {
    expect(isComplete(plan, plan.totalMs - 1)).toBe(false)
    expect(isComplete(plan, plan.totalMs)).toBe(true)
  })

  it('works upwards and without intermediate stops', () => {
    const up = planDescent(600, 15)
    expect(up.legs.map((leg) => leg.to)).toEqual([90, 15])
    expect(planDescent(90, 600).legs).toHaveLength(1)
    const still = planDescent(90, 90)
    expect(depthAt(still, 0)).toBe(90)
    expect(isComplete(still, 0)).toBe(true)
  })

  it('cuts between the stops when motion is reduced', () => {
    const reduced = planDescent(15, 600, { reducedMotion: true })
    const seen = new Set<number>()
    for (let ms = 0; ms <= reduced.totalMs; ms += 20) seen.add(depthAt(reduced, ms))
    expect([...seen]).toEqual([...STOPS])
  })
})

describe('easing and speed', () => {
  it('starts and stops gently', () => {
    expect(ease(0)).toBe(0)
    expect(ease(1)).toBe(1)
    expect(ease(0.5)).toBeCloseTo(0.5)
    expect(ease(0.02)).toBeLessThan(0.0001)
  })

  it('keeps slow movement true and levels off fast movement', () => {
    expect(apparentSpeed(0)).toBe(0)
    expect(apparentSpeed(0.1)).toBeCloseTo(0.1, 2)
    expect(apparentSpeed(60)).toBeLessThan(3)
    expect(apparentSpeed(-60)).toBeGreaterThan(-3)
  })
})
