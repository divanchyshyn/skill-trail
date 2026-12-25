import { useState, type FormEvent } from 'react'

import { ApiError } from '../api'
import type { Copy } from '../i18n'
import { parseReading, type ReadingInputError } from '../readingInput'
import type { Book, NewReading, Reading } from '../types'

interface ReadingFieldsProps {
  uid: string
  copy: Copy
  books: Book[]
  today: string
  reading: Reading
  onSubmit: (reading: NewReading) => Promise<void>
  onUnauthorized: () => void
  onCancel: () => void
}

/** Corrects one saved reading. */
export function ReadingFields({
  uid,
  copy,
  books,
  today,
  reading,
  onSubmit,
  onUnauthorized,
  onCancel,
}: ReadingFieldsProps) {
  const [chosenBookId, setChosenBookId] = useState(String(reading.bookId))
  const [date, setDate] = useState(reading.activityDate)
  const [pages, setPages] = useState(String(reading.pages))
  const [minutes, setMinutes] = useState(String(Math.floor(reading.activeSeconds / 60)))
  const [seconds, setSeconds] = useState(String(reading.activeSeconds % 60))
  const [error, setError] = useState<ReadingInputError | 'saveFailed' | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const result = parseReading({ date, pages, minutes, seconds }, today)
    if (typeof result === 'string') {
      setError(result)
      return
    }

    setSaving(true)
    setError(null)
    try {
      await onSubmit({ bookId: Number(chosenBookId), ...result })
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) onUnauthorized()
      else setError('saveFailed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="reading-form" onSubmit={handleSubmit} noValidate>
      <div className="field-grid">
        <div className="field field-book">
          <label htmlFor={`${uid}-book`}>{copy.workspace.bookLabel}</label>
          <select
            id={`${uid}-book`}
            value={chosenBookId}
            onChange={(event) => setChosenBookId(event.target.value)}
            disabled={saving}
          >
            {books.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.title}
                </option>
              ))}
          </select>
        </div>

        <div className="field field-date">
          <label htmlFor={`${uid}-date`}>{copy.workspace.dateLabel}</label>
          <input
            id={`${uid}-date`}
            type="date"
            value={date}
            max={today}
            disabled={saving}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>

        <div className="field field-pages">
          <label htmlFor={`${uid}-pages`}>{copy.workspace.pagesLabel}</label>
          <input
            id={`${uid}-pages`}
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={pages}
            disabled={saving}
            onChange={(event) => setPages(event.target.value)}
          />
        </div>

        <div className="field field-time">
          <label htmlFor={`${uid}-minutes`}>{copy.workspace.minutesLabel}</label>
          <input
            id={`${uid}-minutes`}
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            value={minutes}
            disabled={saving}
            onChange={(event) => setMinutes(event.target.value)}
          />
        </div>

        <div className="field field-time">
          <label htmlFor={`${uid}-seconds`}>{copy.workspace.secondsLabel}</label>
          <input
            id={`${uid}-seconds`}
            type="number"
            inputMode="numeric"
            min="0"
            max="59"
            step="1"
            value={seconds}
            disabled={saving}
            onChange={(event) => setSeconds(event.target.value)}
          />
        </div>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {copy.workspace[error]}
        </p>
      )}

      <div className="form-actions">
        <button
          className="button button-primary"
          type="submit"
          disabled={saving}
        >
          {saving ? copy.workspace.saving : copy.workspace.saveChanges}
        </button>
        <button
          className="button button-secondary"
          type="button"
          onClick={onCancel}
          disabled={saving}
        >
          {copy.workspace.cancel}
        </button>
      </div>
    </form>
  )
}
