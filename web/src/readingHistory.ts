import type { Reading } from './types'

export const CHART_PAGE_SIZE = 12
export const HISTORY_PAGE_SIZE = 20

export type ChartRange = 'all' | '30d' | '3m' | '1y'

export function pageCount(totalItems: number, pageSize: number): number {
  return Math.max(1, Math.ceil(totalItems / pageSize))
}

export function clampPage(page: number, totalItems: number, pageSize: number): number {
  return Math.min(Math.max(0, page), pageCount(totalItems, pageSize) - 1)
}

export function sortOldestFirst(readings: Reading[]): Reading[] {
  return [...readings].sort(
    (left, right) =>
      left.activityDate.localeCompare(right.activityDate) || left.id - right.id,
  )
}

export function sortNewestFirst(readings: Reading[]): Reading[] {
  return [...readings].sort(
    (left, right) =>
      right.activityDate.localeCompare(left.activityDate) || right.id - left.id,
  )
}

export function rangeStart(today: string, range: ChartRange): string | null {
  if (range === 'all') return null
  const start = new Date(`${today}T00:00:00Z`)
  if (range === '30d') start.setUTCDate(start.getUTCDate() - 29)
  if (range === '3m') shiftCalendarMonths(start, 0, -3)
  if (range === '1y') shiftCalendarMonths(start, -1, 0)
  return start.toISOString().slice(0, 10)
}

function shiftCalendarMonths(date: Date, years: number, months: number) {
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCFullYear(date.getUTCFullYear() + years, date.getUTCMonth() + months, 1)
  const lastDayOfMonth = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate()
  date.setUTCDate(Math.min(day, lastDayOfMonth))
}

export function readingsInRange(
  readings: Reading[],
  range: ChartRange,
  today: string,
): Reading[] {
  const sorted = sortOldestFirst(readings)
  const start = rangeStart(today, range)
  if (start === null) return sorted
  return sorted.filter(
    (reading) => reading.activityDate >= start && reading.activityDate <= today,
  )
}

/** Page 0 contains the newest readings; points are returned oldest-first for plotting. */
export function chartWindow(readingsOldestFirst: Reading[], page: number): Reading[] {
  const count = readingsOldestFirst.length
  const safePage = clampPage(page, count, CHART_PAGE_SIZE)
  const end = count - safePage * CHART_PAGE_SIZE
  const start = Math.max(0, end - CHART_PAGE_SIZE)
  return readingsOldestFirst.slice(start, end)
}

/** Page 0 contains the newest readings and rows stay newest-first. */
export function historyWindow(readingsNewestFirst: Reading[], page: number): Reading[] {
  const safePage = clampPage(page, readingsNewestFirst.length, HISTORY_PAGE_SIZE)
  const start = safePage * HISTORY_PAGE_SIZE
  return readingsNewestFirst.slice(start, start + HISTORY_PAGE_SIZE)
}
