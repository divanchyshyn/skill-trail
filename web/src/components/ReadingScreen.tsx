import { useEffect, useState } from 'react'

import { formatDuration } from '../format'
import type { Copy } from '../i18n'
import { elapsedMs, elapsedWholeSeconds, type StopwatchState } from '../stopwatch'
import { WaitingNotice } from './WaitingNotice'

interface ReadingScreenProps {
  copy: Copy
  clock: StopwatchState
  bookTitle: string
  hideClock: boolean
  /** True for a moment after Start, when a tap is a slip. */
  guarded: boolean
  stuckPages: number
  onRetry: () => void
  onPageDone: () => void
  onPause: () => void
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
  clock,
  bookTitle,
  hideClock,
  guarded,
  stuckPages,
  onRetry,
  onPageDone,
  onPause,
}: ReadingScreenProps) {
  return (
    <main className="reading-screen">
      <h1 id="workspace-read-title" className="reading-book" tabIndex={-1}>
        {bookTitle}
      </h1>

      <div className="reading-middle">
        {hideClock ? (
          <p className="reading-quiet">{copy.reading.running}</p>
        ) : (
          <p className="reading-time" role="timer" aria-live="off" aria-label={copy.reading.thisPage}>
            <Clock clock={clock} />
          </p>
        )}
      </div>

      <div className="reading-controls">
        <WaitingNotice copy={copy} pages={stuckPages} onRetry={onRetry} />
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
        <button type="button" className="quiet-button" onClick={onPause}>
          {copy.reading.pause}
        </button>
      </div>
    </main>
  )
}
