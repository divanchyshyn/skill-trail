import { useState, type PointerEvent } from 'react'

import { nearestPoint, paceTrend, type BookPace, type PacePoint, type PaceScale } from '../bookPace'
import { formatDate, formatDuration, formatNumber, pageWord } from '../format'
import type { Copy } from '../i18n'
import type { Language } from '../types'

const WIDTH = 340
const HEIGHT = 168
const LEFT = 42
const RIGHT = 12
const TOP = 12
const BOTTOM = 28

interface BookPaceChartProps {
  copy: Copy
  language: Language
  book: BookPace
  scale: PaceScale
}

/** Time per page through one book: a dot for each reading, and the even line through them. */
export function BookPaceChart({ copy, language, book, scale }: BookPaceChartProps) {
  const [shown, setShown] = useState<PacePoint | null>(null)
  const { points, pages } = book
  const titleId = `book-pace-${book.bookId}`

  const inner = WIDTH - LEFT - RIGHT
  const x = (at: number) => LEFT + (pages === 1 ? 0.5 : (at - 1) / (pages - 1)) * inner
  const y = (seconds: number) =>
    HEIGHT -
    BOTTOM -
    ((Math.min(scale.top, seconds) - scale.bottom) / (scale.top - scale.bottom)) *
      (HEIGHT - BOTTOM - TOP)
  const trend = paceTrend(book, scale.top)
  const line = trend.map(({ at, secondsPerPage }) => `${x(at).toFixed(1)},${y(secondsPerPage).toFixed(1)}`)
  const size = points.length > 60 ? 3 : 4

  function follow(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const across = ((event.clientX - box.left) / box.width) * WIDTH
    setShown(nearestPoint(points, 1 + ((across - LEFT) / inner) * (pages - 1)))
  }

  return (
    <section className="book-pace" aria-labelledby={titleId}>
      <h3 id={titleId}>{book.title}</h3>
      <p>
        {shown ? (
          <>
            {formatDate(shown.date, language)} · <strong>{formatDuration(shown.secondsPerPage)}</strong>
            {shown.pages > 1 && ` ${copy.progress.perPage}`}
          </>
        ) : (
          <>
            {formatNumber(pages, language)} {pageWord(pages, language)} ·{' '}
            {formatDuration(book.secondsPerPage)} {copy.progress.perPage}
          </>
        )}
      </p>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`${copy.progress.timePerPage}: ${book.title}`}
        onPointerDown={follow}
        onPointerMove={follow}
        onPointerLeave={(event) => {
          // A finger leaves as soon as it is lifted. Its choice stays until another one.
          if (event.pointerType === 'mouse') setShown(null)
        }}
      >
        {scale.ticks.map((tick) => (
          <g key={tick}>
            <line className="pace-grid" x1={LEFT} x2={WIDTH - RIGHT} y1={y(tick)} y2={y(tick)} />
            <text x={LEFT - 8} y={y(tick)} dy="0.35em" textAnchor="end">
              {formatDuration(tick)}
            </text>
          </g>
        ))}
        <text x={pages === 1 ? x(1) : LEFT} y={HEIGHT - 6} textAnchor={pages === 1 ? 'middle' : 'start'}>
          {copy.progress.pageNumber} 1
        </text>
        {pages > 1 && (
          <text x={WIDTH - RIGHT} y={HEIGHT - 6} textAnchor="end">
            {formatNumber(pages, language)}
          </text>
        )}
        {shown && (
          <line className="pace-cross" x1={x(shown.at)} x2={x(shown.at)} y1={TOP} y2={HEIGHT - BOTTOM} />
        )}
        {points.map((point) => (
          <circle
            key={point.id}
            className={point.secondsPerPage > scale.top ? 'pace-dot pace-dot-above' : 'pace-dot'}
            cx={x(point.at)}
            cy={y(point.secondsPerPage)}
            r={size}
          />
        ))}
        {line.length > 0 && <polyline className="pace-trend" points={line.join(' ')} />}
        {shown && (
          <circle className="pace-chosen" cx={x(shown.at)} cy={y(shown.secondsPerPage)} r="5.5" />
        )}
      </svg>
    </section>
  )
}
