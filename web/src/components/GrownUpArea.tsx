import type { Copy } from '../i18n'
import type { Book, Language, NewReading, Progress, Session } from '../types'
import { menuLabel, menuPageOf, type AppPage, type GrownUpPage } from '../workspacePages'
import { AccountPage } from './AccountPage'
import { AdminPage } from './AdminPage'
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
  languagePending: boolean
  languageError: boolean
  onLanguageChange: (language: Language) => void
  hideClock: boolean
  onHideClockChange: (hide: boolean) => void
  signingOut: boolean
  logoutError: boolean
  onSignOut: () => void
  account: Session
  onSession: (session: Session) => void
  onAccountDeleted: () => void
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
  languagePending,
  languageError,
  onLanguageChange,
  hideClock,
  onHideClockChange,
  signingOut,
  logoutError,
  onSignOut,
  account,
  onSession,
  onAccountDeleted,
}: GrownUpAreaProps) {
  const menuPage = menuPageOf(page)
  const isInner = page !== menuPage
  const title =
    page === 'notebook' || page === 'account' || page === 'admin'
      ? copy[page].title
      : menuLabel(menuPage, copy)

  return (
    <AppFrame
      copy={copy}
      title={title}
      titleId={`workspace-${page}-title`}
      backLabel={isInner ? menuLabel(menuPage, copy) : copy.dive.backToDive}
      onBack={() => onNavigate(isInner ? menuPage : 'dive')}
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
        <ProgressPage progress={progress} books={books} language={language} copy={copy} />
      )}

      {page === 'history' && (
        <HistoryPage
          readings={progress.readings}
          books={books}
          today={today}
          copy={copy}
          language={language}
          onRefresh={onRefresh}
        />
      )}

      {page === 'notebook' && (
        <NotebookPage
          copy={copy}
          books={books}
          currentBook={currentBook}
          today={today}
          onAdd={onAddReadings}
          onAddBook={() => onNavigate('books')}
        />
      )}

      {page === 'books' && (
        <BooksPage
          copy={copy}
          language={language}
          books={books}
          readings={progress.readings}
          today={today}
          onRefresh={onRefresh}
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
          onWorkshop={() => onNavigate('workshop')}
          email={account.email}
          onAccount={() => onNavigate('account')}
          onAdmin={account.admin ? () => onNavigate('admin') : undefined}
        />
      )}

      {page === 'account' && (
        <AccountPage
          copy={copy}
          account={account}
          onSession={onSession}
          onDeleted={onAccountDeleted}
        />
      )}

      {page === 'admin' && account.admin && (
        <AdminPage copy={copy} language={language} email={account.email} />
      )}
    </AppFrame>
  )
}
