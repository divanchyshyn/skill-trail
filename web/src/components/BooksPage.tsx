import { useState, type FormEvent } from 'react'

import { api } from '../api'
import { addBookProblem, bookTitleProblem } from '../bookTitle'
import { countPages } from '../depth'
import type { Copy } from '../i18n'
import type { Book, Language, Reading } from '../types'
import { BookRow, type BookChange, type BookMessage } from './BookRow'
import { CoverSheet } from './CoverSheet'

interface BooksPageProps {
  copy: Copy
  language: Language
  books: Book[]
  readings: Reading[]
  today: string
  onRefresh: () => Promise<void>
}

/** Adds books, and corrects their titles, covers and finish dates. */
export function BooksPage({ copy, language, books, readings, today, onRefresh }: BooksPageProps) {
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<{ bookId: number; form: 'title' | 'finish' } | null>(null)
  const [saving, setSaving] = useState<{ bookId: number; kind: BookChange['kind'] } | null>(null)
  const [message, setMessage] = useState<BookMessage | null>(null)
  const [coverBookId, setCoverBookId] = useState<number | null>(null)
  const coverBook = books.find((book) => book.id === coverBookId)

  async function change(bookId: number, { kind, request, done, problem }: BookChange) {
    if (saving) return
    setSaving({ bookId, kind })
    setMessage(null)
    try {
      await request()
      setOpen((current) => (current?.bookId === bookId ? null : current))
      setMessage({ role: 'status', text: done })
      await onRefresh()
    } catch (error) {
      setMessage({ role: 'alert', text: problem(error) })
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className="area-page">
      <AddBook copy={copy} saving={adding} onSaving={setAdding} onRefresh={onRefresh} />
      {books.length > 0 && (
        <div>
          <ul className="book-list" aria-label={copy.workspace.bookListLabel}>
            {books.map((book) => (
              <BookRow
                key={book.id}
                copy={copy}
                language={language}
                book={book}
                pagesRead={countPages(readings.filter((reading) => reading.bookId === book.id))}
                today={today}
                form={open?.bookId === book.id ? open.form : null}
                saving={saving?.bookId === book.id ? saving.kind : null}
                busy={adding || saving !== null}
                onForm={(form) => {
                  setOpen(form && { bookId: book.id, form })
                  setMessage(null)
                }}
                onChange={(next) => void change(book.id, next)}
                onProblem={(problem) => setMessage(problem && { role: 'alert', text: problem })}
                onCover={() => setCoverBookId(book.id)}
              />
            ))}
          </ul>
          <Message copy={copy} message={message} />
        </div>
      )}
      {coverBook && (
        <CoverSheet
          copy={copy}
          book={coverBook}
          onChanged={onRefresh}
          onClose={() => setCoverBookId(null)}
        />
      )}
    </div>
  )
}

function AddBook({
  copy,
  saving,
  onSaving,
  onRefresh,
}: {
  copy: Copy
  saving: boolean
  onSaving: (saving: boolean) => void
  onRefresh: () => Promise<void>
}) {
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState<BookMessage | null>(null)

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const trimmed = title.trim()
    const wrong = bookTitleProblem(trimmed)
    setMessage(wrong && { role: 'alert', text: wrong })
    if (wrong) return
    onSaving(true)
    try {
      await api.addBook(trimmed)
      setTitle('')
      setMessage({ role: 'status', text: 'bookAdded' })
      await onRefresh()
    } catch (error) {
      setMessage({ role: 'alert', text: addBookProblem(error) })
    } finally {
      onSaving(false)
    }
  }

  return (
    <>
      <form className="book-form" onSubmit={(event) => void add(event)} noValidate>
        <div className="field">
          <label htmlFor="book-title">{copy.workspace.bookTitleLabel}</label>
          <input
            id="book-title"
            type="text"
            autoComplete="off"
            maxLength={200}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value)
              setMessage(null)
            }}
          />
        </div>
        <button className="button button-primary" type="submit" disabled={saving}>
          {saving ? copy.workspace.saving : copy.workspace.addBook}
        </button>
      </form>
      <Message copy={copy} message={message} />
    </>
  )
}

function Message({ copy, message }: { copy: Copy; message: BookMessage | null }) {
  return (
    message && (
      <p className={message.role === 'alert' ? 'form-error' : 'form-success'} role={message.role}>
        {copy.workspace[message.text]}
      </p>
    )
  )
}
