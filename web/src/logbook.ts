import { METRES_PER_PAGE } from './depth'
import { sortOldestFirst } from './readingHistory'
import type { Reading } from './types'

export interface LoggedReading extends Reading {
  /** How deep the boat was when the reading ended. */
  depth: number
}

export interface LoggedDay {
  date: string
  pages: number
  readings: LoggedReading[]
}

/** The readings day by day, oldest first, each with the depth it reached. */
export function loggedDays(readings: Reading[]): LoggedDay[] {
  const days: LoggedDay[] = []
  let pages = 0
  for (const reading of sortOldestFirst(readings)) {
    pages += reading.pages
    let day = days.at(-1)
    if (day?.date !== reading.activityDate) {
      day = { date: reading.activityDate, pages: 0, readings: [] }
      days.push(day)
    }
    day.pages += reading.pages
    day.readings.push({ ...reading, depth: pages * METRES_PER_PAGE })
  }
  return days
}
