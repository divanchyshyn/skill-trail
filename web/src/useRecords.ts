import { useCallback, useEffect, useRef, useState } from 'react'

import { ApiError, api } from './api'
import {
  changeSession,
  dropWaiting,
  loadSession,
  markSaved,
  savedIds,
  unsaved,
  type ReadingSession,
} from './readingSession'
import type { Book, Progress, Submarine } from './types'

export type ChangeSession = (step: (session: ReadingSession) => ReadingSession) => void

export interface Records {
  /** Null until the server has answered for the first time. */
  progress: Progress | null
  books: Book[] | null
  /** The last attempt to read them failed. */
  loadFailed: boolean
  /** Finished pages could not be sent. They stay here and are tried again. */
  sendFailed: boolean
  /** The reading going on at this device, and its pages on the way to the server. */
  session: ReadingSession
  change: ChangeSession
  /** Sends what is waiting, then reads everything again. */
  sync: () => Promise<void>
  /** Sends a change of the submarine and shows the answer at once. It rejects when that fails. */
  changeSubmarine: (request: () => Promise<Submarine>) => Promise<void>
  /** The same for a book. */
  changeBook: (request: () => Promise<Book>) => Promise<void>
}

interface Loaded {
  progress: Progress
  books: Book[]
}

const RETRY_MS = [2_000, 5_000, 15_000, 60_000]
/** After this long away the records may have changed on another device. */
const STALE_MS = 60_000

const isUnauthorized = (error: unknown): boolean => error instanceof ApiError && error.status === 401

type Sent = 'all' | 'some-refused' | 'unsure'

/** Sends one page at a time. After a lost answer nobody here knows whether the page was stored. */
async function sendWaiting(change: ChangeSession): Promise<Sent> {
  let sent: Sent = 'all'
  for (const { requestId, bookId, activityDate, pages, activeSeconds } of unsaved(loadSession())) {
    try {
      const saved = await api.addReading({ requestId, bookId, activityDate, pages, activeSeconds })
      change((session) => markSaved(session, requestId, saved.id))
    } catch (error: unknown) {
      if (isUnauthorized(error)) throw error
      if (!(error instanceof ApiError) || error.status >= 500) return 'unsure'
      // A refused page must not hold up the others.
      sent = 'some-refused'
    }
  }
  return sent
}

/** The records from the server together with what this device still has to send. */
export function useRecords(today: string, onUnauthorized: () => void): Records {
  const [session, setSession] = useState(loadSession)
  const [records, setRecords] = useState<Loaded | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [failedSends, setFailedSends] = useState(0)
  const mounted = useRef(false)
  const lastRead = useRef(0)
  const lane = useRef<Promise<void>>(Promise.resolve())

  const change = useCallback<ChangeSession>((step) => setSession(changeSession(step)), [])

  const run = useCallback(async () => {
    if (!mounted.current) return
    try {
      const sent = await sendWaiting(change)
      if (!mounted.current) return
      setFailedSends((count) => (sent === 'all' ? 0 : count + 1))
      // The answer could count a page that also counts as waiting, so it has to wait too.
      if (sent === 'unsure' && lastRead.current > 0) {
        setLoadFailed(true)
        return
      }
      // Only pages confirmed before the question are certain to be part of the answer.
      const included = savedIds(loadSession())
      const [progress, books] = await Promise.all([api.progress(), api.books()])
      if (!mounted.current) return
      lastRead.current = Date.now()
      change((current) => dropWaiting(current, included))
      setRecords({ progress, books })
      setLoadFailed(false)
    } catch (error: unknown) {
      if (!mounted.current) return
      if (isUnauthorized(error)) onUnauthorized()
      else setLoadFailed(true)
    }
  }, [change, onUnauthorized])

  // One at a time, so an answer never counts a page that is also counted as waiting.
  const sync = useCallback(() => {
    lane.current = lane.current.then(run)
    return lane.current
  }, [run])

  // In the same lane, so an answer that is older cannot take the change back again.
  const send = useCallback(
    <T,>(request: () => Promise<T>, apply: (current: Loaded, answer: T) => Loaded) => {
      const changed = lane.current.then(async () => {
        try {
          const answer = await request()
          setRecords((current) => current && apply(current, answer))
        } catch (error: unknown) {
          if (isUnauthorized(error)) onUnauthorized()
          throw error
        }
      })
      lane.current = changed.catch(() => undefined)
      return changed
    },
    [onUnauthorized],
  )

  const changeSubmarine = useCallback(
    (request: () => Promise<Submarine>) =>
      send(request, (current, submarine) => ({
        ...current,
        progress: { ...current.progress, submarine },
      })),
    [send],
  )

  const changeBook = useCallback(
    (request: () => Promise<Book>) =>
      send(request, (current, changed) => ({
        ...current,
        books: current.books.map((book) => (book.id === changed.id ? { ...book, ...changed } : book)),
      })),
    [send],
  )

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    void sync()
  }, [sync, today])

  useEffect(() => {
    if (failedSends === 0) return
    const delay = RETRY_MS[Math.min(failedSends, RETRY_MS.length) - 1]
    const timer = window.setTimeout(() => void sync(), delay)
    return () => window.clearTimeout(timer)
  }, [failedSends, sync])

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return
      // The network often needs another moment, so the next tries come quickly again.
      setFailedSends((count) => Math.min(count, 1))
      const stale = Date.now() - lastRead.current > STALE_MS
      if (stale || unsaved(loadSession()).length > 0) void sync()
    }
    const onStorage = () => setSession(loadSession())
    window.addEventListener('online', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('online', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('storage', onStorage)
    }
  }, [sync])

  return {
    progress: records?.progress ?? null,
    books: records?.books ?? null,
    loadFailed,
    sendFailed: failedSends > 0,
    session,
    change,
    sync,
    changeSubmarine,
    changeBook,
  }
}
