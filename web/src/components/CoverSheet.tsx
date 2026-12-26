import { useState, type FormEvent } from 'react'

import type { Copy } from '../i18n'
import type { Book } from '../types'
import { useCoverChange } from '../useCoverChange'
import { useEditions } from '../useEditions'
import { CoverChoices } from './CoverChoices'
import { Sheet } from './Sheet'

interface CoverSheetProps {
  copy: Copy
  book: Book
  /** The cover was changed or removed. */
  onChanged: () => Promise<void>
  onClose: () => void
  onUnauthorized: () => void
}

/** Finding, changing or removing the cover of a book. */
export function CoverSheet({ copy, book, onChanged, onClose, onUnauthorized }: CoverSheetProps) {
  const [title, setTitle] = useState(book.title)
  const [question, setQuestion] = useState({ title: book.title })
  const found = useEditions(question)
  const change = useCoverChange(
    book.id,
    async () => {
      await onChanged()
      onClose()
    },
    onUnauthorized,
  )

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (title.trim()) setQuestion({ title: title.trim() })
  }

  return (
    <Sheet title={copy.covers.title} onClose={onClose}>
      <form className="cover-search" onSubmit={search}>
        <div className="field">
          <label htmlFor="cover-title">{copy.covers.searchFor}</label>
          <input
            id="cover-title"
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <button className="button button-secondary" type="submit">
          {copy.covers.search}
        </button>
      </form>
      <div className="cover-result" aria-busy={found === 'looking'}>
        {found === 'looking' && <p role="status">{copy.covers.looking}</p>}
        {found === 'failed' && <p role="alert">{copy.covers.noAnswer}</p>}
        {Array.isArray(found) &&
          (found.length === 0 ? (
            <p role="status">{copy.covers.nothing}</p>
          ) : (
            <CoverChoices copy={copy} editions={found} change={change} />
          ))}
      </div>
      {change.failed && (
        <p className="form-error" role="alert">
          {copy.covers.notSaved}
        </p>
      )}
      <p className="cover-note">{copy.covers.source}</p>
      <div className="cover-actions">
        <button type="button" className="quiet-button" onClick={onClose}>
          {copy.workspace.cancel}
        </button>
        {book.cover && (
          <button
            type="button"
            className="quiet-button"
            aria-disabled={change.saving !== null}
            onClick={change.remove}
          >
            {copy.covers.remove}
          </button>
        )}
      </div>
    </Sheet>
  )
}
