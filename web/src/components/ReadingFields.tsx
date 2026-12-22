import { useState, type FormEvent } from 'react'

import { ApiError } from '../api'
import type { Copy } from '../i18n'
import type { Book, NewReading } from '../types'

interface ReadingFieldsProps {
  uid: string
  copy: Copy
  books: Book[]
  today: string
  fixedDefaultDate?: string
  initialBookId?: number
  initialDate?: string
  initialPages?: number
  initialSeconds: number
  submitLabel: string
  onSubmit: (reading: NewReading) => Promise<void>
  onUnauthorized: () => void
  onCancel?: () => void
  cancelLabel?: string
}

type ReadingFieldError =
  | 'bookRequired'
  | 'dateRequired'
  | 'dateFuture'
  | 'pagesInvalid'
  | 'minutesInvalid'
  | 'secondsInvalid'
  | 'timeInvalid'
  | 'saveFailed'

function initialTimeParts(seconds: number): { minutes: string; seconds: string } {
  const safeSeconds = Math.max(0, Math.floor(seconds))
  return {
    minutes: String(Math.floor(safeSeconds / 60)),
    seconds: String(safeSeconds % 60),
  }
}

export function ReadingFields({
  uid,
  copy,
  books,
  today,
  fixedDefaultDate,
  initialBookId,
  initialDate,
  initialPages,
  initialSeconds,
  submitLabel,
  onSubmit,
  onUnauthorized,
  onCancel,
  cancelLabel,
}: ReadingFieldsProps) {
  const initialTime = initialTimeParts(initialSeconds)
  const [chosenBookId, setChosenBookId] = useState(
    initialBookId === undefined ? '' : String(initialBookId),
  )
  const [date, setDate] = useState(fixedDefaultDate ?? initialDate ?? '')
  const [pages, setPages] = useState(
    initialPages === undefined ? '' : String(initialPages),
  )
  const [minutes, setMinutes] = useState(initialTime.minutes)
  const [seconds, setSeconds] = useState(initialTime.seconds)
  const [error, setError] = useState<ReadingFieldError | null>(null)
  const [notice, setNotice] = useState(false)
  const [saving, setSaving] = useState(false)

  const chosenStillExists = books.some((book) => String(book.id) === chosenBookId)
  const selectedBookId = chosenStillExists ? chosenBookId : books[0] ? String(books[0].id) : ''
  const effectiveDate = fixedDefaultDate === undefined ? date || today : date
  const errorId = `${uid}-error`
  const noticeId = `${uid}-notice`

  function parseReading(): NewReading | ReadingFieldError {
    const bookId = Number(selectedBookId)
    if (!Number.isInteger(bookId) || bookId <= 0) return 'bookRequired'
    if (!effectiveDate) return 'dateRequired'
    if (effectiveDate > today) return 'dateFuture'

    if (!/^\d+$/.test(pages.trim())) return 'pagesInvalid'
    const pageCount = Number(pages)
    if (pageCount < 1 || pageCount > 2_147_483_647) return 'pagesInvalid'

    if (!/^\d+$/.test(minutes.trim())) return 'minutesInvalid'
    if (!/^\d+$/.test(seconds.trim()) || Number(seconds) > 59) return 'secondsInvalid'
    const totalSeconds = Number(minutes) * 60 + Number(seconds)
    if (
      !Number.isFinite(totalSeconds) ||
      totalSeconds < 1 ||
      totalSeconds > 2_147_483_647
    ) {
      return 'timeInvalid'
    }

    return {
      bookId,
      activityDate: effectiveDate,
      pages: pageCount,
      activeSeconds: totalSeconds,
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const result = parseReading()
    if (typeof result === 'string') {
      setError(result)
      setNotice(false)
      return
    }

    setSaving(true)
    setError(null)
    setNotice(false)
    try {
      await onSubmit(result)
      setDate(fixedDefaultDate ?? '')
      setPages('')
      setMinutes('0')
      setSeconds('0')
      setNotice(true)
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        onUnauthorized()
        return
      }
      if (requestError instanceof ApiError && requestError.code === 'validation_error') {
        setError('saveFailed')
      } else {
        setError('saveFailed')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="reading-form" onSubmit={handleSubmit} noValidate>
      {books.length === 0 && <p className="form-note">{copy.adult.booksEmpty}</p>}

      <div className="field-grid">
        <div className="field field-book">
          <label htmlFor={`${uid}-book`}>{copy.adult.bookLabel}</label>
          <select
            id={`${uid}-book`}
            value={selectedBookId}
            onChange={(event) => {
              setChosenBookId(event.target.value)
              setNotice(false)
            }}
            disabled={books.length === 0 || saving}
          >
            {books.length === 0 ? (
              <option value="">{copy.adult.noBookOption}</option>
            ) : (
              books.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.title}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="field field-date">
          <label htmlFor={`${uid}-date`}>{copy.adult.dateLabel}</label>
          <input
            id={`${uid}-date`}
            type="date"
            value={effectiveDate}
            max={today}
            disabled={saving}
            onChange={(event) => {
              setDate(
                fixedDefaultDate === undefined && event.target.value === today
                  ? ''
                  : event.target.value,
              )
              setNotice(false)
            }}
          />
        </div>

        <div className="field field-pages">
          <label htmlFor={`${uid}-pages`}>{copy.adult.pagesLabel}</label>
          <input
            id={`${uid}-pages`}
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={pages}
            disabled={saving}
            onChange={(event) => {
              setPages(event.target.value)
              setNotice(false)
            }}
          />
        </div>

        <div className="field field-time">
          <label htmlFor={`${uid}-minutes`}>{copy.adult.minutesLabel}</label>
          <input
            id={`${uid}-minutes`}
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            value={minutes}
            disabled={saving}
            onChange={(event) => {
              setMinutes(event.target.value)
              setNotice(false)
            }}
          />
        </div>

        <div className="field field-time">
          <label htmlFor={`${uid}-seconds`}>{copy.adult.secondsLabel}</label>
          <input
            id={`${uid}-seconds`}
            type="number"
            inputMode="numeric"
            min="0"
            max="59"
            step="1"
            value={seconds}
            disabled={saving}
            onChange={(event) => {
              setSeconds(event.target.value)
              setNotice(false)
            }}
          />
        </div>
      </div>

      {error && (
        <p id={errorId} className="form-error" role="alert">
          {copy.adult[error]}
        </p>
      )}
      {notice && (
        <p id={noticeId} className="form-success" role="status">
          {copy.adult.readingSaved}
        </p>
      )}

      <div className="form-actions">
        <button
          className="button button-primary"
          type="submit"
          disabled={saving || books.length === 0}
        >
          {saving ? copy.adult.saving : submitLabel}
        </button>
        {onCancel && (
          <button
            className="button button-secondary"
            type="button"
            onClick={onCancel}
            disabled={saving}
          >
            {cancelLabel ?? copy.adult.cancel}
          </button>
        )}
      </div>
    </form>
  )
}
