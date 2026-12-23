import { useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import { formatDate } from '../format'
import type { Copy } from '../i18n'
import type { Book, Language } from '../types'

type BookError =
  | 'bookTitleRequired'
  | 'bookTitleInvalid'
  | 'bookExists'
  | 'bookSaveFailed'
  | 'bookRenameFailed'
  | 'finishDateRequired'
  | 'finishDateFuture'
  | 'finishDateInvalid'
  | 'finishSaveFailed'
  | 'finishClearFailed'
type BookNotice =
  | 'bookAdded'
  | 'bookTitleUpdated'
  | 'bookFinished'
  | 'bookFinishUpdated'
  | 'bookFinishCleared'
type BookTitleProblem = 'bookTitleRequired' | 'bookTitleInvalid' | null

function bookTitleProblem(title: string): BookTitleProblem {
  const length = Array.from(title).length
  if (length === 0) return 'bookTitleRequired'
  if (length > 200 || /\p{Cc}/u.test(title)) return 'bookTitleInvalid'
  return null
}

interface BooksPageProps {
  copy: Copy
  language: Language
  books: Book[]
  today: string
  onRefresh: () => Promise<void>
  onUnauthorized: () => void
}

export function BooksPage({
  copy,
  language,
  books,
  today,
  onRefresh,
  onUnauthorized,
}: BooksPageProps) {
  const [title, setTitle] = useState('')
  const [bookError, setBookError] = useState<BookError | null>(null)
  const [bookNotice, setBookNotice] = useState<BookNotice | null>(null)
  const [savingBook, setSavingBook] = useState(false)
  const [editingBookId, setEditingBookId] = useState<number | null>(null)
  const [editBookTitle, setEditBookTitle] = useState('')
  const [bookListError, setBookListError] = useState<BookError | null>(null)
  const [bookListNotice, setBookListNotice] = useState<BookNotice | null>(null)
  const [savingBookId, setSavingBookId] = useState<number | null>(null)
  const [finishingBookId, setFinishingBookId] = useState<number | null>(null)
  const [finishDate, setFinishDate] = useState('')
  const [savingFinishId, setSavingFinishId] = useState<number | null>(null)
  const [clearingFinishId, setClearingFinishId] = useState<number | null>(null)
  const mutationInProgress =
    savingBook ||
    savingBookId !== null ||
    savingFinishId !== null ||
    clearingFinishId !== null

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
    setFinishingBookId(null)
    setFinishDate('')
    setEditBookTitle(book.title)
    setBookListError(null)
    setBookListNotice(null)
  }

  async function handleRenameBook(event: FormEvent<HTMLFormElement>, bookId: number) {
    event.preventDefault()
    if (savingBookId !== null) return
    const trimmed = editBookTitle.trim()
    const titleProblem = bookTitleProblem(trimmed)
    if (titleProblem) {
      setBookListError(titleProblem)
      setBookListNotice(null)
      return
    }
    setSavingBookId(bookId)
    setBookListError(null)
    setBookListNotice(null)
    try {
      await api.renameBook(bookId, trimmed)
      setEditingBookId(null)
      setEditBookTitle('')
      setBookListNotice('bookTitleUpdated')
      await onRefresh()
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        onUnauthorized()
        return
      }
      if (requestError instanceof ApiError && requestError.code === 'book_exists') {
        setBookListError('bookExists')
      } else if (
        requestError instanceof ApiError &&
        requestError.code === 'validation_error'
      ) {
        setBookListError('bookTitleInvalid')
      } else {
        setBookListError('bookRenameFailed')
      }
    } finally {
      setSavingBookId(null)
    }
  }

  function beginBookFinish(book: Book) {
    setEditingBookId(null)
    setEditBookTitle('')
    setBookListError(null)
    setBookListNotice(null)
    setFinishingBookId(book.id)
    setFinishDate(book.finishedOn ?? today)
  }

  function cancelBookFinish() {
    setFinishingBookId(null)
    setFinishDate('')
    setBookListError(null)
  }

  async function handleFinishBook(event: FormEvent<HTMLFormElement>, book: Book) {
    event.preventDefault()
    if (mutationInProgress) return
    if (!finishDate) {
      setBookListError('finishDateRequired')
      setBookListNotice(null)
      return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(finishDate)) {
      setBookListError('finishDateInvalid')
      setBookListNotice(null)
      return
    }
    if (finishDate > today) {
      setBookListError('finishDateFuture')
      setBookListNotice(null)
      return
    }
    setSavingFinishId(book.id)
    setBookListError(null)
    setBookListNotice(null)
    try {
      await api.finishBook(book.id, finishDate)
      setFinishingBookId(null)
      setFinishDate('')
      setBookListNotice(book.finishedOn ? 'bookFinishUpdated' : 'bookFinished')
      await onRefresh()
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        onUnauthorized()
        return
      }
      if (requestError instanceof ApiError && requestError.code === 'validation_error') {
        setBookListError('finishDateInvalid')
      } else {
        setBookListError('finishSaveFailed')
      }
    } finally {
      setSavingFinishId(null)
    }
  }

  async function handleClearBookFinish(book: Book) {
    if (mutationInProgress) return
    setClearingFinishId(book.id)
    setBookListError(null)
    setBookListNotice(null)
    try {
      await api.clearBookFinish(book.id)
      if (finishingBookId === book.id) {
        setFinishingBookId(null)
        setFinishDate('')
      }
      setBookListNotice('bookFinishCleared')
      await onRefresh()
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        onUnauthorized()
        return
      }
      setBookListError('finishClearFailed')
    } finally {
      setClearingFinishId(null)
    }
  }

  return (
    <>
      <header className="page-heading workspace-page-heading">
        <h1 id="workspace-books-title" tabIndex={-1}>
          {copy.workspace.booksTitle}
        </h1>
        <p className="lede">{copy.workspace.booksIntro}</p>
      </header>

      <section className="panel books-panel" aria-labelledby="books-title">
        <div className="section-heading">
          <h2 id="books-title">{copy.workspace.bookListLabel}</h2>
        </div>
        <form className="book-form" onSubmit={handleAddBook} noValidate>
          <div className="field book-title-field">
            <label htmlFor="book-title">{copy.workspace.bookTitleLabel}</label>
            <input
              id="book-title"
              type="text"
              autoComplete="off"
              maxLength={200}
              placeholder={copy.workspace.bookTitlePlaceholder}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
                setBookError(null)
                setBookNotice(null)
              }}
            />
          </div>
          <button
            className="button button-primary"
            type="submit"
            disabled={savingBook}
          >
            {savingBook ? copy.workspace.saving : copy.workspace.addBook}
          </button>
        </form>
        {bookError && (
          <p className="form-error" role="alert">
            {copy.workspace[bookError]}
          </p>
        )}
        {bookNotice && (
          <p className="form-success" role="status">
            {copy.workspace[bookNotice]}
          </p>
        )}
        {books.length > 0 && (
          <div className="book-list-region">
            <ul className="book-list" aria-label={copy.workspace.bookListLabel}>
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
                          {copy.workspace.newBookTitleLabel}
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
                            setBookListError(null)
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
                            ? copy.workspace.saving
                            : copy.workspace.saveBookTitle}
                        </button>
                        <button
                          className="button button-secondary button-small"
                          type="button"
                          onClick={() => {
                            setEditingBookId(null)
                            setBookListError(null)
                          }}
                          disabled={savingBookId !== null}
                        >
                          {copy.workspace.cancel}
                        </button>
                      </div>
                    </form>
                  </li>
                ) : (
                  <li key={book.id} className="book-row">
                    <div className="book-row-main">
                      <span className="book-name">{book.title}</span>
                      <button
                        className="button button-secondary button-small"
                        type="button"
                        onClick={() => beginBookEdit(book)}
                        disabled={mutationInProgress}
                      >
                        {copy.workspace.editBookTitle}
                      </button>
                    </div>
                    {finishingBookId === book.id ? (
                      <form
                        className="book-finish-form"
                        onSubmit={(event) => handleFinishBook(event, book)}
                        noValidate
                      >
                        <div className="field book-finish-field">
                          <label htmlFor={`book-finish-${book.id}`}>
                            {copy.workspace.finishDateLabel}
                          </label>
                          <input
                            id={`book-finish-${book.id}`}
                            type="date"
                            autoFocus
                            max={today}
                            value={finishDate}
                            disabled={savingFinishId !== null}
                            onChange={(event) => {
                              setFinishDate(event.target.value)
                              setBookListError(null)
                              setBookListNotice(null)
                            }}
                          />
                        </div>
                        <div className="form-actions">
                          <button
                            className="button button-primary button-small"
                            type="submit"
                            disabled={savingFinishId !== null}
                          >
                            {savingFinishId === book.id
                              ? copy.workspace.saving
                              : book.finishedOn
                                ? copy.workspace.saveFinishDate
                                : copy.workspace.markAsFinished}
                          </button>
                          <button
                            className="button button-secondary button-small"
                            type="button"
                            onClick={cancelBookFinish}
                            disabled={savingFinishId !== null}
                          >
                            {copy.workspace.cancel}
                          </button>
                        </div>
                      </form>
                    ) : book.finishedOn ? (
                      <div className="book-finish-status">
                        <span className="book-finished">
                          {copy.workspace.finishedLabel}{' '}
                          <time dateTime={book.finishedOn}>
                            {formatDate(book.finishedOn, language)}
                          </time>
                        </span>
                        <div className="book-finish-actions">
                          <button
                            className="button button-secondary button-small"
                            type="button"
                            onClick={() => beginBookFinish(book)}
                            disabled={mutationInProgress}
                          >
                            {copy.workspace.changeFinishDate}
                          </button>
                          <button
                            className="button button-secondary button-small"
                            type="button"
                            onClick={() => void handleClearBookFinish(book)}
                            disabled={mutationInProgress}
                          >
                            {clearingFinishId === book.id
                              ? copy.workspace.saving
                              : copy.workspace.markAsUnfinished}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="book-finish">
                        <button
                          className="button button-secondary button-small"
                          type="button"
                          onClick={() => beginBookFinish(book)}
                          disabled={mutationInProgress}
                        >
                          {copy.workspace.markAsFinished}
                        </button>
                      </div>
                    )}
                  </li>
                ),
              )}
            </ul>
            {bookListError && (
              <p className="form-error" role="alert">
                {copy.workspace[bookListError]}
              </p>
            )}
            {bookListNotice && (
              <p className="form-success" role="status">
                {copy.workspace[bookListNotice]}
              </p>
            )}
          </div>
        )}
      </section>
    </>
  )
}
