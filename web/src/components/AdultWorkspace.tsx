import { useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import type { Copy } from '../i18n'
import type { Book, Language, NewReading, Progress } from '../types'
import { ChildProfilePanel } from './ChildProfilePanel'
import { ProgressView } from './ProgressView'
import { ReadingFields } from './ReadingFields'
import { StopwatchPanel } from './StopwatchPanel'

const EXPORT_URL_LIFETIME_MS = 1000

type BookError =
  | 'bookTitleRequired'
  | 'bookTitleInvalid'
  | 'bookExists'
  | 'bookSaveFailed'
  | 'bookRenameFailed'
type BookNotice = 'bookAdded' | 'bookTitleUpdated'
type BookTitleProblem = 'bookTitleRequired' | 'bookTitleInvalid' | null

function bookTitleProblem(title: string): BookTitleProblem {
  const length = Array.from(title).length
  if (length === 0) return 'bookTitleRequired'
  if (length > 200 || /\p{Cc}/u.test(title)) return 'bookTitleInvalid'
  return null
}

interface AdultWorkspaceProps {
  copy: Copy
  language: Language
  progress: Progress
  books: Book[]
  today: string
  onRefresh: () => Promise<void>
  onUnauthorized: () => void
  onStopwatchActiveChange: (active: boolean) => void
}

export function AdultWorkspace({
  copy,
  language,
  progress,
  books,
  today,
  onRefresh,
  onUnauthorized,
  onStopwatchActiveChange,
}: AdultWorkspaceProps) {
  const [title, setTitle] = useState('')
  const [bookError, setBookError] = useState<BookError | null>(null)
  const [bookNotice, setBookNotice] = useState<BookNotice | null>(null)
  const [savingBook, setSavingBook] = useState(false)
  const [editingBookId, setEditingBookId] = useState<number | null>(null)
  const [editBookTitle, setEditBookTitle] = useState('')
  const [bookRenameError, setBookRenameError] = useState<BookError | null>(null)
  const [bookRenameNotice, setBookRenameNotice] = useState<BookNotice | null>(null)
  const [savingBookId, setSavingBookId] = useState<number | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState(false)
  const [exportNotice, setExportNotice] = useState(false)

  async function saveReading(reading: NewReading) {
    await api.addReading(reading)
    await onRefresh()
  }

  async function handleAddBook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingBook) return
    const trimmed = title.trim()
    const titleProblem = bookTitleProblem(trimmed)
    if (titleProblem) {
      setBookError(titleProblem)
      setBookNotice(null)
      return
    }
    setSavingBook(true)
    setBookError(null)
    setBookNotice(null)
    try {
      await api.addBook(trimmed)
      setTitle('')
      setBookNotice('bookAdded')
      await onRefresh()
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        onUnauthorized()
        return
      }
      if (requestError instanceof ApiError && requestError.code === 'book_exists') {
        setBookError('bookExists')
      } else if (
        requestError instanceof ApiError &&
        requestError.code === 'validation_error'
      ) {
        setBookError('bookTitleInvalid')
      } else {
        setBookError('bookSaveFailed')
      }
    } finally {
      setSavingBook(false)
    }
  }

  function beginBookEdit(book: Book) {
    setEditingBookId(book.id)
    setEditBookTitle(book.title)
    setBookRenameError(null)
    setBookRenameNotice(null)
  }

  async function handleRenameBook(
    event: FormEvent<HTMLFormElement>,
    bookId: number,
  ) {
    event.preventDefault()
    if (savingBookId !== null) return
    const trimmed = editBookTitle.trim()
    const titleProblem = bookTitleProblem(trimmed)
    if (titleProblem) {
      setBookRenameError(titleProblem)
      setBookRenameNotice(null)
      return
    }
    setSavingBookId(bookId)
    setBookRenameError(null)
    setBookRenameNotice(null)
    try {
      await api.renameBook(bookId, trimmed)
      setEditingBookId(null)
      setEditBookTitle('')
      setBookRenameNotice('bookTitleUpdated')
      await onRefresh()
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        onUnauthorized()
        return
      }
      if (requestError instanceof ApiError && requestError.code === 'book_exists') {
        setBookRenameError('bookExists')
      } else if (
        requestError instanceof ApiError &&
        requestError.code === 'validation_error'
      ) {
        setBookRenameError('bookTitleInvalid')
      } else {
        setBookRenameError('bookRenameFailed')
      }
    } finally {
      setSavingBookId(null)
    }
  }

  async function handleExport() {
    if (exporting) return
    setExporting(true)
    setExportError(false)
    setExportNotice(false)
    try {
      const archive = await api.downloadExport()
      const url = URL.createObjectURL(archive)
      const link = document.createElement('a')
      link.href = url
      link.download = 'skill-trail-export.zip'
      link.style.display = 'none'
      document.body.append(link)
      try {
        link.click()
      } finally {
        // Safari may start a blob download after this task. Keep the URL alive
        // long enough for the browser to read the archive, then release both.
        window.setTimeout(() => {
          link.remove()
          URL.revokeObjectURL(url)
        }, EXPORT_URL_LIFETIME_MS)
      }
      setExportNotice(true)
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        onUnauthorized()
        return
      }
      setExportError(true)
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <header className="page-heading">
        <p className="eyebrow">{copy.adult.eyebrow}</p>
        <h1>{copy.adult.title}</h1>
        <p className="lede">{copy.adult.intro}</p>
      </header>

      <ProgressView
        progress={progress}
        language={language}
        copy={copy}
        variant="adult"
        editing={{
          books,
          today,
          updateReading: async (id, reading) => {
            await api.updateReading(id, reading)
          },
          deleteReading: async (id) => {
            await api.deleteReading(id)
          },
          refresh: onRefresh,
          onUnauthorized,
        }}
      />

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
            {copy.adult[bookError]}
          </p>
        )}
        {bookNotice && (
          <p className="form-success" role="status">
            {copy.adult[bookNotice]}
          </p>
        )}
        {books.length > 0 && (
          <div className="book-list-region">
            <ul className="book-list" aria-label={copy.adult.bookListLabel}>
              {books.map((book) =>
                editingBookId === book.id ? (
                  <li key={book.id} className="book-row book-row-editing">
                    <form
                      className="book-rename-form"
                      onSubmit={(event) => handleRenameBook(event, book.id)}
                      noValidate
                    >
                      <div className="field">
                        <label htmlFor={`book-rename-${book.id}`}>
                          {copy.adult.newBookTitleLabel}
                        </label>
                        <input
                          id={`book-rename-${book.id}`}
                          type="text"
                          autoComplete="off"
                          autoFocus
                          maxLength={200}
                          value={editBookTitle}
                          disabled={savingBookId !== null}
                          onChange={(event) => {
                            setEditBookTitle(event.target.value)
                            setBookRenameError(null)
                          }}
                        />
                      </div>
                      <div className="form-actions">
                        <button
                          className="button button-primary button-small"
                          type="submit"
                          disabled={savingBookId !== null}
                        >
                          {savingBookId === book.id
                            ? copy.adult.saving
                            : copy.adult.saveBookTitle}
                        </button>
                        <button
                          className="button button-secondary button-small"
                          type="button"
                          onClick={() => {
                            setEditingBookId(null)
                            setBookRenameError(null)
                          }}
                          disabled={savingBookId !== null}
                        >
                          {copy.adult.cancel}
                        </button>
                      </div>
                    </form>
                  </li>
                ) : (
                  <li key={book.id} className="book-row">
                    <span className="book-name">{book.title}</span>
                    <button
                      className="button button-secondary button-small"
                      type="button"
                      onClick={() => beginBookEdit(book)}
                      disabled={savingBookId !== null || savingBook}
                    >
                      {copy.adult.editBookTitle}
                    </button>
                  </li>
                ),
              )}
            </ul>
            {bookRenameError && (
              <p className="form-error" role="alert">
                {copy.adult[bookRenameError]}
              </p>
            )}
            {bookRenameNotice && (
              <p className="form-success" role="status">
                {copy.adult[bookRenameNotice]}
              </p>
            )}
          </div>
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

      <section className="panel export-panel" aria-labelledby="export-title">
        <div className="section-heading">
          <h2 id="export-title">{copy.adult.exportTitle}</h2>
        </div>
        <p className="form-note">{copy.adult.exportIntro}</p>
        <div className="export-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting}
          >
            {exporting ? copy.adult.exporting : copy.adult.downloadExport}
          </button>
        </div>
        {exportError && (
          <p className="form-error" role="alert">
            {copy.adult.exportFailed}
          </p>
        )}
        {exportNotice && (
          <p className="form-success" role="status">
            {copy.adult.exportStarted}
          </p>
        )}
      </section>

      <ChildProfilePanel copy={copy} onUnauthorized={onUnauthorized} />
    </>
  )
}
