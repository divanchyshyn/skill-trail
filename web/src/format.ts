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

export function dayWord(count: number, language: Language): string {
  if (language === 'nb') return count === 1 ? 'dag' : 'dager'
  return count === 1 ? 'day' : 'days'
}

export function pageWord(count: number, language: Language): string {
  if (language === 'nb') return count === 1 ? 'side' : 'sider'
  return count === 1 ? 'page' : 'pages'
}

export function readingWord(count: number, language: Language): string {
  if (language === 'nb') return count === 1 ? 'lesing' : 'lesinger'
  return count === 1 ? 'reading' : 'readings'
}
