import { useEffect, useState } from 'react'

const REFRESH_MS = 30_000

export function osloDate(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Oslo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** Re-reads the Oslo calendar date while a page stays open across midnight. */
export function useOsloDate(): string {
  const [date, setDate] = useState(() => osloDate(new Date()))

  useEffect(() => {
    const update = () => {
      const next = osloDate(new Date())
      setDate((previous) => (previous === next ? previous : next))
    }
    const interval = window.setInterval(update, REFRESH_MS)
    const onFocus = () => update()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') update()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return date
}
