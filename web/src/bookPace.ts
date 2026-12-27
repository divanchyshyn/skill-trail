import { sortOldestFirst, titlesOf } from './logbook'
import type { Book, Reading } from './types'

export interface PacePoint {
  id: number
  date: string
  pages: number
  /** The middle of the reading, counted in pages from the start of the book here. */
  at: number
  secondsPerPage: number
}

export interface BookPace {
  bookId: number
  title: string
  pages: number
  /** All seconds divided by all pages, never an average of averages. */
  secondsPerPage: number
  points: PacePoint[]
}

/** Time per page in each book, the book read last first. */
export function paceByBook(readings: Reading[], all: Book[]): BookPace[] {
  const titles = titlesOf(all)
  const books = new Map<number, BookPace & { seconds: number }>()
  for (const reading of sortOldestFirst(readings)) {
    const book = books.get(reading.bookId) ?? {
      bookId: reading.bookId,
      title: titles.get(reading.bookId) ?? '',
      pages: 0,
      seconds: 0,
      secondsPerPage: 0,
      points: [],
    }
    books.delete(reading.bookId)
    books.set(reading.bookId, book)
    book.points.push({
      id: reading.id,
      date: reading.activityDate,
      pages: reading.pages,
      at: book.pages + (reading.pages + 1) / 2,
      secondsPerPage: reading.secondsPerPage,
    })
    book.pages += reading.pages
    book.seconds += reading.activeSeconds
    book.secondsPerPage = book.seconds / book.pages
  }
  return [...books.values()].reverse()
}

export interface PaceScale {
  bottom: number
  top: number
  ticks: number[]
}

const STEPS = [15, 30, 60, 120, 300, 600, 1200]
const MOST_STEPS = 4
/** A clock left running must not press all other readings flat against the bottom. */
const HIGHEST_TIMES_MIDDLE = 2.5

/** One scale for all books, so that their pictures can be compared. */
export function paceScale(books: BookPace[]): PaceScale {
  const values = books
    .flatMap((book) => book.points.map((point) => point.secondsPerPage))
    .sort((a, b) => a - b)
  if (values.length === 0) return { bottom: 0, top: 60, ticks: [0, 60] }
  const lowest = values[0]
  const highest = Math.min(
    values[values.length - 1],
    values[Math.floor(values.length / 2)] * HIGHEST_TIMES_MIDDLE,
  )
  const fits = (step: number) =>
    Math.ceil(highest / step) - Math.floor(lowest / step) <= MOST_STEPS
  const step = STEPS.find(fits) ?? STEPS[STEPS.length - 1]
  const bottom = Math.floor(lowest / step) * step
  const top = Math.max(Math.ceil(highest / step) * step, bottom + step)
  const ticks: number[] = []
  for (let tick = bottom; tick <= top; tick += step) ticks.push(tick)
  return { bottom, top, ticks }
}

/** Fewer readings than this say nothing about a direction. */
const FEWEST_FOR_TREND = 5
const TREND_STEPS = 48

/**
 * The even line through the readings. Each place is the time per page around it,
 * where near readings count most and long readings count for all their pages.
 */
export function paceTrend(
  { points, pages }: BookPace,
  highest: number,
): { at: number; secondsPerPage: number }[] {
  if (points.length < FEWEST_FOR_TREND) return []
  const reach = Math.min(12, Math.max(2.5, pages / 8))
  const first = points[0].at
  const last = points[points.length - 1].at
  return Array.from({ length: TREND_STEPS + 1 }, (_, index) => {
    const at = first + ((last - first) * index) / TREND_STEPS
    let seconds = 0
    let weights = 0
    for (const point of points) {
      const weight = point.pages * Math.exp(-(((point.at - at) / reach) ** 2) / 2)
      seconds += weight * Math.min(highest, point.secondsPerPage)
      weights += weight
    }
    return { at, secondsPerPage: seconds / weights }
  })
}

/** The reading closest to a place in the book. */
export function nearestPoint(points: PacePoint[], at: number): PacePoint {
  return points.reduce((best, point) =>
    Math.abs(point.at - at) < Math.abs(best.at - at) ? point : best,
  )
}
