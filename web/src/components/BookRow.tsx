import { useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import { addBookProblem, bookTitleProblem, type AddBookProblem } from '../bookTitle'
import { formatDate, formatNumber } from '../format'
import type { Copy } from '../i18n'
import type { Book, Language } from '../types'

export interface BookMessage {
  role: 'alert' | 'status'
  text:
    | AddBookProblem
    | 'bookRenameFailed'
    | 'finishDateRequired'
    | 'finishDateFuture'
    | 'finishDateInvalid'
    | 'finishSaveFailed'
    | 'finishClearFailed'
    | 'bookAdded'
    | 'bookTitleUpdated'
    | 'bookFinished'
    | 'bookFinishUpdated'
    | 'bookFinishCleared'
}

type Text = BookMessage['text']

export interface BookChange {
  kind: 'title' | 'finish' | 'unfinish'
  request: () => Promise<Book>
  done: Text
  problem: (error: unknown) => Text
}

interface BookRowProps {
  copy: Copy
  language: Language
  book: Book
  pagesRead: number
  today: string
  /** The form that is open in this row. */
  form: 'title' | 'finish' | null
  /** The change of this book on its way to the server. */
  saving: BookChange['kind'] | null
  /** Another change is on its way, here or in another row. One at a time. */
  busy: boolean
  onForm: (form: 'title' | 'finish' | null) => void
  onChange: (change: BookChange) => void
  /** Something is wrong with what was typed. Null: it is being typed again. */
  onProblem: (problem: Text | null) => void
  onCover: () => void
}

/** One book in the grown-ups' list, with everything that can be corrected about it. */
export function BookRow(props: BookRowProps) {
  const { copy, language, book, pagesRead, form, saving, busy, onForm, onChange, onCover } = props
  if (form === 'title') return <TitleForm {...props} />
  return (
    <li className="book-row book-row-covered">
      <button
        type="button"
        className="book-cover"
        aria-label={`${book.cover ? copy.covers.change : copy.covers.find}: ${book.title}`}
        onClick={onCover}
        disabled={busy}
      >
        {book.cover ? <img src={book.cover} alt="" /> : copy.covers.find}
      </button>
      <div className="book-details">
        <span className="book-name">{book.title}</span>
        {book.pages !== null && (
          <span className="book-pages">
            {copy.covers.pagesRead
              .replace('{read}', formatNumber(pagesRead, language))
              .replace('{all}', formatNumber(book.pages, language))}
          </span>
        )}
        {form === 'finish' ? (
          <FinishForm {...props} />
        ) : (
          <>
            {book.finishedOn && (
              <span className="book-finished">
                {copy.workspace.finishedLabel}{' '}
                <time dateTime={book.finishedOn}>{formatDate(book.finishedOn, language)}</time>
              </span>
            )}
            <div className="form-actions">
              <button
                className="button button-secondary button-small"
                type="button"
                onClick={() => onForm('finish')}
                disabled={busy}
              >
                {book.finishedOn ? copy.workspace.changeFinishDate : copy.workspace.markAsFinished}
              </button>
              {book.finishedOn && (
                <button
                  className="button button-secondary button-small"
                  type="button"
                  onClick={() =>
                    onChange({
                      kind: 'unfinish',
                      request: () => api.clearBookFinish(book.id),
                      done: 'bookFinishCleared',
                      problem: () => 'finishClearFailed',
                    })
                  }
                  disabled={busy}
                >
                  {saving === 'unfinish' ? copy.workspace.saving : copy.workspace.markAsUnfinished}
                </button>
              )}
              <button
                className="button button-secondary button-small"
                type="button"
                onClick={() => onForm('title')}
                disabled={busy}
              >
                {copy.workspace.editBookTitle}
              </button>
            </div>
          </>
        )}
      </div>
    </li>
  )
}

function TitleForm({ copy, book, saving, busy, onForm, onChange, onProblem }: BookRowProps) {
  const [title, setTitle] = useState(book.title)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = title.trim()
    const wrong = bookTitleProblem(trimmed)
    if (wrong) return onProblem(wrong)
    onChange({
      kind: 'title',
      request: () => api.renameBook(book.id, trimmed),
      done: 'bookTitleUpdated',
      problem: (error) => {
        const problem = addBookProblem(error)
        return problem === 'bookSaveFailed' ? 'bookRenameFailed' : problem
      },
    })
  }

  return (
    <li className="book-row book-row-editing">
      <form className="book-rename-form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor={`book-rename-${book.id}`}>{copy.workspace.newBookTitleLabel}</label>
          <input
            id={`book-rename-${book.id}`}
            type="text"
            autoComplete="off"
            autoFocus
            maxLength={200}
            value={title}
            disabled={busy}
            onChange={(event) => {
              setTitle(event.target.value)
              onProblem(null)
            }}
          />
        </div>
        <FormButtons
          copy={copy}
          save={copy.workspace.saveBookTitle}
          saving={saving === 'title'}
          busy={busy}
          onCancel={() => onForm(null)}
        />
      </form>
    </li>
  )
}

function FinishForm({ copy, book, today, saving, busy, onForm, onChange, onProblem }: BookRowProps) {
  const [date, setDate] = useState(book.finishedOn ?? today)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!date) return onProblem('finishDateRequired')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return onProblem('finishDateInvalid')
    if (date > today) return onProblem('finishDateFuture')
    onChange({
      kind: 'finish',
      request: () => api.finishBook(book.id, date),
      done: book.finishedOn ? 'bookFinishUpdated' : 'bookFinished',
      problem: (error) =>
        error instanceof ApiError && error.code === 'validation_error'
          ? 'finishDateInvalid'
          : 'finishSaveFailed',
    })
  }

  return (
    <form className="book-finish-form" onSubmit={submit} noValidate>
      <div className="field book-finish-field">
        <label htmlFor={`book-finish-${book.id}`}>{copy.workspace.finishDateLabel}</label>
        <input
          id={`book-finish-${book.id}`}
          type="date"
          autoFocus
          max={today}
          value={date}
          disabled={busy}
          onChange={(event) => {
            setDate(event.target.value)
            onProblem(null)
          }}
        />
      </div>
      <FormButtons
        copy={copy}
        save={book.finishedOn ? copy.workspace.saveFinishDate : copy.workspace.markAsFinished}
        saving={saving === 'finish'}
        busy={busy}
        onCancel={() => onForm(null)}
      />
    </form>
  )
}

function FormButtons({
  copy,
  save,
  saving,
  busy,
  onCancel,
}: {
  copy: Copy
  save: string
  saving: boolean
  busy: boolean
  onCancel: () => void
}) {
  return (
    <div className="form-actions">
      <button className="button button-primary button-small" type="submit" disabled={busy}>
        {saving ? copy.workspace.saving : save}
      </button>
      <button
        className="button button-secondary button-small"
        type="button"
        onClick={onCancel}
        disabled={busy}
      >
        {copy.workspace.cancel}
      </button>
    </div>
  )
}
