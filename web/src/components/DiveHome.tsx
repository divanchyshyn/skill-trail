import { useCallback, useState } from 'react'

import { FindsBar } from '../discoveries/FindsBar'
import { companyOn, JELLIES, SHOALS } from '../discoveries/companions'
import { animalsOn, PASSING_ANIMALS } from '../discoveries/passers'
import { formatDuration, formatNumber, pageWord } from '../format'
import type { BoatFocus, BoatLook, BookStation } from '../dive'
import type { Copy } from '../i18n'
import type { Book, Language } from '../types'
import type { WeekDay } from '../week'
import { BookPicker } from './BookPicker'
import { DiveScene, firstDepth } from './DiveScene'
import { FinishButton, type Finishing } from './FinishButton'
import { WaitingNotice } from './WaitingNotice'
import { WeekLamps } from './WeekLamps'

interface DiveHomeProps {
  copy: Copy
  language: Language
  /** False while another screen covers this one. The boat waits where it is. */
  active: boolean
  /** A screen that lies over the picture is open, and has turned the camera to this. */
  focus: BoatFocus | null
  look: BoatLook
  /** How many parts can be chosen in the Workshop. */
  choices: number
  depth: number
  /** The depth of a station the reader looks at, or null. */
  visit: number | null
  /** The research station where the boat is, or null. */
  station: BookStation | null
  /** There is a station somewhere on the way down. */
  hasStations: boolean
  today: string
  week: WeekDay[]
  pagesToday: number
  /** Time per page for the latest pages. The last one is the page just read. */
  recentPages: { key: string; seconds: number }[]
  books: Book[]
  book: Book | null
  /** Finishing that book, or null if no page of it has been read. */
  finishing: Finishing | null
  /** A page that is not finished: its time so far, and whether to ask what became of it. */
  openPage: { seconds: number; stoppedByItself: boolean; asking: boolean } | null
  hideClock: boolean
  /** True for a moment after a finished page, when a tap is a slip. */
  guarded: boolean
  /** Pages the server did not take yet, when sending them has failed. */
  stuckPages: number
  /** The finds this device has shown. */
  shownFinds: ReadonlySet<string>
  /** The boat has come down to this depth. */
  onArrive: (depth: number) => void
  onLogbook: () => void
  onRetry: () => void
  onStart: () => void
  onResume: () => void
  onFinishDay: () => void
  onAnswer: (finished: boolean) => void
  onChooseBook: (bookId: number) => void
  onAddBook: () => void
  onWorkshop: () => void
  onGrownUps: () => void
}

/** Everyone in the water who has a name. */
const ALIVE = [...PASSING_ANIMALS, ...SHOALS, ...JELLIES]

