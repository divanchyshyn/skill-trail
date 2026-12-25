import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { api } from '../api'
import { PICTURE_KEY } from '../components/DiveScene'
import { ReadingFields } from '../components/ReadingFields'
import { readStored } from '../device'
import { waterAt } from '../dive/water'
import { formatDuration, formatNumber, localeFor, pageWord } from '../format'
import type { Copy } from '../i18n'
import { loggedDays, type LoggedDay, type LoggedReading } from '../logbook'
import type { Book, Language, Reading } from '../types'
import './looks.css'

interface LookProps {
  look: 'a' | 'b'
  readings: Reading[]
  books: Book[]
  today: string
  copy: Copy
  language: Language
  onRefresh: () => Promise<void>
}

const utc = (date: string) => new Date(`${date}T00:00:00Z`)
const part = (date: string, language: Language, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(localeFor(language), { ...options, timeZone: 'UTC' }).format(utc(date))
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** The dive's own colour of the water at this depth, a little darker so words stay readable. */
function water(metres: number): string {
  const rgb = waterAt(Math.max(14, metres)).ambient.map((light) =>
    Math.round(255 * Math.min(1, light * 0.42) ** (1 / 2.2)),
  )
  return `rgb(${rgb.join(' ')})`
}

export function HistoryLooks({ look, readings, books, today, copy, language, onRefresh }: LookProps) {
  const [open, setOpen] = useState<LoggedReading | null>(null)
  const days = useMemo(() => loggedDays(readings), [readings])
  const shared = { days, copy, language, onOpen: setOpen }
  return (
    <>
      {look === 'a' ? <WaterColumn {...shared} /> : <DayByDay {...shared} />}
      {open && (
        <Sheet onClose={() => setOpen(null)}>
          <h2 tabIndex={-1} autoFocus>{copy.workspace.editReadingTitle}</h2>
          <ReadingFields
            uid="edit"
            copy={copy}
            books={books}
            today={today}
            reading={open}
            onSubmit={async (next) => {
              await api.updateReading(open.id, next)
              setOpen(null)
              await onRefresh()
            }}
            onUnauthorized={() => {}}
            onCancel={() => setOpen(null)}
          />
          <button type="button" className="quiet-button sheet-delete">
            {copy.workspace.deleteReading}
          </button>
        </Sheet>
      )}
    </>
  )
}

function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  return (
    <dialog ref={dialog} className="sheet" onClose={onClose}>
      {children}
    </dialog>
  )
}

interface LogProps {
  days: LoggedDay[]
  copy: Copy
  language: Language
  onOpen: (reading: LoggedReading) => void
}

/** Direction A: the way down, with the surface above and the boat below. */
function WaterColumn({ days, copy, language, onOpen }: LogProps) {
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => window.scrollTo(0, document.documentElement.scrollHeight))
    return () => cancelAnimationFrame(frame)
  }, [])
  const picture = readStored(PICTURE_KEY)
  const last = days.at(-1)?.readings.at(-1)?.depth ?? 0
  return (
    <div className="column">
      <p className="column-surface" style={{ background: water(0) }}>
        0 m
      </p>
      <ol>
        {days.map((day) => {
          const end = day.readings.at(-1)!.depth
          const start = end - day.pages * 10
          return (
            <li
              key={day.date}
              className="column-day"
              style={{ background: `linear-gradient(${water(start)}, ${water(end)})` }}
            >
              <h2>
                {capital(part(day.date, language, { weekday: 'long', day: 'numeric', month: 'long' }))}
              </h2>
              <ol>
                {day.readings.map((reading, index) => (
                  <li key={reading.id}>
                    <button
                      type="button"
                      className="column-row"
                      aria-label={`${copy.workspace.editReading}: ${reading.bookTitle}, ${formatDuration(reading.secondsPerPage)}`}
                      onClick={() => onOpen(reading)}
                    >
                      <span className="column-depth">{formatNumber(reading.depth, language)} m</span>
                      <span className="column-book">
                        {reading.bookId !== day.readings[index - 1]?.bookId && reading.bookTitle}
                        {reading.pages > 1 && (
                          <small>
                            {reading.pages} {pageWord(reading.pages, language)}
                          </small>
                        )}
                      </span>
                      <span className="column-time">{formatDuration(reading.secondsPerPage)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </li>
          )
        })}
      </ol>
      <div className="column-boat" style={{ background: water(last) }}>
        {typeof picture === 'string' && <img src={picture} alt="" />}
      </div>
    </div>
  )
}

/** Direction B: one line per day, the newest first, with the page times side by side. */
function DayByDay({ days, language, onOpen }: LogProps) {
  const months = new Map<string, LoggedDay[]>()
  for (const day of [...days].reverse()) {
    const month = day.date.slice(0, 7)
    months.set(month, [...(months.get(month) ?? []), day])
  }
  return (
    <div className="days">
      {[...months.values()].map((list) => {
        const pages = list.reduce((sum, day) => sum + day.pages, 0)
        return (
          <section key={list[0].date}>
            <h2>
              {capital(part(list[0].date, language, { month: 'long', year: 'numeric' }))}
              <span>
                {pages} {pageWord(pages, language)}
              </span>
            </h2>
            <ol>
              {list.map((day) => {
                const books = [...new Set(day.readings.map((reading) => reading.bookId))]
                return (
                  <li key={day.date} className="day">
                    <time dateTime={day.date}>
                      <b>{part(day.date, language, { day: 'numeric' }).replace('.', '')}</b>
                      {part(day.date, language, { weekday: 'short' }).replace('.', '')}
                    </time>
                    <div>
                      {books.map((book) => {
                        const own = day.readings.filter((reading) => reading.bookId === book)
                        return (
                          <div key={book}>
                            <p>{own[0].bookTitle}</p>
                            <ul>
                              {own.map((reading) => (
                                <li key={reading.id}>
                                  <button type="button" onClick={() => onOpen(reading)}>
                                    {formatDuration(reading.secondsPerPage)}
                                    {reading.pages > 1 && (
                                      <small>
                                        × {reading.pages}
                                      </small>
                                    )}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )
                      })}
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>
        )
      })}
    </div>
  )
}
