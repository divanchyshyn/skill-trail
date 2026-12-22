import { useEffect, useRef, useState } from 'react'

import { formatDuration } from '../format'
import type { Copy } from '../i18n'
import {
  IDLE_STOPWATCH,
  cancelStopwatch,
  elapsedMs,
  elapsedWholeSeconds,
  pauseStopwatch,
  resumeStopwatch,
  startStopwatch,
  stopStopwatch,
  type StopwatchState,
} from '../stopwatch'
import type { Book, NewReading } from '../types'
import { ReadingFields } from './ReadingFields'
import { osloDate } from '../useOsloDate'

interface StopwatchPanelProps {
  copy: Copy
  books: Book[]
  today: string
  compact?: boolean
  onOpen?: () => void
  onSubmit: (reading: NewReading) => Promise<void>
  onUnauthorized: () => void
  onActiveChange: (active: boolean) => void
}

export function StopwatchPanel({
  copy,
  books,
  today,
  compact = false,
  onOpen,
  onSubmit,
  onUnauthorized,
  onActiveChange,
}: StopwatchPanelProps) {
  const [stopwatch, setStopwatch] = useState<StopwatchState>(IDLE_STOPWATCH)
  const [now, setNow] = useState(() => Date.now())
  const [notice, setNotice] = useState(false)
  const [confirmationDate, setConfirmationDate] = useState(today)
  const previousPhase = useRef<StopwatchState['phase']>('idle')
  const stopwatchHeadingRef = useRef<HTMLHeadingElement>(null)
  const confirmationHeadingRef = useRef<HTMLHeadingElement>(null)
  const pauseButtonRef = useRef<HTMLButtonElement>(null)
  const resumeButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (stopwatch.phase !== 'running') return
    const interval = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(interval)
  }, [stopwatch.phase])

  useEffect(() => {
    if (stopwatch.phase === 'idle') return
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [stopwatch.phase])

  useEffect(() => {
    onActiveChange(stopwatch.phase !== 'idle')
  }, [stopwatch.phase, onActiveChange])

  useEffect(
    () => () => {
      onActiveChange(false)
    },
    [onActiveChange],
  )

  useEffect(() => {
    const previous = previousPhase.current
    previousPhase.current = stopwatch.phase
    if (stopwatch.phase === 'confirming') {
      confirmationHeadingRef.current?.focus()
      return
    }
    if (previous === 'confirming') {
      stopwatchHeadingRef.current?.focus()
      return
    }
    if (stopwatch.phase === 'running' && previous !== 'running') {
      pauseButtonRef.current?.focus()
    } else if (stopwatch.phase === 'paused' && previous !== 'paused') {
      resumeButtonRef.current?.focus()
    }
  }, [stopwatch.phase])

  function begin() {
    const at = Date.now()
    setNow(at)
    setNotice(false)
    setStopwatch(startStopwatch(at))
  }

  function pause() {
    const at = Date.now()
    setNow(at)
    setStopwatch((current) => pauseStopwatch(current, at))
  }

  function resume() {
    const at = Date.now()
    setNow(at)
    setStopwatch((current) => resumeStopwatch(current, at))
  }

  function stop() {
    const at = Date.now()
    const stoppedOn = osloDate(new Date(at))
    setNow(at)
    setConfirmationDate(stoppedOn)
    setStopwatch((current) => stopStopwatch(current, at))
  }

  function cancel() {
    setStopwatch(cancelStopwatch())
    setNotice(false)
  }

  const activeSeconds = elapsedWholeSeconds(elapsedMs(stopwatch, now))
  const full =
    stopwatch.phase === 'confirming' ? (
      <article className="entry-card entry-card-confirm" aria-labelledby="stopwatch-confirm-title">
        <h3 id="stopwatch-confirm-title" ref={confirmationHeadingRef} tabIndex={-1}>
          {copy.adult.confirmationTitle}
        </h3>
        <p className="form-note">{copy.adult.confirmationIntro}</p>
        <ReadingFields
          uid="stopwatch-confirm"
          copy={copy}
          books={books}
          today={confirmationDate > today ? confirmationDate : today}
          fixedDefaultDate={confirmationDate}
          initialSeconds={elapsedWholeSeconds(stopwatch.accumulatedMs)}
          submitLabel={copy.adult.confirmReading}
          onSubmit={async (reading) => {
            await onSubmit(reading)
            setStopwatch(cancelStopwatch())
            setNotice(true)
          }}
          onUnauthorized={onUnauthorized}
          onCancel={cancel}
          cancelLabel={copy.adult.cancel}
        />
      </article>
    ) : (
      <article className="entry-card" aria-labelledby="stopwatch-title">
        <h3 id="stopwatch-title" ref={stopwatchHeadingRef} tabIndex={-1}>
          {copy.adult.stopwatchTitle}
        </h3>
        <p className="form-note">{copy.adult.stopwatchIntro}</p>

        <div className="stopwatch-clock">
          <span className="stopwatch-label">{copy.adult.activeTime}</span>
          <output
            className="stopwatch-time"
            role="timer"
            aria-live="off"
            aria-label={copy.adult.activeTime}
          >
            {formatDuration(activeSeconds)}
          </output>
        </div>

        <div className="stopwatch-controls">
          {stopwatch.phase === 'idle' && (
            <button
              className="button button-primary"
              type="button"
              onClick={begin}
              disabled={books.length === 0}
            >
              {copy.adult.start}
            </button>
          )}
          {stopwatch.phase === 'running' && (
            <>
              <button
                ref={pauseButtonRef}
                className="button button-secondary"
                type="button"
                onClick={pause}
              >
                {copy.adult.pause}
              </button>
              <button className="button button-stop" type="button" onClick={stop}>
                {copy.adult.stop}
              </button>
            </>
          )}
          {stopwatch.phase === 'paused' && (
            <>
              <button
                ref={resumeButtonRef}
                className="button button-primary"
                type="button"
                onClick={resume}
              >
                {copy.adult.resume}
              </button>
              <button className="button button-stop" type="button" onClick={stop}>
                {copy.adult.stop}
              </button>
            </>
          )}
        </div>

        {books.length === 0 && <p className="form-note">{copy.adult.booksEmpty}</p>}
        {stopwatch.phase !== 'idle' && (
          <p className="form-note">{copy.adult.stopwatchLeaveHint}</p>
        )}
        {notice && (
          <p className="form-success" role="status">
            {copy.adult.readingSaved}
          </p>
        )}
      </article>
    )

  const dockLabel =
    stopwatch.phase === 'running'
      ? copy.adult.stopwatchRunning
      : stopwatch.phase === 'paused'
        ? copy.adult.stopwatchPaused
        : copy.adult.stopwatchWaiting

  return (
    <>
      <div className="stopwatch-persistent" hidden={compact}>
        {full}
      </div>
      {compact && stopwatch.phase !== 'idle' && (
        <div className="stopwatch-dock" aria-label={copy.adult.stopwatchDockLabel}>
          <span className="stopwatch-dock-label">{dockLabel}</span>
          <span className="stopwatch-dock-time">{formatDuration(activeSeconds)}</span>
          <a
            className="button button-secondary button-small"
            href="#/record"
            onClick={(event) => {
              if (!onOpen) return
              event.preventDefault()
              onOpen()
            }}
          >
            {copy.adult.returnToStopwatch}
          </a>
        </div>
      )}
    </>
  )
}
