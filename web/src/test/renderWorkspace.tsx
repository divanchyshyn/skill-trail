import { render } from '@testing-library/react'
import { vi } from 'vitest'

import { Workspace } from '../components/Workspace'
import { newBook } from '../demo/fakeServer'
import { copyFor } from '../i18n'
import { NO_SESSION } from '../readingSession'
import type { Book, Language, Progress } from '../types'

export const noProgress: Progress = {
  today: '2026-12-21',
  summary: {
    totalSeconds: 0,
    totalPages: 0,
    secondsPerPage: null,
    currentStreakDays: 0,
    finishedBooks: 0,
  },
  readings: [],
  submarine: { name: null, parts: [], waiting: 0, offer: [] },
}

/** Opens the grown-up area with these records. Pages that render this mock './dive'. */
export function renderGrownUps({
  progress = noProgress,
  books = [newBook(1, 'Månebok')],
  language = 'en',
  address = '#/history',
}: { progress?: Progress; books?: Book[]; language?: Language; address?: string } = {}) {
  window.history.replaceState(null, '', address)
  const onRefresh = vi.fn(async () => undefined)
  const workspace = (shown: Language) => (
    <Workspace
      copy={copyFor(shown)}
      language={shown}
      today="2026-12-21"
      records={{
        progress,
        books,
        loadFailed: false,
        sendFailed: false,
        session: NO_SESSION,
        change: vi.fn(),
        sync: onRefresh,
        changeSubmarine: vi.fn(async () => undefined),
        changeBook: vi.fn(async () => undefined),
      }}
      languagePending={false}
      languageError={false}
      onLanguageChange={vi.fn()}
      onSignOut={vi.fn(async () => undefined)}
      logoutError={false}
      account={{ accountId: 1, email: 'reader@example.test', admin: false, language: shown }}
      onSession={vi.fn()}
      onAccountDeleted={vi.fn()}
    />
  )
  const view = render(workspace(language))
  return {
    onRefresh,
    changeLanguage: (next: Language) => view.rerender(workspace(next)),
  }
}
