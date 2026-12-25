import type { Book, Reading } from './types'

/** Place of a reading in time: its date, and its number among readings on that date. */
type Moment = Pick<Reading, 'activityDate' | 'id'>

/** A book picked on this device, and the latest reading there was at that moment. */
export interface BookChoice {
  bookId: number
  after: Moment | null
}

export const BOOK_CHOICE_KEY = 'book'

const isLater = (a: Moment, b: Moment): boolean =>
  a.activityDate === b.activityDate ? a.id > b.id : a.activityDate > b.activityDate

function latest(readings: readonly Reading[]): Reading | null {
  return readings.reduce<Reading | null>(
    (best, reading) => (best && isLater(best, reading) ? best : reading),
    null,
  )
}

export function chooseBook(bookId: number, readings: readonly Reading[]): BookChoice {
  const last = latest(readings)
  return { bookId, after: last && { activityDate: last.activityDate, id: last.id } }
}

export function restoreChoice(stored: unknown): BookChoice | null {
  if (typeof stored !== 'object' || stored === null) return null
  const { bookId, after } = stored as Partial<BookChoice>
  return typeof bookId === 'number' ? { bookId, after: after ?? null } : null
}

/**
 * The book Start reads in: the one picked here, until a later reading says
 * otherwise; then the one read last. A finished book is never suggested.
 */
export function currentBook(
  books: readonly Book[],
  readings: readonly Reading[],
  choice: BookChoice | null,
): Book | null {
  const open = books.filter((book) => book.finishedOn === null)
  const last = latest(readings)
  const choiceHolds = choice && (!last || (choice.after && !isLater(last, choice.after)))
  if (choiceHolds) {
    const chosen = open.find((book) => book.id === choice.bookId)
    if (chosen) return chosen
  }
  return open.find((book) => book.id === last?.bookId) ?? open.at(-1) ?? null
}
