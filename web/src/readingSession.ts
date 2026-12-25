import { readStored, writeStored } from './device'
import {
  IDLE_STOPWATCH,
  LONGEST_PAGE_MS,
  elapsedMs,
  elapsedWholeSeconds,
  pauseStopwatch,
  restoreStopwatch,
  resumeStopwatch,
  startStopwatch,
  type StopwatchState,
} from './stopwatch'
import type { NewReading } from './types'

/**
 * The reading going on at this device, and finished pages the server has not
 * confirmed yet. Both live in one stored value, so finishing a page (keep it,
 * restart the clock) happens completely or not at all.
 */
export interface ReadingSession {
  clock: StopwatchState
  /** The book the clock is running for. */
  bookId: number | null
  /** Pages finished since Start. */
  pagesRead: number
  waiting: WaitingReading[]
}

export interface WaitingReading extends NewReading {
  /** Repeated on every attempt, so the server stores the reading once. */
  requestId: string
  /** Its number on the server, once that has answered. */
  savedId?: number
}

export const NO_SESSION: ReadingSession = {
  clock: IDLE_STOPWATCH,
  bookId: null,
  pagesRead: 0,
  waiting: [],
}

export const SESSION_KEY = 'reading'

function isWaitingReading(value: unknown): value is WaitingReading {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    typeof item.requestId === 'string' &&
    typeof item.activityDate === 'string' &&
    Number.isInteger(item.bookId) &&
    Number.isInteger(item.pages) &&
    Number.isInteger(item.activeSeconds)
  )
}

export function loadSession(): ReadingSession {
  const stored = readStored(SESSION_KEY)
  if (typeof stored !== 'object' || stored === null) return NO_SESSION
  const { clock, bookId, pagesRead, waiting } = stored as Record<string, unknown>
  const pages = Array.isArray(waiting) ? waiting.filter(isWaitingReading) : []
  const restored = restoreStopwatch(clock)
  if (restored.phase === 'idle' || typeof bookId !== 'number') {
    return { ...NO_SESSION, waiting: pages }
  }
  return {
    clock: restored,
    bookId,
    pagesRead: typeof pagesRead === 'number' ? pagesRead : 0,
    waiting: pages,
  }
}

/** Always starts from what is stored, so two open windows do not overwrite each other's pages. */
export function changeSession(change: (session: ReadingSession) => ReadingSession): ReadingSession {
  const next = change(loadSession())
  writeStored(SESSION_KEY, next)
  return next
}

export function newRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function startReading(session: ReadingSession, bookId: number, now: number): ReadingSession {
  return { ...session, clock: startStopwatch(now), bookId, pagesRead: 0 }
}

export function pauseReading(session: ReadingSession, now: number): ReadingSession {
  return { ...session, clock: pauseStopwatch(session.clock, now) }
}

/** Goes on where the pause began. A clock that ran out starts the page over. */
export function resumeReading(session: ReadingSession, now: number): ReadingSession {
  const ranOut = elapsedMs(session.clock, now) >= LONGEST_PAGE_MS
  return { ...session, clock: ranOut ? startStopwatch(now) : resumeStopwatch(session.clock, now) }
}

/** Keeps one page and starts timing the next. A paused clock stays paused, at zero. */
export function finishPage(
  session: ReadingSession,
  now: number,
  date: string,
  requestId: string,
): ReadingSession {
  if (session.clock.phase === 'idle' || session.bookId === null) return session
  const page: WaitingReading = {
    bookId: session.bookId,
    activityDate: date,
    pages: 1,
    activeSeconds: Math.max(1, elapsedWholeSeconds(elapsedMs(session.clock, now))),
    requestId,
  }
  const fresh = startStopwatch(now)
  return {
    ...session,
    clock: session.clock.phase === 'running' ? fresh : pauseStopwatch(fresh, now),
    pagesRead: session.pagesRead + 1,
    waiting: [...session.waiting, page],
  }
}

/** Puts the clock away. Waiting pages stay until the server has them. */
export function endReading(session: ReadingSession): ReadingSession {
  return { ...NO_SESSION, waiting: session.waiting }
}

export function addWaiting(session: ReadingSession, readings: WaitingReading[]): ReadingSession {
  return { ...session, waiting: [...session.waiting, ...readings] }
}

export function markSaved(session: ReadingSession, requestId: string, savedId: number): ReadingSession {
  return {
    ...session,
    waiting: session.waiting.map((item) =>
      item.requestId === requestId ? { ...item, savedId } : item,
    ),
  }
}

export function dropWaiting(session: ReadingSession, requestIds: readonly string[]): ReadingSession {
  return {
    ...session,
    waiting: session.waiting.filter((item) => !requestIds.includes(item.requestId)),
  }
}

export function unsaved(session: ReadingSession): WaitingReading[] {
  return session.waiting.filter((item) => item.savedId === undefined)
}

/** Ids of the pages the server has confirmed. The next answer with all readings includes them. */
export function savedIds(session: ReadingSession): string[] {
  return session.waiting.filter((item) => item.savedId !== undefined).map((item) => item.requestId)
}
