import { useMemo, useState } from 'react'

import { ApiError, api } from '../api'
import { readStored } from '../device'
import { waterColour } from '../dive/waterColour'
import { formatDay, formatDuration, formatNumber, pageWord } from '../format'
import type { Copy } from '../i18n'
import { loggedDays, type LoggedReading } from '../logbook'
import type { Book, Language, NewReading, Reading } from '../types'
import { PICTURE_KEY } from './DiveScene'
import { ReadingFields } from './ReadingFields'
import { Sheet } from './Sheet'

/** Darker than the dive itself, so that words are easy to read in shallow water too. */
const LIGHT = 0.42
/** Closer to the surface the camera's picture is grey. */
const SHALLOWEST = 14

const water = (metres: number) => waterColour(Math.max(SHALLOWEST, metres), LIGHT)

type Message = 'readingUpdated' | 'readingDeleted' | 'readingMissing'

interface HistoryPageProps {
  readings: Reading[]
  books: Book[]
  today: string
  copy: Copy
  language: Language
  onRefresh: () => Promise<void>
  onUnauthorized: () => void
}

/**
 * Every page read, as the way down: the surface above, the boat below. It opens
 * at the boat, and scrolling up goes back in time.
 */
export function HistoryPage({
  readings,
  books,
  today,
  copy,
  language,
  onRefresh,
  onUnauthorized,
}: HistoryPageProps) {
  const [editingId, setEditingId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)

  const days = useMemo(() => loggedDays(readings), [readings])
  const editing = readings.find((reading) => reading.id === editingId)
  const picture = readStored(PICTURE_KEY)

  function open(reading: Reading) {
    setEditingId(reading.id)
    setDeleteFailed(false)
    setMessage(null)
  }

  /** The change is stored, or the reading turned out to be gone. */
  async function done(result: Message) {
    setEditingId(null)
    setMessage(result)
    await onRefresh()
  }

  async function save(reading: Reading, next: NewReading) {
    try {
      await api.updateReading(reading.id, next)
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error
      return done('readingMissing')
    }
    return done('readingUpdated')
  }

  async function remove(reading: Reading) {
    if (deleting || !window.confirm(copy.workspace.deleteReadingConfirm)) return
    setDeleting(true)
    setDeleteFailed(false)
    try {
      await api.deleteReading(reading.id)
      await done('readingDeleted')
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onUnauthorized()
      else if (error instanceof ApiError && error.status === 404) await done('readingMissing')
      else setDeleteFailed(true)
    } finally {
      setDeleting(false)
    }
  }

  function row(reading: LoggedReading, sameBook: boolean) {
    return (
      <button
        type="button"
        className="reading-row"
        aria-haspopup="dialog"
        onClick={() => open(reading)}
      >
        <span className="reading-depth">{formatNumber(reading.depth, language)} m</span>{' '}
        <span className="reading-what">
          <span className={sameBook ? 'visually-hidden' : undefined}>{reading.bookTitle} </span>
          <small className={reading.pages === 1 ? 'visually-hidden' : undefined}>
            {formatNumber(reading.pages, language)} {pageWord(reading.pages, language)}
          </small>
        </span>{' '}
        <span className="reading-pace">
          {formatDuration(reading.secondsPerPage)}{' '}
          <span className="visually-hidden">{copy.progress.perPage}</span>
        </span>
      </button>
    )
  }

  return (
    <>
      {readings.length === 0 ? (
        <p className="empty-note">{copy.workspace.historyEmpty}</p>
      ) : (
        <div className="way-down">
          <p className="way-down-surface" style={{ background: water(0) }}>
            0 m
          </p>
          <ol>
            {days.map((day) => (
              <li
                key={day.date}
                className="way-down-day"
                style={{ background: `linear-gradient(${water(day.from)}, ${water(day.to)})` }}
              >
                <h2>
                  <time dateTime={day.date}>{formatDay(day.date, today, language)}</time>
                </h2>
                <ol>
                  {day.readings.map((reading, index) => (
                    <li key={reading.id}>
                      {row(reading, reading.bookId === day.readings[index - 1]?.bookId)}
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>
          <div
            className="way-down-boat"
            style={{ background: water(days[days.length - 1].to) }}
          >
            {typeof picture === 'string' && picture.startsWith('data:image/') && (
              <img src={picture} alt="" />
            )}
            <p>{copy.workspace.historyHint}</p>
          </div>
        </div>
      )}

      {message && (
        <p
          className="page-message"
          role={message === 'readingMissing' ? 'alert' : 'status'}
        >
          {copy.workspace[message]}
        </p>
      )}

      {editing && (
        <Sheet
          key={editing.id}
          title={copy.workspace.editReadingTitle}
          onClose={() => setEditingId(null)}
        >
          <ReadingFields
            uid="edit-reading"
            copy={copy}
            books={books}
            today={today}
            reading={editing}
            onSubmit={(next) => save(editing, next)}
            onUnauthorized={onUnauthorized}
            onCancel={() => setEditingId(null)}
          />
          {deleteFailed && (
            <p className="form-error" role="alert">
              {copy.workspace.deleteReadingFailed}
            </p>
          )}
          <button
            type="button"
            className="quiet-button"
            onClick={() => void remove(editing)}
            disabled={deleting}
          >
            {deleting ? copy.workspace.deleting : copy.workspace.deleteReading}
          </button>
        </Sheet>
      )}
    </>
  )
}
