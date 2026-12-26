import { describe, expect, it } from 'vitest'

import { newBook } from './demo/fakeServer'
import { withWaiting } from './logbook'
import type { WaitingReading } from './readingSession'
import { isNearlyRead, stationAt, stationsOf } from './stations'
import type { Book, Reading } from './types'

let nextId = 1
const read = (bookId: number, activityDate: string, pages = 1): Reading => ({
  id: nextId++,
  bookId,
  bookTitle: '',
  activityDate,
  pages,
  activeSeconds: 240 * pages,
  secondsPerPage: 240,
})
const wait = (bookId: number, activityDate: string): WaitingReading => ({
  requestId: `w${nextId++}`,
  bookId,
  activityDate,
  pages: 1,
  activeSeconds: 240,
})
const places = (books: Book[], readings: Reading[], waiting: WaitingReading[] = []) =>
  stationsOf(books, withWaiting(readings, waiting)).map(({ book, depth }) => [book.id, depth])

describe('the station of a finished book', () => {
  it('stands where its last page was read, whatever was read later that day', () => {
    const books = [newBook(1, 'Månebok', '2026-12-20'), newBook(2, 'Boka om broer')]
    const readings = [read(1, '2026-12-19', 3), read(1, '2026-12-20', 2), read(2, '2026-12-20', 4)]
    expect(places(books, readings)).toEqual([[1, 50]])
  })

  it('does not move when the finish is noted days later, or when the book is read again', () => {
    const books = [newBook(1, 'Månebok', '2026-12-21')]
    const readings = [read(1, '2026-12-19', 3), read(2, '2026-12-20', 4), read(1, '2026-12-23', 5)]
    expect(places(books, readings)).toEqual([[1, 30]])
  })

  it('follows a correction, and counts pages on their way to the server', () => {
    const books = [newBook(1, 'Månebok', '2026-12-21')]
    const readings = [read(2, '2026-12-19', 2), read(1, '2026-12-20', 2)]
    expect(places(books, readings, [wait(1, '2026-12-21')])).toEqual([[1, 50]])
    expect(places(books, readings.slice(1))).toEqual([[1, 20]])
  })

  it('is where the boat was that day when no page of the book is known', () => {
    const books = [newBook(1, 'Månebok', '2026-12-20'), newBook(2, 'Boka om broer', '2026-12-01')]
    const readings = [read(3, '2026-12-19', 2), read(3, '2026-12-20'), read(3, '2026-12-21')]
    expect(places(books, readings)).toEqual([
      [2, 0],
      [1, 30],
    ])
  })

  it('is not there for a book that is still being read', () => {
    expect(places([newBook(1, 'Månebok')], [read(1, '2026-12-20')])).toEqual([])
  })
})

describe('the station at a depth', () => {
  it('is the one of the book finished last', () => {
    const books = [
      newBook(1, 'Månebok', '2026-12-21'),
      newBook(2, 'Boka om broer', '2026-12-20'),
    ]
    const stations = stationsOf(books, [read(3, '2026-12-20', 4)])
    expect(stationAt(stations, 40)?.book.id).toBe(1)
    expect(stationAt(stations, 30)).toBeNull()
  })
})

describe('a book that is nearly read', () => {
  it('needs a known number of pages', () => {
    const book = { ...newBook(1, 'Månebok'), pages: 50 }
    expect(isNearlyRead(book, 39)).toBe(false)
    expect(isNearlyRead(book, 40)).toBe(true)
    expect(isNearlyRead({ ...book, pages: null }, 400)).toBe(false)
  })
})
