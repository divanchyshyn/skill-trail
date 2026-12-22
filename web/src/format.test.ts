import { describe, expect, it } from 'vitest'

import { dayWord, formatDate, formatDuration, pageWord, readingWord } from './format'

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

describe('local wording and dates', () => {
  it('uses the right day and page forms', () => {
    expect(dayWord(1, 'nb')).toBe('dag')
    expect(dayWord(2, 'nb')).toBe('dager')
    expect(dayWord(1, 'en')).toBe('day')
    expect(dayWord(2, 'en')).toBe('days')
    expect(pageWord(1, 'nb')).toBe('side')
    expect(pageWord(2, 'nb')).toBe('sider')
    expect(pageWord(1, 'en')).toBe('page')
    expect(pageWord(2, 'en')).toBe('pages')
    expect(readingWord(1, 'nb')).toBe('lesing')
    expect(readingWord(2, 'nb')).toBe('lesinger')
    expect(readingWord(1, 'en')).toBe('reading')
    expect(readingWord(2, 'en')).toBe('readings')
  })

  it('keeps date-only values on their calendar day', () => {
    expect(formatDate('2026-12-20', 'en')).toContain('2026')
    expect(formatDate('2026-12-20', 'nb')).toContain('2026')
    expect(formatDate('2026-12-20', 'en')).not.toBe(formatDate('2026-12-20', 'nb'))
  })
})
