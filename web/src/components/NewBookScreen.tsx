import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import { addBookProblem, bookTitleProblem, type AddBookProblem } from '../bookTitle'
import type { Copy } from '../i18n'
import type { Book } from '../types'
import { useCoverChange } from '../useCoverChange'
import { useEditions } from '../useEditions'
import { CoverChoices } from './CoverChoices'

interface NewBookScreenProps {
  copy: Copy
  /** The book is stored. The next question waits until this is done. */
  onAdded: (book: Book) => Promise<void>
  onCoverChosen: () => Promise<void>
  onClose: () => void
  onUnauthorized: () => void
}

/** The title of a new book, and then its cover if the library knows it. */
export function NewBookScreen({
  copy,
  onAdded,
  onCoverChosen,
  onClose,
  onUnauthorized,
}: NewBookScreenProps) {
  const [added, setAdded] = useState<Book | null>(null)
  return (
    <main className="new-book-screen">
      {added ? (
        <CoverQuestion
          copy={copy}
          book={added}
          onChosen={onCoverChosen}
          onClose={onClose}
          onUnauthorized={onUnauthorized}
        />
      ) : (
        <TitleQuestion
          copy={copy}
          onAdded={async (book) => {
            await onAdded(book)
            setAdded(book)
          }}
          onClose={onClose}
          onUnauthorized={onUnauthorized}
        />
      )}
    </main>
  )
}

function TitleQuestion({
  copy,
  onAdded,
  onClose,
  onUnauthorized,
}: Omit<NewBookScreenProps, 'onCoverChosen'>) {
  const [title, setTitle] = useState('')
  const [problem, setProblem] = useState<AddBookProblem | null>(null)
  const [saving, setSaving] = useState(false)

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const trimmed = title.trim()
    const wrong = bookTitleProblem(trimmed)
    setProblem(wrong)
    if (wrong) return
    setSaving(true)
    try {
      await onAdded(await api.addBook(trimmed))
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onUnauthorized()
      else setProblem(addBookProblem(error))
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void add(event)} noValidate>
      <h1>
        <label htmlFor="new-book-title">{copy.dive.newBookTitle}</label>
      </h1>
      <input
        id="new-book-title"
        className="large-field"
        type="text"
        autoComplete="off"
        autoFocus
        enterKeyHint="done"
        maxLength={200}
        value={title}
        aria-invalid={problem !== null}
        aria-describedby={problem ? 'new-book-problem' : undefined}
        onChange={(event) => {
          setTitle(event.target.value)
          setProblem(null)
        }}
      />
      {problem && (
        <p id="new-book-problem" className="reader-problem" role="alert">
          {copy.workspace[problem]}
        </p>
      )}
      <button type="submit" className="main-button" aria-disabled={saving}>
        {saving ? copy.workspace.saving : copy.workspace.addBook}
      </button>
      <button type="button" className="quiet-button" onClick={onClose} disabled={saving}>
        {copy.workspace.cancel}
      </button>
    </form>
  )
}

/** Without covers to choose from there is no question, and the dive goes on. */
function CoverQuestion({
  copy,
  book,
  onChosen,
  onClose,
  onUnauthorized,
}: {
  copy: Copy
  book: Book
  onChosen: () => Promise<void>
  onClose: () => void
  onUnauthorized: () => void
}) {
  const found = useEditions(book)
  const change = useCoverChange(book.id, onChosen, onUnauthorized)
  const looking = found === 'looking'
  const nothing = !looking && (found === 'failed' || found.length === 0)
  const heading = useRef<HTMLHeadingElement>(null)

  useLayoutEffect(() => heading.current?.focus(), [])
  useEffect(() => {
    if (nothing) onClose()
  }, [nothing, onClose])

  return (
    <section className="cover-question" aria-labelledby="cover-question-title">
      <h1 id="cover-question-title" ref={heading} tabIndex={-1}>
        {looking ? copy.covers.looking : copy.covers.which}
      </h1>
      {Array.isArray(found) && <CoverChoices copy={copy} editions={found} change={change} />}
      {change.failed && (
        <p className="reader-problem" role="alert">
          {copy.covers.notSaved}
        </p>
      )}
      <button
        type="button"
        className="second-button"
        aria-disabled={change.saving !== null}
        onClick={() => {
          if (change.saving === null) onClose()
        }}
      >
        {looking ? copy.covers.skip : copy.covers.none}
      </button>
    </section>
  )
}
