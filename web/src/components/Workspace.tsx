import { useEffect, useRef, useState } from 'react'

import { workspacePageFromHash, workspacePageHash, type WorkspacePage } from '../workspacePages'
import { api } from '../api'
import type { Copy } from '../i18n'
import type { ChartRange } from '../readingHistory'
import type { Book, Language, NewReading, Progress } from '../types'
import { WorkspaceNav } from './WorkspaceNav'
import { BooksPage } from './BooksPage'
import { HistoryPage } from './HistoryPage'
import { ProgressPage } from './ProgressPage'
import { SettingsPage } from './SettingsPage'
import { StopwatchPanel } from './StopwatchPanel'

interface WorkspaceProps {
  copy: Copy
  language: Language
  progress: Progress
  books: Book[]
  today: string
  onRefresh: () => Promise<void>
  onUnauthorized: () => void
  onStopwatchActiveChange: (active: boolean) => void
}

export function Workspace({
  copy,
  language,
  progress,
  books,
  today,
  onRefresh,
  onUnauthorized,
  onStopwatchActiveChange,
}: WorkspaceProps) {
  const [page, setPage] = useState<WorkspacePage>(() =>
    workspacePageFromHash(window.location.hash) ?? 'record',
  )
  const [historyPage, setHistoryPage] = useState(0)
  const [chartRange, setChartRange] = useState<ChartRange>('all')
  const [chartPage, setChartPage] = useState(0)
  const [historyAddOpen, setHistoryAddOpen] = useState(false)
  const firstPage = useRef(true)

  useEffect(() => {
    const syncFromLocation = () => {
      const next = workspacePageFromHash(window.location.hash)
      if (next) setPage(next)
    }
    window.addEventListener('hashchange', syncFromLocation)
    window.addEventListener('popstate', syncFromLocation)
    return () => {
      window.removeEventListener('hashchange', syncFromLocation)
      window.removeEventListener('popstate', syncFromLocation)
    }
  }, [])

  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false
      return
    }
    document.getElementById(`workspace-${page}-title`)?.focus()
    window.scrollTo(0, 0)
  }, [page])

  function navigate(next: WorkspacePage) {
    if (next === page) return
    const hash = workspacePageHash(next)
    if (window.location.hash !== hash) {
      window.history.pushState(null, '', hash)
    }
    setPage(next)
  }

  async function saveReading(reading: NewReading) {
    await api.addReading(reading)
    setHistoryPage(0)
    setChartPage(0)
    await onRefresh()
  }

  function changeRange(next: ChartRange) {
    setChartRange(next)
    setChartPage(0)
  }

  return (
    <div className="workspace-layout">
      <WorkspaceNav page={page} copy={copy} onNavigate={navigate} />
      <div className="workspace-content">
        <div hidden={page !== 'record'}>
          <header className="page-heading workspace-page-heading">
            <h1 id="workspace-record-title" tabIndex={-1}>
              {copy.workspace.readingTitle}
            </h1>
            <p className="lede">{copy.workspace.recordIntro}</p>
          </header>
        </div>

        <StopwatchPanel
          compact={page !== 'record'}
          copy={copy}
          books={books}
          today={today}
          onOpen={() => navigate('record')}
          onSubmit={saveReading}
          onUnauthorized={onUnauthorized}
          onActiveChange={onStopwatchActiveChange}
        />

        <div className="record-secondary" hidden={page !== 'record'}>
          <button
            className="text-button"
            type="button"
            onClick={() => {
              setHistoryAddOpen(true)
              navigate('history')
            }}
          >
            {copy.workspace.pastReadingLink}
          </button>
        </div>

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
          <SettingsPage copy={copy} onUnauthorized={onUnauthorized} />
        )}
      </div>
    </div>
  )
}
