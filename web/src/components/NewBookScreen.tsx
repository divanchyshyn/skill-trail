import { useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import { addBookProblem, bookTitleProblem, type AddBookProblem } from '../bookTitle'
import type { Copy } from '../i18n'
import type { Book } from '../types'

interface NewBookScreenProps {
  copy: Copy
  /** The book is stored. The screen waits until this is done. */
  onAdded: (book: Book) => Promise<void>
  onCancel: () => void
  onUnauthorized: () => void
}

/** One question between the dive and a new book. */
export function NewBookScreen({ copy, onAdded, onCancel, onUnauthorized }: NewBookScreenProps) {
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
    <main className="new-book-screen">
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
        <button type="button" className="quiet-button" onClick={onCancel} disabled={saving}>
          {copy.workspace.cancel}
        </button>
      </form>
    </main>
  )
}
