import { describe, expect, it } from 'vitest'

import {
  CHART_PAGE_SIZE,
  HISTORY_PAGE_SIZE,
  chartWindow,
  clampPage,
  historyWindow,
  rangeStart,
  readingsInRange,
  sortNewestFirst,
  sortOldestFirst,
} from './readingHistory'
import type { Reading } from './types'

function reading(id: number, activityDate: string): Reading {
  return {
    id,
    bookId: 1,
    bookTitle: 'Book',
    activityDate,
    pages: 1,
    activeSeconds: 60,
    secondsPerPage: 60,
  }
}

function sequence(count: number): Reading[] {
  return Array.from({ length: count }, (_, index) =>
    reading(index + 1, `2026-01-${String(index + 1).padStart(2, '0')}`),
  )
}

describe('reading history ranges', () => {
  it('uses inclusive calendar boundaries and clamps to the end of a month', () => {
    expect(rangeStart('2026-03-31', '30d')).toBe('2026-03-02')
    expect(rangeStart('2026-05-31', '3m')).toBe('2026-02-28')
    expect(rangeStart('2028-02-29', '1y')).toBe('2027-02-28')
    expect(rangeStart('2026-05-31', 'all')).toBeNull()
  })

  it('filters without changing the all-time set and keeps date/id order', () => {
    const readings = [
      reading(3, '2026-03-31'),
      reading(1, '2026-03-02'),
      reading(2, '2026-03-02'),
      reading(4, '2026-03-01'),
    ]
    expect(readingsInRange(readings, '30d', '2026-03-31').map(({ id }) => id)).toEqual([
      1, 2, 3,
    ])
    expect(readingsInRange(readings, 'all', '2026-03-31')).toHaveLength(4)
  })
})

describe('workspace page windows', () => {
  it('pages the chart from the newest reading while keeping points oldest-first', () => {
    const readings = sequence(25)
    expect(chartWindow(readings, 0).map(({ id }) => id)).toEqual(
      Array.from({ length: CHART_PAGE_SIZE }, (_, index) => index + 14),
    )
    expect(chartWindow(readings, 1)[0].id).toBe(2)
    expect(chartWindow(readings, 2).map(({ id }) => id)).toEqual([1])
  })

  it('pages History newest-first and clamps an emptied page', () => {
    const readings = sortNewestFirst(sequence(25))
    expect(historyWindow(readings, 0)).toHaveLength(HISTORY_PAGE_SIZE)
    expect(historyWindow(readings, 0)[0].id).toBe(25)
    expect(historyWindow(readings, 1).map(({ id }) => id)).toEqual([5, 4, 3, 2, 1])
    expect(clampPage(9, 25, HISTORY_PAGE_SIZE)).toBe(1)
    expect(clampPage(-2, 25, HISTORY_PAGE_SIZE)).toBe(0)
  })

  it('orders same-day readings by id in both directions', () => {
    const readings = [reading(1, '2026-01-01'), reading(3, '2026-01-01'), reading(2, '2026-01-01')]
    expect(sortOldestFirst(readings).map(({ id }) => id)).toEqual([1, 2, 3])
    expect(sortNewestFirst(readings).map(({ id }) => id)).toEqual([3, 2, 1])
  })
})
