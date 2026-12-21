import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { osloDate, useOsloDate } from './useOsloDate'

afterEach(() => {
  vi.useRealTimers()
})

describe('Oslo calendar date', () => {
  it('changes at Oslo midnight rather than UTC midnight', () => {
    expect(osloDate(new Date('2026-12-21T22:59:59Z'))).toBe('2026-12-21')
    expect(osloDate(new Date('2026-12-21T23:00:00Z'))).toBe('2026-12-22')
  })

  it('updates a page that stays open across midnight', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T22:59:59Z'))
    const { result, unmount } = renderHook(() => useOsloDate())

    expect(result.current).toBe('2026-12-21')
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(result.current).toBe('2026-12-22')
    unmount()
  })
})