export function DiveHome({
  copy,
  language,
  active,
  focus,
  look,
  choices,
  depth,
  visit,
  station,
  hasStations,
  today,
  week,
  pagesToday,
  recentPages,
  books,
  book,
  finishing,
  openPage,
  hideClock,
  guarded,
  stuckPages,
  shownFinds,
  onArrive,
  onLogbook,
  onRetry,
  onStart,
  onResume,
  onFinishDay,
  onAnswer,
  onChooseBook,
  onAddBook,
  onWorkshop,
  onGrownUps,
}: DiveHomeProps) {
  const [shownDepth, setShownDepth] = useState(() => firstDepth(depth))
  const [picking, setPicking] = useState(false)
  // The book that was being chosen among the others is finished now.
  if (picking && focus?.on === 'station') setPicking(false)
  /** How many animals have passed since the app was opened. They take turns. */
  const [passed, setPassed] = useState(0)
  const [passing, setPassing] = useState<string | null>(null)
  const [around, setAround] = useState<readonly string[]>([])
  const animals = animalsOn(today, depth)
  const passer = animals[passed % animals.length] ?? null
  const onPass = useCallback((id: string | null) => {
    setPassing(id)
    if (id === null) setPassed((count) => count + 1)
  }, [])
  const inView = [passing, ...around].flatMap((id) => ALIVE.find((animal) => animal.id === id) ?? [])

  function controls() {
    if (openPage?.asking) {
      return (
        <section className="reader-card" aria-labelledby="page-question">
          <h2 id="page-question">{copy.dive.askPageDone}</h2>
          {!hideClock && (
            <p>
              {copy.reading.thisPage}: {formatDuration(openPage.seconds)}
            </p>
          )}
          <button type="button" className="main-button" onClick={() => onAnswer(true)}>
            {copy.dive.answerDone}
          </button>
          <button type="button" className="second-button" onClick={() => onAnswer(false)}>
            {copy.dive.answerNotDone}
          </button>
        </section>
      )
    }
    if (openPage) {
      return (
        <>
          {openPage.stoppedByItself && <p className="reader-note">{copy.dive.stoppedByItself}</p>}
          <button type="button" className="main-button" onClick={onResume}>
            {copy.dive.resume}
          </button>
          <button type="button" className="second-button" onClick={onFinishDay}>
            {copy.reading.finishDay}
          </button>
        </>
      )
    }
    if (picking) {
      return (
        <BookPicker
          copy={copy}
          books={books}
          currentId={book?.id ?? null}
          finishing={finishing}
          onChoose={(bookId) => {
            onChooseBook(bookId)
            setPicking(false)
          }}
          onAddBook={() => {
            setPicking(false)
            onAddBook()
          }}
          onClose={() => setPicking(false)}
        />
      )
    }
    return (
      <>
        {/* At the very start there is only one thing to do. */}
        {(book || depth > 0) && (
          <FindsBar
            depth={shownDepth}
            language={language}
            shown={shownFinds}
            hasStations={hasStations}
            guarded={guarded}
            onLogbook={onLogbook}
          />
        )}
        {/* They wait for the boat to arrive, and stay until somebody wants them. */}
        {shownDepth === depth && (choices > 0 || finishing?.isNear) && (
          <div className="dive-offers">
            {finishing?.isNear && <FinishButton copy={copy} finishing={finishing} guarded={guarded} />}
            {choices > 0 && (
              <button
                type="button"
                className="lamp-button"
                aria-disabled={guarded}
                onClick={() => {
                  if (!guarded) onWorkshop()
                }}
              >
                {copy.workshop.newPart}
              </button>
            )}
          </div>
        )}
        {pagesToday > 0 && !hideClock && (
          <div className="recent-pages">
            <h2 id="recent-pages-title">{copy.dive.recentPages}</h2>
            <ol aria-labelledby="recent-pages-title">
              {recentPages.map((page) => (
                <li key={page.key}>{formatDuration(page.seconds)}</li>
              ))}
            </ol>
          </div>
        )}
        {book ? (
          <>
            <button
              type="button"
              className="book-button"
              aria-label={`${copy.dive.changeBook}: ${book.title}`}
              aria-disabled={guarded}
              onClick={() => {
                if (!guarded) setPicking(true)
              }}
            >
              <span className="book-button-title">{book.title}</span>
              <span aria-hidden="true">{copy.dive.changeBook}</span>
            </button>
            <button
              type="button"
              className="main-button"
              aria-disabled={guarded}
              onClick={() => {
                if (!guarded) onStart()
              }}
            >
              {copy.dive.start}
            </button>
          </>
        ) : (
          <button type="button" className="main-button" onClick={onAddBook}>
            {copy.dive.addBook}
          </button>
        )}
      </>
    )
  }

  const isBehind = focus !== null
  const state = active ? '' : isBehind ? ' dive-home-behind' : ' dive-home-covered'

  return (
    <main className={`dive-home${state}`} inert={!active && !isBehind} role={isBehind ? 'presentation' : undefined}>
      <DiveScene
        depth={depth}
        visit={visit}
        station={station}
        active={active || isBehind}
        look={look}
        focus={focus}
        onDepth={setShownDepth}
        onArrive={onArrive}
        passer={isBehind ? null : passer}
        onPass={onPass}
        company={companyOn(today, depth)}
        onCompany={setAround}
      />

      <header className="dive-top" inert={!active}>
        <h1 id="workspace-dive-title" tabIndex={-1}>
          <span className="dive-label">{copy.dive.depth}</span>{' '}
          <span className="dive-depth">
            {formatNumber(shownDepth, language)} <abbr title={copy.dive.metres}>m</abbr>
          </span>
        </h1>
        <button
          type="button"
          className="grown-up-button"
          aria-label={copy.dive.grownUps}
          title={copy.dive.grownUps}
          onClick={onGrownUps}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <WeekLamps days={week} copy={copy} />
        {pagesToday > 0 && (
          <p className="dive-today">
            {formatNumber(pagesToday, language)} {pageWord(pagesToday, language)} {copy.dive.today}
          </p>
        )}
        {inView.length > 0 && (
          <ul className="names-in-view">
            {inView.map(({ id, name }) => (
              <li key={id} className={id === passing ? 'passing-name' : undefined}>
                {name[language]}
              </li>
            ))}
          </ul>
        )}
      </header>

      <div className="dive-controls" inert={!active}>
        {active && <WaitingNotice copy={copy} pages={stuckPages} onRetry={onRetry} />}
        {controls()}
      </div>
    </main>
  )
}
