import { describe, expect, it } from 'vitest'
import { apparentSpeed, depthAt, ease, isComplete, planDescent } from './descent'

describe('descent plan', () => {
  const page = planDescent(370, 380)

  it('starts and ends exactly on the requested depths', () => {
    expect(depthAt(page, 0)).toBe(370)
    expect(depthAt(page, -100)).toBe(370)
    expect(depthAt(page, page.durationMs)).toBe(380)
    expect(depthAt(page, page.durationMs + 60_000)).toBe(380)
  })

  it('never rises on the way down', () => {
    let previous = 0
    for (let ms = 0; ms <= page.durationMs; ms += 50) {
      const depth = depthAt(page, ms)
      expect(depth).toBeGreaterThanOrEqual(previous)
      previous = depth
    }
  })

  it('takes a watchable amount of time for one page and for a whole notebook', () => {
    expect(page.durationMs).toBeGreaterThan(3_000)
    expect(page.durationMs).toBeLessThan(6_000)
    expect(planDescent(0, 1_000).durationMs).toBeLessThan(20_000)
  })

  it('is complete only at the end, and at once when there is nowhere to go', () => {
    expect(isComplete(page, page.durationMs - 1)).toBe(false)
    expect(isComplete(page, page.durationMs)).toBe(true)
    const still = planDescent(90, 90)
    expect(isComplete(still, 0)).toBe(true)
    expect(depthAt(still, 0)).toBe(90)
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
