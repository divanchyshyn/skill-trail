import { METRES_PER_PAGE } from './depth'
import type { WaitingReading } from './readingSession'
import type { Book, Reading } from './types'

/** A reading only has the number of its book. */
export function titlesOf(books: Book[]): Map<number, string> {
  return new Map(books.map(({ id, title }) => [id, title]))
}

export function sortOldestFirst(readings: Reading[]): Reading[] {
  return [...readings].sort(
    (left, right) => left.activityDate.localeCompare(right.activityDate) || left.id - right.id,
  )
}

/** The same with the pages still on their way to the server. One of those can be from an earlier day. */
export function withWaiting(
  readings: Reading[],
  waiting: readonly WaitingReading[],
): (Reading | WaitingReading)[] {
  return [...sortOldestFirst(readings), ...waiting].sort((left, right) =>
    left.activityDate.localeCompare(right.activityDate),
  )
}

export interface LoggedReading extends Reading {
  /** How deep the boat was when the reading ended. */
  depth: number
}

export interface LoggedDay {
  date: string
  /** The depth in the morning and in the evening. */
  from: number
  to: number
  readings: LoggedReading[]
}

/** The readings day by day, oldest first, each with the depth it reached. */
export function loggedDays(readings: Reading[]): LoggedDay[] {
  const days: LoggedDay[] = []
  let depth = 0
  for (const reading of sortOldestFirst(readings)) {
    let day = days.at(-1)
    if (day?.date !== reading.activityDate) {
      day = { date: reading.activityDate, from: depth, to: depth, readings: [] }
      days.push(day)
    }
    depth += reading.pages * METRES_PER_PAGE
    day.to = depth
    day.readings.push({ ...reading, depth })
  }
  return days
}
