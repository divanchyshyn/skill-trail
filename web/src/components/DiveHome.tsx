import { useEffect, useState } from 'react'

import type { Passer } from '../dive'
import { FindsBar } from '../discoveries/FindsBar'
import { animalOn, loadPasser, PASSING_ANIMALS } from '../discoveries/passers'
import { formatDuration, formatNumber, pageWord } from '../format'
import type { Copy } from '../i18n'
import type { Book, Language } from '../types'
import type { WeekDay } from '../week'
import { BookPicker } from './BookPicker'
import { DiveScene, firstDepth } from './DiveScene'
import { WaitingNotice } from './WaitingNotice'
import { WeekLamps } from './WeekLamps'

interface DiveHomeProps {
  copy: Copy
  language: Language
  /** False while another screen covers this one. The boat waits where it is. */
  active: boolean
  depth: number
  today: string
  week: WeekDay[]
  pagesToday: number
  /** Time per page for the latest pages. The last one is the page just read. */
  recentPages: { key: string; seconds: number }[]
  books: Book[]
  book: Book | null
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
  onGrownUps: () => void
}

export function DiveHome({
  copy,
  language,
  active,
  depth,
  today,
  week,
  pagesToday,
  recentPages,
  books,
  book,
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
  onGrownUps,
}: DiveHomeProps) {
  const [shownDepth, setShownDepth] = useState(() => firstDepth(depth))
  const [picking, setPicking] = useState(false)
  const animal = animalOn(today, depth)
  const [passer, setPasser] = useState<Passer | null>(null)
  const [passing, setPassing] = useState<string | null>(null)
  const passingBy = PASSING_ANIMALS.find(({ id }) => id === passing)

  useEffect(() => {
    let changed = false
    const next = animal ? loadPasser(animal) : Promise.resolve(null)
    next.then(
      (loaded) => {
        if (!changed) setPasser(loaded)
      },
      // Without a connection the water is empty.
      () => undefined,
    )
    return () => {
      changed = true
    }
  }, [animal])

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
    if (!book) {
      return (
        <button type="button" className="main-button" onClick={onAddBook}>
          {copy.dive.addBook}
        </button>
      )
    }
    return (
      <>
        <FindsBar
          depth={shownDepth}
          language={language}
          shown={shownFinds}
          guarded={guarded}
          onLogbook={onLogbook}
        />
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
    )
  }

  return (
    <main className={active ? 'dive-home' : 'dive-home dive-home-covered'} inert={!active}>
      <DiveScene
        depth={depth}
        active={active}
        onDepth={setShownDepth}
        onArrive={onArrive}
        passer={passer}
        onPass={setPassing}
      />

      <header className="dive-top">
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
        {passingBy && <p className="passing-name">{passingBy.name[language]}</p>}
      </header>

      <div className="dive-controls">
        {active && <WaitingNotice copy={copy} pages={stuckPages} onRetry={onRetry} />}
        {controls()}
      </div>
    </main>
  )
}
