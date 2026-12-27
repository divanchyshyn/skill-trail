import { useMemo } from 'react'

import { paceByBook, paceScale } from '../bookPace'
import { formatDuration, formatLongTime, formatNumber } from '../format'
import type { Copy } from '../i18n'
import type { Book, Language, Progress } from '../types'
import { BookPaceChart } from './BookPaceChart'

interface ProgressPageProps {
  progress: Progress
  books: Book[]
  language: Language
  copy: Copy
}

/** The totals, and the time per page through each book. */
export function ProgressPage({ progress, books, language, copy }: ProgressPageProps) {
  const { summary, readings } = progress
  const paces = useMemo(() => paceByBook(readings, books), [readings, books])
  const scale = useMemo(() => paceScale(paces), [paces])

  const numbers: [label: string, value: string][] = [
    [copy.progress.streak, formatNumber(summary.currentStreakDays, language)],
    [copy.progress.totalPages, formatNumber(summary.totalPages, language)],
    [copy.progress.finishedBooks, formatNumber(summary.finishedBooks, language)],
    [copy.progress.totalTime, formatLongTime(summary.totalSeconds, language)],
    [
      copy.progress.timePerPage,
      summary.secondsPerPage === null ? '—' : formatDuration(summary.secondsPerPage),
    ],
  ]

  return (
    <div className="area-page">
      <dl className="numbers">
        {numbers.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {paces.length > 0 && (
        <section className="paces" aria-labelledby="paces-title">
          <h2 id="paces-title">{copy.progress.byBookTitle}</h2>
          <p className="form-note">{copy.progress.byBookNote}</p>
          <div>
            {paces.map((book) => (
              <BookPaceChart
                key={book.bookId}
                copy={copy}
                language={language}
                book={book}
                scale={scale}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
