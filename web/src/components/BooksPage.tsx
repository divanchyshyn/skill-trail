import { useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import type { Copy } from '../i18n'
import type { Book } from '../types'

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

interface BooksPageProps {
  copy: Copy
  books: Book[]
  onRefresh: () => Promise<void>
  onUnauthorized: () => void
}

export function BooksPage({ copy, books, onRefresh, onUnauthorized }: BooksPageProps) {
  const [title, setTitle] = useState('')
  const [bookError, setBookError] = useState<BookError | null>(null)
  const [bookNotice, setBookNotice] = useState<BookNotice | null>(null)
  const [savingBook, setSavingBook] = useState(false)
  const [editingBookId, setEditingBookId] = useState<number | null>(null)
  const [editBookTitle, setEditBookTitle] = useState('')
  const [bookRenameError, setBookRenameError] = useState<BookError | null>(null)
  const [bookRenameNotice, setBookRenameNotice] = useState<BookNotice | null>(null)
  const [savingBookId, setSavingBookId] = useState<number | null>(null)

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

  async function handleRenameBook(event: FormEvent<HTMLFormElement>, bookId: number) {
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
                            ? copy.workspace.saving
                            : copy.workspace.saveBookTitle}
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
                          {copy.workspace.cancel}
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
                      {copy.workspace.editBookTitle}
                    </button>
                  </li>
                ),
              )}
            </ul>
            {bookRenameError && (
              <p className="form-error" role="alert">
                {copy.workspace[bookRenameError]}
              </p>
            )}
            {bookRenameNotice && (
              <p className="form-success" role="status">
                {copy.workspace[bookRenameNotice]}
              </p>
            )}
          </div>
        )}
      </section>
    </>
  )
}
