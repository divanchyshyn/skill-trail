import { describe, expect, it } from 'vitest'

import { nearestPoint, paceByBook, paceScale, paceTrend } from './bookPace'
import { newBook } from './demo/fakeServer'
import type { Reading } from './types'

const books = [newBook(1, 'Bok 1'), newBook(2, 'Bok 2')]

let id = 0
const reading = (bookId: number, activityDate: string, secondsPerPage = 240, pages = 1): Reading => ({
  id: (id += 1),
  bookId,
  activityDate,
  pages,
  activeSeconds: secondsPerPage * pages,
  secondsPerPage,
})

const book = (...seconds: number[]) =>
  paceByBook(seconds.map((value) => reading(1, '2026-12-01', value)), books)[0]

describe('time per page in each book', () => {
  it('puts the book read last first and counts pages from the start of each', () => {
    const paces = paceByBook(
      [
        reading(2, '2026-12-03', 200),
        reading(1, '2026-12-01', 300),
        reading(1, '2026-12-02', 240, 3),
        reading(2, '2026-12-04', 220),
        reading(1, '2026-12-03', 180),
      ],
      books,
    )
    expect(paces.map(({ title, pages }) => [title, pages])).toEqual([
      ['Bok 2', 2],
      ['Bok 1', 5],
    ])
    expect(paces[1].points.map(({ at }) => at)).toEqual([1, 3, 5])
  })

  it('divides all seconds by all pages', () => {
    const [only] = paceByBook(
      [reading(1, '2026-12-01', 600), reading(1, '2026-12-02', 240, 2)],
      books,
    )
    expect(only.secondsPerPage).toBe(360)
  })
})

describe('the scale', () => {
  it('has whole steps around all readings', () => {
    expect(paceScale([book(205, 251)])).toEqual({ bottom: 195, top: 255, ticks: [195, 210, 225, 240, 255] })
    expect(paceScale([book(205), book(400)]).ticks).toEqual([180, 240, 300, 360, 420])
  })

  it('is not stretched by a clock that was left running', () => {
    expect(paceScale([book(200, 210, 220, 230, 3600)]).top).toBe(600)
  })

  it('works for equal readings and for none', () => {
    expect(paceScale([book(240, 240)])).toEqual({ bottom: 240, top: 255, ticks: [240, 255] })
    expect(paceScale([]).ticks).toEqual([0, 60])
  })
})

describe('the even line', () => {
  it('needs some readings before it says anything', () => {
    expect(paceTrend(book(300, 280, 260, 240), 600)).toEqual([])
  })

  it('stays level for equal readings and follows a steady change', () => {
    for (const { secondsPerPage } of paceTrend(book(240, 240, 240, 240, 240), 600)) {
      expect(secondsPerPage).toBeCloseTo(240)
    }
    const line = paceTrend(book(400, 380, 360, 340, 320, 300, 280, 260), 600)
    expect(line[0].at).toBe(1)
    expect(line[line.length - 1].at).toBe(8)
    for (let index = 1; index < line.length; index += 1) {
      expect(line[index].secondsPerPage).toBeLessThan(line[index - 1].secondsPerPage)
    }
  })

  it('counts a reading above the scale as its top', () => {
    const highest = Math.max(
      ...paceTrend(book(240, 240, 3600, 240, 240), 480).map((place) => place.secondsPerPage),
    )
    expect(highest).toBeLessThan(480)
  })
})

it('finds the reading nearest to a finger', () => {
  const { points } = book(200, 210, 220)
  expect(nearestPoint(points, 2.4).secondsPerPage).toBe(210)
  expect(nearestPoint(points, -5).secondsPerPage).toBe(200)
})
