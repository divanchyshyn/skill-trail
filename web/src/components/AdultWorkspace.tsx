import { useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import type { Copy } from '../i18n'
import type { Book, NewReading, Progress } from '../types'
import { ProgressView } from './ProgressView'
import { ReadingFields } from './ReadingFields'
import { StopwatchPanel } from './StopwatchPanel'

interface AdultWorkspaceProps {
  copy: Copy
  progress: Progress
  books: Book[]
  today: string
  onRefresh: () => Promise<void>
  onUnauthorized: () => void
  onStopwatchActiveChange: (active: boolean) => void
}

export function AdultWorkspace({
  copy,
  progress,
  books,
  today,
  onRefresh,
  onUnauthorized,
  onStopwatchActiveChange,
}: AdultWorkspaceProps) {
  const [title, setTitle] = useState('')
  const [bookError, setBookError] = useState<string | null>(null)
  const [bookNotice, setBookNotice] = useState<string | null>(null)
  const [savingBook, setSavingBook] = useState(false)

  async function saveReading(reading: NewReading) {
    await api.addReading(reading)
    await onRefresh()
  }

  async function handleAddBook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingBook) return
    const trimmed = title.trim()
    if (!trimmed) {
      setBookError(copy.adult.bookTitleRequired)
      setBookNotice(null)
      return
    }
    setSavingBook(true)
    setBookError(null)
    setBookNotice(null)
    try {
      await api.addBook(trimmed)
      setTitle('')
      setBookNotice(copy.adult.bookAdded)
      await onRefresh()
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        onUnauthorized()
        return
      }
      if (requestError instanceof ApiError && requestError.code === 'book_exists') {
        setBookError(copy.adult.bookExists)
      } else if (
        requestError instanceof ApiError &&
        requestError.code === 'validation_error'
      ) {
        setBookError(requestError.message)
      } else {
        setBookError(copy.adult.bookSaveFailed)
      }
    } finally {
      setSavingBook(false)
    }
  }

  return (
    <>
      <header className="page-heading">
        <p className="eyebrow">{copy.adult.eyebrow}</p>
        <h1>{copy.adult.title}</h1>
        <p className="lede">{copy.adult.intro}</p>
      </header>

      <ProgressView progress={progress} language="en" copy={copy} variant="adult" />

      <section className="panel books-panel" aria-labelledby="books-title">
        <div className="section-heading">
          <h2 id="books-title">{copy.adult.booksTitle}</h2>
        </div>
        <form className="book-form" onSubmit={handleAddBook} noValidate>
          <div className="field book-title-field">
            <label htmlFor="book-title">{copy.adult.bookTitleLabel}</label>
            <input
              id="book-title"
              type="text"
              autoComplete="off"
              maxLength={200}
              placeholder={copy.adult.bookTitlePlaceholder}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
                setBookError(null)
                setBookNotice(null)
              }}
            />
          </div>
          <button
            className="button button-secondary"
            type="submit"
            disabled={savingBook}
          >
            {savingBook ? copy.adult.saving : copy.adult.addBook}
          </button>
        </form>
        {bookError && (
          <p className="form-error" role="alert">
            {bookError}
          </p>
        )}
        {bookNotice && (
          <p className="form-success" role="status">
            {bookNotice}
          </p>
        )}
      </section>

      <section className="record-section" aria-labelledby="record-title">
        <div className="section-heading">
          <h2 id="record-title">{copy.adult.readingTitle}</h2>
        </div>
        <div className="entry-grid">
          <article className="entry-card" aria-labelledby="manual-title">
            <h3 id="manual-title">{copy.adult.manualTitle}</h3>
            <p className="form-note">{copy.adult.manualIntro}</p>
            <ReadingFields
              uid="manual"
              copy={copy}
              books={books}
              today={today}
              initialSeconds={0}
              submitLabel={copy.adult.saveReading}
              onSubmit={saveReading}
              onUnauthorized={onUnauthorized}
            />
          </article>

          <StopwatchPanel
            copy={copy}
            books={books}
            today={today}
            onSubmit={saveReading}
            onUnauthorized={onUnauthorized}
            onActiveChange={onStopwatchActiveChange}
          />
        </div>
      </section>
    </>
  )
}
