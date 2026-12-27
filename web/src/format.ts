import type { Language } from './types'

export function localeFor(language: Language): string {
  return language === 'nb' ? 'nb-NO' : 'en-US'
}

export function formatDuration(seconds: number): string {
  const rounded = Math.max(0, Math.round(seconds))
  const minutes = Math.floor(rounded / 60)
  const remainder = rounded % 60
  return `${minutes}:${String(remainder).padStart(2, '0')}`
}

/** A long time in hours and minutes. The shorter clock form is for single pages. */
export function formatLongTime(seconds: number, language: Language): string {
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  if (hours === 0) return `${minutes} min`
  return `${formatNumber(hours, language)} ${language === 'nb' ? 't' : 'h'} ${minutes % 60} min`
}

export function formatNumber(value: number, language: Language): string {
  return new Intl.NumberFormat(localeFor(language)).format(value)
}

export function formatDate(isoDate: string, language: Language): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return new Intl.DateTimeFormat(localeFor(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

/** The day in Oslo, and the time too if it is asked for. */
export function formatMoment(moment: string, language: Language, withTime = false): string {
  return new Intl.DateTimeFormat(localeFor(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime && { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    timeZone: 'Europe/Oslo',
  }).format(new Date(moment))
}

/** A day in words: "Fredag 25. desember", with the year when it is not this year. */
export function formatDay(isoDate: string, today: string, language: Language): string {
  const text = new Intl.DateTimeFormat(localeFor(language), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: isoDate.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${isoDate}T00:00:00Z`))
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function pageWord(count: number, language: Language): string {
  if (language === 'nb') return count === 1 ? 'side' : 'sider'
  return count === 1 ? 'page' : 'pages'
}
