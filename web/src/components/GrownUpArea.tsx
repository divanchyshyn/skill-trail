import { useState } from 'react'

import { api } from '../api'
import type { Copy } from '../i18n'
import type { ChartRange } from '../readingHistory'
import { newRequestId } from '../readingSession'
import type { Book, Language, NewReading, Progress } from '../types'
import type { AppPage, GrownUpPage } from '../workspacePages'
import { AppFrame } from './AppFrame'
import { BooksPage } from './BooksPage'
import { HistoryPage } from './HistoryPage'
import { ProgressPage } from './ProgressPage'
import { SettingsPage } from './SettingsPage'
import { WorkspaceNav } from './WorkspaceNav'

interface GrownUpAreaProps {
  copy: Copy
  language: Language
  page: GrownUpPage
  onNavigate: (page: AppPage) => void
  progress: Progress
  books: Book[]
  today: string
  loadFailed: boolean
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
  today,
  loadFailed,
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
  const [historyAddOpen, setHistoryAddOpen] = useState(false)

  async function saveReading(reading: NewReading) {
    await api.addReading({ ...reading, requestId: newRequestId() })
    setHistoryPage(0)
    setChartPage(0)
    await onRefresh()
  }

  function changeRange(next: ChartRange) {
    setChartRange(next)
    setChartPage(0)
  }

  return (
    <AppFrame
      copy={copy}
      language={language}
      languagePending={languagePending}
      onLanguageChange={onLanguageChange}
      onBack={() => onNavigate('dive')}
      onSignOut={onSignOut}
      signingOut={signingOut}
      logoutError={logoutError}
    >
      {languageError && (
        <p className="shell-alert" role="alert">
          {copy.common.languageFailed}
        </p>
      )}
      {loadFailed && (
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
              addOpen={historyAddOpen}
              onAddOpenChange={setHistoryAddOpen}
              onAddReading={saveReading}
              onRefresh={onRefresh}
              onUnauthorized={onUnauthorized}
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
              hideClock={hideClock}
              onHideClockChange={onHideClockChange}
              onUnauthorized={onUnauthorized}
            />
          )}
        </div>
      </div>
    </AppFrame>
  )
}
