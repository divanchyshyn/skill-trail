import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useWakeLock } from './useWakeLock'

function stubWakeLock(request: () => Promise<{ released: boolean; release: () => Promise<void> }>) {
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
}

function newLock() {
  const lock = {
    released: false,
    release: vi.fn(async () => {
      lock.released = true
    }),
  }
  return lock
}

const settle = () => act(async () => void (await Promise.resolve()))

afterEach(() => {
  Reflect.deleteProperty(navigator, 'wakeLock')
  vi.restoreAllMocks()
})

describe('screen wake lock', () => {
  it('holds the screen while active and lets go afterwards', async () => {
    const lock = newLock()
    const request = vi.fn(async () => lock)
    stubWakeLock(request)

    const { rerender } = renderHook(({ active }) => useWakeLock(active), {
      initialProps: { active: false },
    })
    expect(request).not.toHaveBeenCalled()
    rerender({ active: true })
    await settle()
    expect(request).toHaveBeenCalledTimes(1)
    rerender({ active: false })
    expect(lock.release).toHaveBeenCalledTimes(1)
  })

  it('asks again when the page comes back into view', async () => {
    const locks = [newLock(), newLock()]
    let next = 0
    const request = vi.fn(async () => locks[next++])
    stubWakeLock(request)

    renderHook(() => useWakeLock(true))
    await settle()
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(request).toHaveBeenCalledTimes(1)

    locks[0].released = true
    document.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('does nothing harmful when the lock is refused or missing', async () => {
    renderHook(() => useWakeLock(true))
    stubWakeLock(async () => {
      throw new DOMException('low battery', 'NotAllowedError')
    })
    const { unmount } = renderHook(() => useWakeLock(true))
    await settle()
    unmount()
  })
})
