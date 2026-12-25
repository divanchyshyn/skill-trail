import { readStored, writeStored } from './device'
import type { NewReading } from './types'
import { parseReading, type ReadingInputError } from './readingInput'

/** One line copied from a paper notebook. */
export interface NotebookLine {
  /** Null until somebody chooses one: then it is the date of the line above. */
  date: string | null
  pages: string
  minutes: string
  seconds: string
}

/** Lines that are typed but not added yet. They survive a reload. */
export interface NotebookDraft {
  bookId: number | null
  lines: NotebookLine[]
}

export const NOTEBOOK_KEY = 'notebook'
export const BLANK_LINE: NotebookLine = { date: null, pages: '1', minutes: '', seconds: '' }

const FEWEST_LINES = 4

export const isBlank = (line: NotebookLine): boolean =>
  line.minutes.trim() === '' && line.seconds.trim() === '' && line.pages.trim() === '1'

/** The typed lines and always at least one empty line after them. */
export function withRoom(lines: readonly NotebookLine[]): NotebookLine[] {
  let used = lines.length
  while (used > 0 && isBlank(lines[used - 1]) && lines[used - 1].date === null) used -= 1
  const length = Math.max(FEWEST_LINES, used + 1)
  return Array.from({ length }, (_, index) => lines[index] ?? BLANK_LINE)
}

/** The date each line counts for. */
export function lineDates(lines: readonly NotebookLine[], today: string): string[] {
  let date = today
  return lines.map((line) => (date = line.date ?? date))
}

export function changeLine(
  lines: readonly NotebookLine[],
  index: number,
  change: Partial<NotebookLine>,
  today: string,
): NotebookLine[] {
  const next = lines.map((line, at) => (at === index ? { ...line, ...change } : line))
  // Once something is typed, midnight must not move the first line to the next day.
  next[0] = { ...next[0], date: next[0].date ?? today }
  return withRoom(next)
}

export interface NotebookMistake {
  /** The line it is on, or null when nothing was typed. */
  line: number | null
  error: ReadingInputError | 'empty'
}

export function parseNotebook(
  lines: readonly NotebookLine[],
  bookId: number,
  today: string,
): NewReading[] | NotebookMistake {
  const dates = lineDates(lines, today)
  const readings: NewReading[] = []
  for (const [line, typed] of lines.entries()) {
    if (isBlank(typed)) continue
    const { pages, minutes, seconds } = typed
    const reading = parseReading(
      { date: dates[line], pages, minutes: minutes.trim() || '0', seconds: seconds.trim() || '0' },
      today,
    )
    if (typeof reading === 'string') return { line, error: reading }
    readings.push({ bookId, ...reading })
  }
  return readings.length > 0 ? readings : { line: null, error: 'empty' }
}

function isLine(value: unknown): value is NotebookLine {
  if (typeof value !== 'object' || value === null) return false
  const line = value as Record<string, unknown>
  return (
    (line.date === null || typeof line.date === 'string') &&
    [line.pages, line.minutes, line.seconds].every((part) => typeof part === 'string')
  )
}

export function loadDraft(): NotebookDraft {
  const stored = readStored(NOTEBOOK_KEY) as Partial<NotebookDraft> | null
  const lines = Array.isArray(stored?.lines) ? stored.lines.filter(isLine) : []
  return {
    bookId: typeof stored?.bookId === 'number' ? stored.bookId : null,
    lines: withRoom(lines),
  }
}

export function keepDraft(draft: NotebookDraft): void {
  writeStored(NOTEBOOK_KEY, draft)
}
