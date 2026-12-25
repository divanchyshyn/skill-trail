import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBreathe } from './breathe'

afterEach(() => vi.restoreAllMocks())

describe('start-up in slices', () => {
  it('gives way only when a slice is used up', async () => {
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const breathe = createBreathe(new AbortController().signal)
    let others = 0
    const count = setInterval(() => (others += 1), 0)
    await breathe()
    expect(others).toBe(0)
    for (let slice = 0; slice < 200 && others === 0; slice += 1) {
      now += 20
      await breathe()
    }
    clearInterval(count)
    expect(others).toBeGreaterThan(0)
  })

  it('stops the work when the picture is no longer wanted', async () => {
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const wanted = new AbortController()
    const breathe = createBreathe(wanted.signal)
    wanted.abort()
    now = 20
    await expect(breathe()).rejects.toThrow()
  })
})
