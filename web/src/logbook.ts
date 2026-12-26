import { METRES_PER_PAGE } from './depth'
import { sortOldestFirst } from './readingHistory'
import type { Reading } from './types'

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
