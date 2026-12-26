import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { BOOK_CHOICE_KEY, chooseBook, currentBook, restoreChoice } from '../currentBook'
import { api } from '../api'
import { depthOf } from '../depth'
import { readStored, writeStored } from '../device'
import { FindScreen } from '../discoveries/FindScreen'
import { Logbook } from '../discoveries/Logbook'
import { findToShow, loadShownFinds, rememberShown } from '../discoveries/logic'
import type { Copy } from '../i18n'
import { sortOldestFirst } from '../logbook'
import {
  addWaiting,
  endReading,
  finishPage,
  loadSession,
  newRequestId,
  pauseReading,
  resumeReading,
  startReading,
  unsaved,
} from '../readingSession'
import { isNearlyRead, stationAt, stationsOf } from '../stations'
import { LONGEST_PAGE_MS, elapsedMs, elapsedWholeSeconds } from '../stopwatch'
import type { Book, Language, NewReading } from '../types'
import { osloDate } from '../useOsloDate'
import type { Records } from '../useRecords'
import { useRoute } from '../useRoute'
import { useWakeLock } from '../useWakeLock'
import { weekOf } from '../week'
import { isGrownUpPage } from '../workspacePages'
import { DiveHome } from './DiveHome'
import { GrownUpArea } from './GrownUpArea'
import { NewBookScreen } from './NewBookScreen'
import { ReadingScreen } from './ReadingScreen'
import { StationScreen } from './StationScreen'
import { WorkshopScreen, lift, type Shown } from './WorkshopScreen'

export const HIDE_CLOCK_KEY = 'hide-clock'

const RECENT_PAGES = 4
/** Start and "Page done" lie over each other. A second tap this soon is a slip. */
export const TAP_GUARD_MS = 2_000
/** Less than this is an accidental start, not a page somebody was reading. */
const NOTICEABLE_SECONDS = 20

const NOTHING_SHOWN: Shown = { tryOn: null, focus: { on: null, lift: 0 } }

interface WorkspaceProps {
  copy: Copy
  language: Language
  today: string
  records: Records & { progress: NonNullable<Records['progress']>; books: NonNullable<Records['books']> }
  languagePending: boolean
  languageError: boolean
  onLanguageChange: (language: Language) => void
  /** Ends the session on the server and forgets what this device keeps. */
  onSignOut: () => Promise<void>
  logoutError: boolean
  onUnauthorized: () => void
}

