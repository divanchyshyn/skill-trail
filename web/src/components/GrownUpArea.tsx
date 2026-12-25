import { useState } from 'react'

import type { Copy } from '../i18n'
import type { ChartRange } from '../readingHistory'
import type { Book, Language, NewReading, Progress } from '../types'
import type { AppPage, GrownUpPage } from '../workspacePages'
import { AppFrame } from './AppFrame'
import { BooksPage } from './BooksPage'
import { HistoryPage } from './HistoryPage'
import { NotebookPage } from './NotebookPage'
import { ProgressPage } from './ProgressPage'
import { SettingsPage } from './SettingsPage'
import { WaitingNotice } from './WaitingNotice'
import { WorkspaceNav } from './WorkspaceNav'
import { HistoryLooks } from '../looks/HistoryLooks'

interface GrownUpAreaProps {
  copy: Copy
  language: Language
  page: GrownUpPage
  onNavigate: (page: AppPage) => void
  progress: Progress
  books: Book[]
  currentBook: Book | null
  today: string
  loadFailed: boolean
  /** Pages that could not be sent and wait on this device. */
  stuckPages: number
  onAddReadings: (readings: NewReading[]) => void
  onRefresh: () => Promise<void>
  onUnauthorized: () => void
  languagePending: boolean
  languageError: boolean
  onLanguageChange: (language: Language) => void
  hideClock: boolean
  onHideClockChange: (hide: boolean) => void
  signingOut: boolean
  logoutError: boolean
  onSignOut: () => void
}

/** History, books, numbers and settings. Behind a small button to keep the reader's view calm. */
export function GrownUpArea({
  copy,
  language,
  page,
  onNavigate,
  progress,
  books,
  currentBook,
  today,
  loadFailed,
  stuckPages,
  onAddReadings,
  onRefresh,
  onUnauthorized,
  languagePending,
  languageError,
  onLanguageChange,
  hideClock,
  onHideClockChange,
  signingOut,
  logoutError,
  onSignOut,
}: GrownUpAreaProps) {
  const [historyPage, setHistoryPage] = useState(0)
  const [chartRange, setChartRange] = useState<ChartRange>('all')
  const [chartPage, setChartPage] = useState(0)

  function changeRange(next: ChartRange) {
    setChartRange(next)
    setChartPage(0)
  }

  const look = new URLSearchParams(window.location.search).get('look')
  if (page === 'history' && (look === 'a' || look === 'b')) {
    return (
      <div className="look-frame">
        <header className="look-bar">
          <button type="button" aria-label={copy.dive.backToDive} onClick={() => onNavigate('dive')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <h1 id="workspace-history-title" tabIndex={-1}>
            {copy.workspace.navHistory}
          </h1>
          <button type="button" className="look-add" onClick={() => onNavigate('notebook')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {copy.notebook.title}
          </button>
        </header>
        <main className="look-main">
          <HistoryLooks
            look={look}
            readings={progress.readings}
            books={books}
            today={today}
            copy={copy}
            language={language}
            onRefresh={onRefresh}
          />
        </main>
        <WorkspaceNav page={page} copy={copy} onNavigate={onNavigate} />
      </div>
    )
  }

  return (
    <AppFrame copy={copy} onBack={() => onNavigate('dive')}>
      <WaitingNotice copy={copy} pages={stuckPages} onRetry={() => void onRefresh()} />
      {loadFailed && stuckPages === 0 && (
        <section className="shell-alert" role="alert">
          <p>{copy.common.loadFailed}</p>
          <button
            className="button button-secondary button-small"
            type="button"
            onClick={() => void onRefresh()}
          >
            {copy.common.retry}
          </button>
        </section>
      )}
      <div className="workspace-layout">
        <WorkspaceNav page={page} copy={copy} onNavigate={onNavigate} />
        <div className="workspace-content">
          {page === 'progress' && (
            <ProgressPage
              progress={progress}
              language={language}
              copy={copy}
              range={chartRange}
              page={chartPage}
              onRangeChange={changeRange}
              onPageChange={setChartPage}
            />
          )}

          {page === 'history' && (
            <HistoryPage
              readings={progress.readings}
              books={books}
              today={today}
              copy={copy}
              language={language}
              page={historyPage}
              onPageChange={setHistoryPage}
              onOpenNotebook={() => onNavigate('notebook')}
              onRefresh={onRefresh}
              onUnauthorized={onUnauthorized}
            />
          )}

          {page === 'notebook' && (
            <NotebookPage
              copy={copy}
              books={books}
              currentBook={currentBook}
              today={today}
              onAdd={(readings) => {
                setHistoryPage(0)
                setChartPage(0)
                onAddReadings(readings)
              }}
              onAddBook={() => onNavigate('books')}
            />
          )}

          {page === 'books' && (
            <BooksPage
              copy={copy}
              language={language}
              books={books}
              today={today}
              onRefresh={onRefresh}
              onUnauthorized={onUnauthorized}
            />
          )}

          {page === 'settings' && (
            <SettingsPage
              copy={copy}
              language={language}
              languagePending={languagePending}
              languageError={languageError}
              onLanguageChange={onLanguageChange}
              hideClock={hideClock}
              onHideClockChange={onHideClockChange}
              signingOut={signingOut}
              logoutError={logoutError}
              onSignOut={onSignOut}
              onUnauthorized={onUnauthorized}
            />
          )}
        </div>
      </div>
    </AppFrame>
  )
}
