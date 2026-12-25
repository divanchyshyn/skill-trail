import type { Copy } from '../i18n'
import type { WeekDay } from '../week'

/** One lamp for each day of this week. A day without reading is simply not lit. */
export function WeekLamps({ days, copy }: { days: WeekDay[]; copy: Copy }) {
  return (
    <ol className="week-lamps" aria-label={copy.dive.week}>
      {days.map((day) => (
        <li
          key={day.date}
          className={day.read ? 'week-lamp week-lamp-lit' : 'week-lamp'}
          aria-current={day.today ? 'date' : undefined}
          aria-label={day.read ? `${day.name}: ${copy.dive.dayRead}` : day.name}
        >
          <span aria-hidden="true">{day.letter}</span>
        </li>
      ))}
    </ol>
  )
}