/** Everything behind the password: the dive, the reading screen and the grown-up area. */
export function Workspace({
  copy,
  language,
  today,
  records,
  languagePending,
  languageError,
  onLanguageChange,
  onSignOut,
  logoutError,
  onUnauthorized,
}: WorkspaceProps) {
  const { progress, books, session, change, sync, changeSubmarine, changeBook } = records
  const { clock, waiting } = session
  const { readings, submarine } = progress

  const pause = useCallback(() => change((current) => pauseReading(current, Date.now())), [change])
  const { page: route, navigate, leave } = useRoute(clock.phase === 'running', pause)
  const leaveNewBook = useCallback(() => leave('new-book'), [leave])
  const [choice, setChoice] = useState(() => restoreChoice(readStored(BOOK_CHOICE_KEY)))
  const [asking, setAsking] = useState(false)
  const [hideClock, setHideClock] = useState(() => readStored(HIDE_CLOCK_KEY) === true)
  const [signingOut, setSigningOut] = useState(false)
  const [guarded, setGuarded] = useState(false)
  const [finish, setFinish] = useState<{ bookId: number; state: 'saving' | 'failed' } | null>(null)
  /** The book whose station is being looked at, and whether it was finished just now. */
  const [visited, setVisited] = useState<{ bookId: number; isNew: boolean } | null>(null)
  const stations = useMemo(() => stationsOf(books, readings, waiting), [books, readings, waiting])
  const visitedStation =
    route === 'station' ? stations.find((station) => station.book.id === visited?.bookId) : undefined
  // Without a station to look at, as after a reload, there is only the dive.
  const page = route === 'station' && !visitedStation ? 'dive' : route
  /** The dive is built when it is first shown, and waits behind the other screens from then on. */
  const [diveOpened, setDiveOpened] = useState(false)
  if ((page === 'dive' || page === 'workshop' || page === 'station') && !diveOpened) setDiveOpened(true)
  /** What the Workshop shows on the boat while it is open. */
  const [shown, setShown] = useState<Shown>(NOTHING_SHOWN)
  /** Where the boat last came to rest after a descent. Only that brings up a find. */
  const [arrivedAt, setArrivedAt] = useState<number | null>(null)
  const [shownFinds, setShownFinds] = useState(loadShownFinds)
  const firstPage = useRef(true)
  /** Where the logbook was when a station was opened from it. */
  const logbookPlace = useRef<number | null>(null)

  useWakeLock(clock.phase === 'running')

  useEffect(() => {
    if (!guarded) return
    const timer = window.setTimeout(() => setGuarded(false), TAP_GUARD_MS)
    return () => window.clearTimeout(timer)
  }, [guarded])

  // A clock that was forgotten stops by itself.
  useEffect(() => {
    if (clock.phase !== 'running') return
    const timer = window.setTimeout(pause, LONGEST_PAGE_MS - elapsedMs(clock, Date.now()))
    return () => window.clearTimeout(timer)
  }, [clock, pause])

  // Each page chooses where it opens, also after a reload.
  useEffect(() => {
    window.history.scrollRestoration = 'manual'
  }, [])

  const readerView = !isGrownUpPage(page) && page !== 'logbook'
  useEffect(() => {
    // The reader's screens fill the window exactly and never scroll as a whole.
    document.documentElement.dataset.view = readerView ? 'reader' : 'grown-up'
    return () => {
      delete document.documentElement.dataset.view
    }
  }, [readerView])

  const book = currentBook(books, readings, choice)
  const depth = depthOf(progress.summary.totalPages, waiting)
  const pagesOfBook = [...readings, ...waiting]
    .filter((item) => item.bookId === book?.id)
    .reduce((sum, item) => sum + item.pages, 0)
  const station = visitedStation ?? stationAt(stations, depth)
  const find =
    page === 'dive' && clock.phase === 'idle' && arrivedAt !== null && arrivedAt <= depth
      ? findToShow(arrivedAt, shownFinds)
      : null
  const stuckPages = records.sendFailed ? unsaved(session).length : 0

  const findOpen = find !== null
  useEffect(() => {
    // A find takes the focus by itself. When it closes, the dive gets it back.
    if (findOpen) return
    if (firstPage.current) firstPage.current = false
    else document.getElementById(`workspace-${page}-title`)?.focus()
    // The way down opens at its end, where the boat is.
    const end = page === 'history' || page === 'logbook' ? document.documentElement.scrollHeight : 0
    window.scrollTo(0, (page === 'logbook' ? logbookPlace.current : null) ?? end)
    if (page !== 'station') logbookPlace.current = null
  }, [page, findOpen])

  const week = useMemo(
    () => weekOf(today, [...readings, ...waiting].map((item) => item.activityDate), language),
    [today, readings, waiting, language],
  )
  const pagesToday = [...readings, ...waiting]
    .filter((item) => item.activityDate === today)
    .reduce((sum, item) => sum + item.pages, 0)
  const recentPages = useMemo(
    () =>
      [
        ...sortOldestFirst(readings).map((item) => ({ ...item, key: `r${item.id}` })),
        ...waiting.map((item) => ({ ...item, key: item.requestId })),
      ]
        // Pages from the notebook can be older than the last one read.
        .sort((a, b) => a.activityDate.localeCompare(b.activityDate))
        .slice(-RECENT_PAGES)
        .map((item) => ({ key: item.key, seconds: item.activeSeconds / item.pages })),
    [readings, waiting],
  )

  function keepPage() {
    const now = Date.now()
    const requestId = newRequestId()
    change((current) => finishPage(current, now, osloDate(new Date(now)), requestId))
    setGuarded(true)
    setArrivedAt(null)
    void sync()
  }

  /** Pages from the notebook go the same safe way as pages read with the clock. */
  function addReadings(typed: NewReading[]) {
    const added = typed.map((reading) => ({ ...reading, requestId: newRequestId() }))
    change((current) => addWaiting(current, added))
    void sync()
  }

  /** Stops the clock, and asks about the page it was on unless it had only just begun. */
  function finishDay() {
    const now = Date.now()
    const seconds = elapsedWholeSeconds(elapsedMs(clock, now))
    if (seconds < NOTICEABLE_SECONDS) {
      change(endReading)
      return
    }
    change((current) => pauseReading(current, now))
    setAsking(true)
  }

  function answer(finished: boolean) {
    setAsking(false)
    if (finished) keepPage()
    else change(endReading)
  }

  function pickBook(bookId: number) {
    const next = chooseBook(bookId, readings)
    writeStored(BOOK_CHOICE_KEY, next)
    setChoice(next)
  }

  async function finishBook({ id }: Book) {
    if (finish?.state === 'saving') return
    setFinish({ bookId: id, state: 'saving' })
    try {
      await changeBook(() => api.finishBook(id, osloDate(new Date())))
    } catch {
      setFinish({ bookId: id, state: 'failed' })
      return
    }
    setFinish(null)
    setVisited({ bookId: id, isNew: true })
    navigate('station')
    void sync()
  }

  async function undoFinish({ id }: Book) {
    await changeBook(() => api.clearBookFinish(id))
    leave('station')
    void sync()
  }

  const inWorkshop = page === 'workshop'
  const tryOn = inWorkshop ? shown.tryOn : null
  const look = {
    parts: tryOn !== null && !submarine.parts.includes(tryOn) ? [...submarine.parts, tryOn] : submarine.parts,
    name: submarine.name,
  }

  function changeHideClock(next: boolean) {
    writeStored(HIDE_CLOCK_KEY, next)
    setHideClock(next)
  }

  async function signOut() {
    setSigningOut(true)
    if (unsaved(session).length > 0) await sync()
    const now = loadSession()
    const question =
      unsaved(now).length > 0
        ? copy.workspace.signOutUnsaved
        : now.clock.phase !== 'idle'
          ? copy.workspace.signOutClock
          : null
    if (question === null || window.confirm(question)) await onSignOut()
    setSigningOut(false)
  }

  return (
    <>
      {diveOpened && (
        <DiveHome
          copy={copy}
          language={language}
          active={page === 'dive' && !find}
          focus={
            inWorkshop ? shown.focus : visitedStation ? { on: 'station', lift: lift(0.12) || 0.05 } : null
          }
          look={look}
          choices={submarine.waiting}
          depth={depth}
          visit={visitedStation?.depth ?? null}
          station={
            station && { depth: station.depth, title: station.book.title, cover: station.book.cover }
          }
          hasStations={stations.length > 0}
          today={today}
          week={week}
          pagesToday={pagesToday}
          recentPages={recentPages}
          books={books}
          book={book}
          finishing={
            book && pagesOfBook > 0
              ? {
                  isNear: isNearlyRead(book, pagesOfBook),
                  saving: finish?.state === 'saving',
                  failed: finish?.state === 'failed' && finish.bookId === book.id,
                  onFinish: () => void finishBook(book),
                }
              : null
          }
          openPage={
            clock.phase === 'paused'
              ? {
                  seconds: elapsedWholeSeconds(clock.accumulatedMs),
                  stoppedByItself: clock.accumulatedMs >= LONGEST_PAGE_MS,
                  asking,
                }
              : null
          }
          hideClock={hideClock}
          guarded={guarded}
          stuckPages={stuckPages}
          shownFinds={shownFinds}
          onArrive={setArrivedAt}
          onLogbook={() => navigate('logbook')}
          onRetry={() => void sync()}
          onStart={() => {
            if (!book) return
            change((current) => startReading(current, book.id, Date.now()))
            setGuarded(true)
          }}
          onResume={() => {
            change((current) => resumeReading(current, Date.now()))
            setGuarded(true)
          }}
          onFinishDay={finishDay}
          onAnswer={answer}
          onChooseBook={pickBook}
          onAddBook={() => navigate('new-book')}
          onWorkshop={() => navigate('workshop')}
          onGrownUps={() => navigate('history')}
        />
      )}

      {find && (
        <FindScreen
          key={find.id}
          find={find}
          language={language}
          onClose={() => setShownFinds(rememberShown(find.id))}
        />
      )}

      {page === 'logbook' && (
        <Logbook
          copy={copy}
          language={language}
          depth={depth}
          stations={stations}
          shown={shownFinds}
          onShown={(opened) => setShownFinds(rememberShown(opened.id))}
          onVisit={(chosen) => {
            logbookPlace.current = window.scrollY
            setVisited({ bookId: chosen.book.id, isNew: false })
            navigate('station')
          }}
          onBack={() => leave('logbook')}
        />
      )}

      {page === 'read' && (
        <ReadingScreen
          copy={copy}
          clock={clock}
          bookTitle={books.find((item) => item.id === session.bookId)?.title ?? ''}
          hideClock={hideClock}
          guarded={guarded}
          stuckPages={stuckPages}
          onRetry={() => void sync()}
          onPageDone={keepPage}
          onPause={pause}
        />
      )}

      {page === 'new-book' && (
        <NewBookScreen
          copy={copy}
          onAdded={async (added) => {
            pickBook(added.id)
            await sync()
          }}
          onCoverChosen={async () => {
            await sync()
            leaveNewBook()
          }}
          onClose={leaveNewBook}
          onUnauthorized={onUnauthorized}
        />
      )}

      {inWorkshop && (
        <WorkshopScreen
          copy={copy}
          language={language}
          submarine={submarine}
          onShow={setShown}
          onChoose={(part) => changeSubmarine(() => api.choosePart(part))}
          onName={(name) => changeSubmarine(() => api.nameSubmarine(name))}
          onOutdated={() => void sync()}
          onClose={() => leave('workshop')}
        />
      )}

      {visitedStation && (
        <StationScreen
          copy={copy}
          language={language}
          station={visitedStation}
          isNew={visited?.isNew ?? false}
          onUndo={() => undoFinish(visitedStation.book)}
          onClose={() => leave('station')}
        />
      )}

      {isGrownUpPage(page) && (
        <GrownUpArea
          copy={copy}
          language={language}
          page={page}
          onNavigate={navigate}
          progress={progress}
          books={books}
          currentBook={book}
          today={today}
          loadFailed={records.loadFailed}
          stuckPages={stuckPages}
          onAddReadings={addReadings}
          onRefresh={sync}
          onUnauthorized={onUnauthorized}
          languagePending={languagePending}
          languageError={languageError}
          onLanguageChange={onLanguageChange}
          hideClock={hideClock}
          onHideClockChange={changeHideClock}
          signingOut={signingOut}
          logoutError={logoutError}
          onSignOut={() => void signOut()}
        />
      )}
    </>
  )
}
