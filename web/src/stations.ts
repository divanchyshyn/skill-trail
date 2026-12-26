import { METRES_PER_PAGE } from './depth'
import { sortOldestFirst } from './logbook'
import type { WaitingReading } from './readingSession'
import type { Book, Reading } from './types'

/** The research station of a finished book. */
export interface Station {
  book: Book
  /** How deep the boat was when the book was finished. */
  depth: number
}

/**
 * A station for every finished book, from the surface down. It stands where the
 * last page of the book was read, up to the day it was finished. A book without
 * such a page has its station where the boat was at the end of that day. Nothing
 * of this is stored, so it follows every correction.
 */
export function stationsOf(
  books: readonly Book[],
  readings: Reading[],
  waiting: readonly WaitingReading[],
): Station[] {
  let depth = 0
  const steps = [...sortOldestFirst(readings), ...waiting]
    .sort((left, right) => left.activityDate.localeCompare(right.activityDate))
    .map(({ bookId, activityDate, pages }) => {
      depth += pages * METRES_PER_PAGE
      return { bookId, activityDate, depth }
    })
  return books
    .flatMap((book) => {
      const { finishedOn } = book
      if (finishedOn === null) return []
      const until = steps.filter(({ activityDate }) => activityDate <= finishedOn)
      const last = until.filter(({ bookId }) => bookId === book.id).at(-1) ?? until.at(-1)
      return [{ book, finishedOn, depth: last?.depth ?? 0 }]
    })
    .sort(
      (left, right) =>
        left.depth - right.depth ||
        left.finishedOn.localeCompare(right.finishedOn) ||
        left.book.id - right.book.id,
    )
    .map(({ book, depth }) => ({ book, depth }))
}

/** The station at exactly this depth. If two books were finished there, it is the later one. */
export function stationAt(stations: readonly Station[], depth: number): Station | null {
  return stations.filter((station) => station.depth === depth).at(-1) ?? null
}

/** A book this far read is probably finished soon. The library also counts pages without a story. */
const NEARLY = 0.8

export function isNearlyRead(book: Book, pagesRead: number): boolean {
  return book.pages !== null && pagesRead >= NEARLY * book.pages
}
