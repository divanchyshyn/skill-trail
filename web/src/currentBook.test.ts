import { describe, expect, it } from 'vitest'

import { chooseBook, currentBook, restoreChoice } from './currentBook'
import type { Reading } from './types'

const books = [
  { id: 1, title: 'Månebok', finishedOn: null },
  { id: 2, title: 'Broer', finishedOn: null },
  { id: 3, title: 'Ferdig bok', finishedOn: '2026-12-01' },
]

const reading = (id: number, bookId: number, activityDate: string): Reading => ({
  id,
  bookId,
  bookTitle: '',
  activityDate,
  pages: 1,
  activeSeconds: 60,
  secondsPerPage: 60,
})

describe('the current book', () => {
  it('is the one read last by date, not the one typed in last', () => {
    const readings = [reading(1, 1, '2026-12-20'), reading(2, 2, '2026-11-02')]
    expect(currentBook(books, readings, null)?.id).toBe(1)
  })

  it('falls back to the newest unfinished book', () => {
    expect(currentBook(books, [], null)?.id).toBe(2)
    expect(currentBook(books, [reading(1, 3, '2026-12-01')], null)?.id).toBe(2)
    expect(currentBook([books[2]], [], null)).toBeNull()
  })

  it('stays as chosen here until something later is read', () => {
    const readings = [reading(1, 1, '2026-12-20')]
    const choice = chooseBook(2, readings)
    expect(currentBook(books, readings, choice)?.id).toBe(2)
    const older = [...readings, reading(2, 1, '2026-11-01')]
    expect(currentBook(books, older, choice)?.id).toBe(2)
    const later = [...readings, reading(3, 1, '2026-12-21')]
    expect(currentBook(books, later, choice)?.id).toBe(1)
  })

  it('ignores a choice that is finished or damaged', () => {
    expect(currentBook(books, [], chooseBook(3, []))?.id).toBe(2)
    expect(restoreChoice({ bookId: 'two' })).toBeNull()
    expect(restoreChoice(chooseBook(1, []))).toEqual({ bookId: 1, after: null })
  })
})
