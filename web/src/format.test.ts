import { describe, expect, it } from 'vitest'

import {
  formatDate,
  formatDay,
  formatDuration,
  formatLongTime,
  pageWord,
} from './format'

describe('duration formatting', () => {
  it('shows recorded and aggregate values as minutes and seconds', () => {
    expect(formatDuration(10 * 60)).toBe('10:00')
    expect(formatDuration(4 * 60)).toBe('4:00')
    expect(formatDuration(6 * 60)).toBe('6:00')
    expect(formatDuration(6 * 60 + 59)).toBe('6:59')
    expect(formatDuration(125 * 60 + 3)).toBe('125:03')
  })

  it('rounds only for presentation and keeps half seconds going up', () => {
    expect(formatDuration(59.5)).toBe('1:00')
    expect(formatDuration(360.4)).toBe('6:00')
    expect(formatDuration(0)).toBe('0:00')
  })
})

describe('long times', () => {
  it('are told in hours and minutes', () => {
    expect(formatLongTime(0, 'nb')).toBe('0 min')
    expect(formatLongTime(59 * 60 + 59, 'nb')).toBe('59 min')
    expect(formatLongTime(155 * 60 + 17, 'nb')).toBe('2 t 35 min')
    expect(formatLongTime(120 * 60, 'en')).toBe('2 h 0 min')
  })
})

describe('local wording and dates', () => {
  it('names a day, with the year only when it is another one', () => {
    expect(formatDay('2026-12-20', '2026-12-26', 'nb')).toBe('Søndag 20. desember')
    expect(formatDay('2025-12-20', '2026-12-26', 'nb')).toBe('Lørdag 20. desember 2025')
  })

  it('uses the right page forms', () => {
    expect(pageWord(1, 'nb')).toBe('side')
    expect(pageWord(2, 'nb')).toBe('sider')
    expect(pageWord(1, 'en')).toBe('page')
    expect(pageWord(2, 'en')).toBe('pages')
  })

  it('keeps date-only values on their calendar day', () => {
    expect(formatDate('2026-12-20', 'en')).toContain('2026')
    expect(formatDate('2026-12-20', 'nb')).toContain('2026')
    expect(formatDate('2026-12-20', 'en')).not.toBe(formatDate('2026-12-20', 'nb'))
  })
})
