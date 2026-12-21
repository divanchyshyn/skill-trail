import { describe, expect, it } from 'vitest'

import {
  IDLE_STOPWATCH,
  cancelStopwatch,
  elapsedMs,
  elapsedWholeSeconds,
  pauseStopwatch,
  resumeStopwatch,
  startStopwatch,
  stopStopwatch,
} from './stopwatch'

describe('stopwatch state', () => {
  it('counts only active time across pause and resume', () => {
    const started = startStopwatch(1_000)
    expect(elapsedMs(started, 4_000)).toBe(3_000)

    const paused = pauseStopwatch(started, 4_000)
    expect(paused.phase).toBe('paused')
    expect(elapsedMs(paused, 20_000)).toBe(3_000)

    const resumed = resumeStopwatch(paused, 20_000)
    expect(elapsedMs(resumed, 22_500)).toBe(5_500)

    const stopped = stopStopwatch(resumed, 22_500)
    expect(stopped.phase).toBe('confirming')
    expect(stopped.accumulatedMs).toBe(5_500)
    expect(elapsedMs(stopped, 99_000)).toBe(5_500)
  })

  it('can stop while paused without adding the paused time', () => {
    const paused = pauseStopwatch(startStopwatch(0), 2_000)
    expect(stopStopwatch(paused, 30_000).accumulatedMs).toBe(2_000)
  })

  it('discards an unfinished timer on cancel', () => {
    expect(cancelStopwatch()).toEqual(IDLE_STOPWATCH)
    expect(elapsedWholeSeconds(1_999)).toBe(1)
    expect(elapsedWholeSeconds(2_000)).toBe(2)
  })
})
