import { useState } from 'react'

import type { Copy } from '../i18n'
import type { ChartRange } from '../readingHistory'
import type { Book, Language, NewReading, Progress } from '../types'
import { menuLabel, type AppPage, type GrownUpPage } from '../workspacePages'
import { AppFrame } from './AppFrame'
import { BooksPage } from './BooksPage'
import { HistoryPage } from './HistoryPage'
import { NotebookPage } from './NotebookPage'
import { ProgressPage } from './ProgressPage'
import { SettingsPage } from './SettingsPage'
import { WaitingNotice } from './WaitingNotice'
import { WorkspaceNav } from './WorkspaceNav'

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
  const [chartRange, setChartRange] = useState<ChartRange>('all')
  const [chartPage, setChartPage] = useState(0)

  function changeRange(next: ChartRange) {
    setChartRange(next)
    setChartPage(0)
  }

  const inNotebook = page === 'notebook'

  return (
    <AppFrame
      copy={copy}
      title={inNotebook ? copy.notebook.title : menuLabel(page, copy)}
      titleId={`workspace-${page}-title`}
      backLabel={inNotebook ? menuLabel('history', copy) : copy.dive.backToDive}
      onBack={() => onNavigate(inNotebook ? 'history' : 'dive')}
      action={
        page === 'history' && (
          <button type="button" className="bar-button" onClick={() => onNavigate('notebook')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {copy.notebook.title}
          </button>
        )
      }
      notices={
        <>
          <WaitingNotice copy={copy} pages={stuckPages} onRetry={() => void onRefresh()} />
          {loadFailed && stuckPages === 0 && (
            <p className="waiting-notice" role="alert">
              <span>{copy.common.loadFailed}</span>
              <button type="button" className="quiet-button" onClick={() => void onRefresh()}>
                {copy.common.retry}
              </button>
            </p>
          )}
        </>
      }
      menu={<WorkspaceNav page={page} copy={copy} onNavigate={onNavigate} />}
    >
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
          onRefresh={onRefresh}
          onUnauthorized={onUnauthorized}
        />
      )}

      {inNotebook && (
        <NotebookPage
          copy={copy}
          books={books}
          currentBook={currentBook}
          today={today}
          onAdd={(readings) => {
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
    </AppFrame>
  )
}
