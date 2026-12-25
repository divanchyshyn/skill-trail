import { localeFor } from './format'
import type { Language } from './types'

export interface WeekDay {
  date: string
  read: boolean
  today: boolean
  letter: string
  name: string
}

/** The week from Monday to Sunday that holds `today`. */
export function weekOf(today: string, readingDates: Iterable<string>, language: Language): WeekDay[] {
  const read = new Set(readingDates)
  const monday = new Date(`${today}T00:00:00Z`)
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7))
  const locale = localeFor(language)
  const letter = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' })
  const name = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' })
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday)
    day.setUTCDate(day.getUTCDate() + index)
    const date = day.toISOString().slice(0, 10)
    return {
      date,
      read: read.has(date),
      today: date === today,
      letter: letter.format(day),
      name: name.format(day),
    }
  })
}
