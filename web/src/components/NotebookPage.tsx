import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'

import type { Copy } from '../i18n'
import {
  BLANK_LINE,
  changeLine,
  keepDraft,
  lineDates,
  loadDraft,
  parseNotebook,
  withRoom,
  type NotebookDraft,
  type NotebookLine,
  type NotebookMistake,
} from '../notebook'
import type { Book, NewReading } from '../types'

interface NotebookPageProps {
  copy: Copy
  books: Book[]
  /** The book being read now, chosen from the start. */
  currentBook: Book | null
  today: string
  onAdd: (readings: NewReading[]) => void
  onAddBook: () => void
}

type Cell = 'date' | 'minutes' | 'seconds' | 'pages'

/** Copies pages from a paper notebook: many lines, saved in one go. */
export function NotebookPage({
  copy,
  books,
  currentBook,
  today,
  onAdd,
  onAddBook,
}: NotebookPageProps) {
  const form = useRef<HTMLFormElement>(null)
  const [draft, setDraft] = useState(loadDraft)
  const [mistake, setMistake] = useState<NotebookMistake | null>(null)
  const [added, setAdded] = useState(0)

  const text = copy.notebook
  const { lines } = draft
  const dates = lineDates(lines, today)
  const book = books.find((item) => item.id === draft.bookId) ?? currentBook ?? books[0]

  function change(next: NotebookDraft) {
    keepDraft(next)
    setDraft(next)
    setMistake(null)
    setAdded(0)
  }

  function type(index: number, cell: Partial<NotebookLine>) {
    change({ ...draft, lines: changeLine(lines, index, cell, today) })
  }

  function focus(line: number, cell: Cell) {
    form.current?.querySelector<HTMLInputElement>(`[name="${cell}-${line}"]`)?.focus()
  }

  /** Enter goes to the next number: minutes, seconds, and the minutes of the next line. */
  function moveOn(event: KeyboardEvent<HTMLInputElement>, line: number, cell: Cell) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (cell === 'minutes') focus(line, 'seconds')
    else if (cell === 'seconds') focus(line + 1, 'minutes')
    else focus(line, 'minutes')
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (!book) return
    const result = parseNotebook(lines, book.id, today)
    if (!Array.isArray(result)) {
      setAdded(0)
      setMistake(result)
      const cell: Cell = result.error.startsWith('date')
        ? 'date'
        : result.error === 'pagesInvalid'
          ? 'pages'
          : result.error === 'secondsInvalid'
            ? 'seconds'
            : 'minutes'
      focus(result.line ?? 0, cell)
      return
    }
    onAdd(result)
    // The next lines usually go on from the same day.
    const lastDate = result[result.length - 1].activityDate
    change({ bookId: draft.bookId, lines: withRoom([{ ...BLANK_LINE, date: lastDate }]) })
    setAdded(result.reduce((sum, reading) => sum + reading.pages, 0))
  }

  function field(line: number, cell: Cell, label: string) {
    const wrong = mistake !== null && mistake.line === line
    return {
      name: `${cell}-${line}`,
      'aria-label': `${label}, ${text.line.toLowerCase()} ${line + 1}`,
      'aria-invalid': wrong || undefined,
      'aria-describedby': wrong ? 'notebook-mistake' : undefined,
      onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => moveOn(event, line, cell),
    }
  }

  function numberField(line: number, cell: Exclude<Cell, 'date'>, label: string) {
    return (
      <input
        {...field(line, cell, label)}
        type="text"
        inputMode="numeric"
        enterKeyHint={cell === 'pages' ? undefined : 'enter'}
        autoComplete="off"
        maxLength={4}
        value={lines[line][cell]}
        onChange={(event) => type(line, { [cell]: event.target.value })}
      />
    )
  }

  return (
    <>
      <header className="page-heading workspace-page-heading">
        <h1 id="workspace-notebook-title" tabIndex={-1}>
          {text.title}
        </h1>
        <p className="lede">{text.intro}</p>
      </header>

      {!book ? (
        <div className="empty-card">
          <p>{copy.workspace.booksEmpty}</p>
          <button type="button" className="button button-primary" onClick={onAddBook}>
            {copy.workspace.addBook}
          </button>
        </div>
      ) : (
        <form ref={form} className="panel notebook" onSubmit={save} noValidate>
          <div className="field">
            <label htmlFor="notebook-book">{copy.workspace.bookLabel}</label>
            <select
              id="notebook-book"
              value={book.id}
              onChange={(event) => change({ ...draft, bookId: Number(event.target.value) })}
            >
              {books.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </div>

          <div className="notebook-line notebook-head" aria-hidden="true">
            <span>{copy.workspace.dateLabel}</span>
            <span>{text.minutes}</span>
            <span>{text.seconds}</span>
            <span>{text.pages}</span>
          </div>
          <ol className="notebook-lines">
            {lines.map((_, line) => (
              <li key={line} className="notebook-line field">
                <input
                  {...field(line, 'date', copy.workspace.dateLabel)}
                  type="date"
                  className={lines[line].date === null ? 'notebook-same-date' : undefined}
                  max={today}
                  value={dates[line]}
                  onChange={(event) => type(line, { date: event.target.value })}
                />
                {numberField(line, 'minutes', copy.workspace.minutesLabel)}
                {numberField(line, 'seconds', copy.workspace.secondsLabel)}
                {numberField(line, 'pages', text.pages)}
              </li>
            ))}
          </ol>

          {mistake && (
            <p id="notebook-mistake" className="form-error" role="alert">
              {mistake.error === 'empty'
                ? text.empty
                : `${text.line} ${(mistake.line ?? 0) + 1}: ${copy.workspace[mistake.error]}`}
            </p>
          )}
          {added > 0 && (
            <p className="form-success" role="status">
              {added === 1 ? text.addedOne : text.addedMany.replace('{count}', String(added))}
            </p>
          )}
          <button type="submit" className="button button-primary notebook-save">
            {text.save}
          </button>
        </form>
      )}
    </>
  )
}
