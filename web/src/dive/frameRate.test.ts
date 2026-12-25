import { describe, expect, it } from 'vitest'
import { FrameMeter, nextRenderScale, pixelRatio } from './frameRate'

function run(meter: FrameMeter, from: number, frames: number, interval: number): number {
  let now = from
  for (let frame = 0; frame < frames; frame += 1) {
    now += interval
    meter.push(now)
  }
  return now
}

describe('frame meter', () => {
  it('reports the rate of the last second', () => {
    const meter = new FrameMeter()
    expect(meter.read()).toEqual({ current: 0, lowest: null })
    run(meter, 0, 300, 1000 / 60)
    expect(meter.read()).toEqual({ current: 60, lowest: 60 })
  })

  it('remembers the slowest second after warm-up', () => {
    const meter = new FrameMeter()
    let now = run(meter, 0, 240, 1000 / 60)
    now = run(meter, now, 60, 1000 / 25)
    run(meter, now, 180, 1000 / 60)
    const { current, lowest } = meter.read()
    expect(current).toBe(60)
    expect(lowest).toBeLessThanOrEqual(27)
  })

  it('does not count a hidden page as a slow frame', () => {
    const meter = new FrameMeter()
    const now = run(meter, 0, 300, 1000 / 60)
    run(meter, now + 30_000, 300, 1000 / 60)
    expect(meter.read()).toEqual({ current: 60, lowest: 60 })
  })
})

describe('render scale', () => {
  it('steps down when slow and never back up', () => {
    expect(nextRenderScale(1, 60)).toBe(1)
    expect(nextRenderScale(1, 30)).toBe(0.85)
    expect(nextRenderScale(0.7, 60)).toBe(0.7)
    expect(nextRenderScale(0.55, 12)).toBe(0.55)
    expect(nextRenderScale(1, 0)).toBe(1)
  })

  it('caps the device pixel ratio', () => {
    expect(pixelRatio(3.5, 1)).toBe(1.75)
    expect(pixelRatio(1, 1)).toBe(1)
    expect(pixelRatio(3, 0.55)).toBeCloseTo(0.9625)
  })
})
