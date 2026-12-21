import { useEffect, useState } from 'react'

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

export function msUntilNextOsloDate(now: Date): number {
  const current = osloDate(now)
  const start = now.getTime()
  let low = start
  let high = start + 25 * 60 * 60 * 1000
  while (high - low > 1_000) {
    const middle = Math.floor((low + high) / 2)
    if (osloDate(new Date(middle)) === current) low = middle
    else high = middle
  }
  return Math.max(0, high - start)
}

/** Re-reads the Oslo calendar date while a page stays open across midnight. */
export function useOsloDate(): string {
  const [date, setDate] = useState(() => osloDate(new Date()))

  useEffect(() => {
    let timer: number | undefined

    function schedule() {
      if (timer !== undefined) window.clearTimeout(timer)
      const now = new Date()
      const delay = Math.max(1_000, msUntilNextOsloDate(now) + 100)
      timer = window.setTimeout(update, delay)
    }

    function update() {
      const next = osloDate(new Date())
      setDate((previous) => (previous === next ? previous : next))
      schedule()
    }

    schedule()
    const onFocus = () => update()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') update()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      if (timer !== undefined) window.clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return date
}
