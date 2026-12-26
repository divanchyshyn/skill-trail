import { describe, expect, it } from 'vitest'

import { loggedDays } from './logbook'
import type { Reading } from './types'

const reading = (id: number, activityDate: string, pages = 1): Reading => ({
  id,
  bookId: 1,
  bookTitle: 'Månebok',
  activityDate,
  pages,
  activeSeconds: 240 * pages,
  secondsPerPage: 240,
})

describe('the log of the way down', () => {
  it('starts at the surface and gives each reading the depth it reached', () => {
    const days = loggedDays([
      reading(3, '2026-12-21'),
      reading(1, '2026-12-19'),
      reading(4, '2026-12-19', 3),
      reading(2, '2026-12-21'),
    ])
    expect(days.map(({ date, from, to }) => [date, from, to])).toEqual([
      ['2026-12-19', 0, 40],
      ['2026-12-21', 40, 60],
    ])
    expect(days.map((day) => day.readings.map(({ id, depth }) => [id, depth]))).toEqual([
      [
        [1, 10],
        [4, 40],
      ],
      [
        [2, 50],
        [3, 60],
      ],
    ])
  })

  it('is empty without readings', () => {
    expect(loggedDays([])).toEqual([])
  })
})
