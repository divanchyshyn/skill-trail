import { useEffect, useState } from 'react'

import { formatDuration, formatNumber } from '../format'
import type { Copy } from '../i18n'
import { elapsedMs, elapsedWholeSeconds, type StopwatchState } from '../stopwatch'
import type { Language } from '../types'
import { WaitingNotice } from './WaitingNotice'

/** A second tap this soon is a slip, not another page. */
export const TAP_GUARD_MS = 2_000

interface ReadingScreenProps {
  copy: Copy
  language: Language
  clock: StopwatchState
  bookTitle: string
  /** Pages finished since Start. Changes when one is saved. */
  pagesRead: number
  depth: number
  /** Seconds for each of the latest pages, oldest first. */
  recentPages: { key: string; seconds: number }[]
  hideClock: boolean
  stuckPages: number
  onRetry: () => void
  onPageDone: () => void
  onPause: () => void
  onFinishDay: () => void
}

function Clock({ clock }: { clock: StopwatchState }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [])
  return <>{formatDuration(elapsedWholeSeconds(elapsedMs(clock, now)))}</>
}

/** Calm and dark: the time, and one large button for a finished page. */
export function ReadingScreen({
  copy,
  language,
  clock,
  bookTitle,
  pagesRead,
  depth,
  recentPages,
  hideClock,
  stuckPages,
  onRetry,
  onPageDone,
  onPause,
  onFinishDay,
}: ReadingScreenProps) {
  /** The page count for which the button is awake again. */
  const [readyFor, setReadyFor] = useState<number | null>(null)
  const guarded = readyFor !== pagesRead

  useEffect(() => {
    const timer = window.setTimeout(() => setReadyFor(pagesRead), TAP_GUARD_MS)
    return () => window.clearTimeout(timer)
  }, [pagesRead])

  const justSaved = guarded && pagesRead > 0

  return (
    <main className="reading-screen">
      <h1 id="workspace-read-title" className="reading-book" tabIndex={-1}>
        {bookTitle}
      </h1>

      <div className="reading-middle">
        {hideClock ? (
          <p className="reading-quiet">{copy.reading.running}</p>
        ) : (
          <>
            <p className="reading-time" role="timer" aria-live="off" aria-label={copy.reading.thisPage}>
              <Clock clock={clock} />
            </p>
            {recentPages.length > 0 && (
              <div className="recent-pages">
                <h2 id="recent-pages-title">{copy.reading.recentPages}</h2>
                <ol aria-labelledby="recent-pages-title">
                  {recentPages.map((page) => (
                    <li key={page.key}>{formatDuration(page.seconds)}</li>
                  ))}
                </ol>
              </div>
            )}
          </>
        )}
      </div>

      <div className="reading-controls">
        <WaitingNotice copy={copy} pages={stuckPages} onRetry={onRetry} />
        <p className="page-saved" role="status">
          {justSaved && (
            <>
              {copy.reading.pageSaved} · {formatNumber(depth, language)} m
            </>
          )}
        </p>
        <button
          type="button"
          className="page-done-button"
          aria-disabled={guarded}
          onClick={() => {
            if (!guarded) onPageDone()
          }}
        >
          {copy.reading.pageDone}
        </button>
        <div className="reading-small-buttons">
          <button type="button" className="quiet-button" onClick={onPause}>
            {copy.reading.pause}
          </button>
          <button type="button" className="quiet-button" onClick={onFinishDay}>
            {copy.reading.finishDay}
          </button>
        </div>
      </div>
    </main>
  )
}
