import { useCallback, useEffect, useState } from 'react'

import { ApiError, api, onSessionEnded } from './api'
import { Gate } from './components/Gate'
import { PICTURE_KEY, SEEN_DEPTH_KEY } from './components/DiveScene'
import { Workspace } from './components/Workspace'
import { BOOK_CHOICE_KEY } from './currentBook'
import { forgetStored, onStoredChange, readStored, writeStored } from './device'
import { SHOWN_FINDS_KEY } from './discoveries/logic'
import { copyFor, type Copy } from './i18n'
import { NOTEBOOK_KEY } from './notebook'
import { SESSION_KEY } from './readingSession'
import type { Language, Session } from './types'
import { useOsloDate } from './useOsloDate'
import { useRecords } from './useRecords'

/** Whose reading this device remembers. */
const ACCOUNT_KEY = 'account'
/** Before there were accounts, everybody had the records that now belong to this one. */
const FIRST_ACCOUNT = 1
/** After signing out. What another window still writes then belongs to nobody. */
const NOBODY = 0

/** What this device remembers about the reader. It goes when somebody signs out. */
const READER_KEYS = [
  SESSION_KEY,
  BOOK_CHOICE_KEY,
  NOTEBOOK_KEY,
  SEEN_DEPTH_KEY,
  PICTURE_KEY,
  SHOWN_FINDS_KEY,
]

/** Pages that wait on this device must never be sent to somebody else's account. */
function rememberAccount(accountId: number) {
  if ((readStored(ACCOUNT_KEY) ?? FIRST_ACCOUNT) !== accountId) READER_KEYS.forEach(forgetStored)
  writeStored(ACCOUNT_KEY, accountId)
}

function StartScreen({ copy, onRetry }: { copy: Copy; onRetry?: () => void }) {
  return (
    <div className="start-screen">
      {onRetry ? (
        <>
          <p role="alert">{copy.common.loadFailed}</p>
          <button className="second-button" type="button" onClick={onRetry}>
            {copy.common.retry}
          </button>
        </>
      ) : (
        <p role="status">{copy.common.loading}</p>
      )}
    </div>
  )
}

interface SignedInProps {
  session: Session
  onSession: (session: Session) => void
  onExpired: () => void
  onSignedOut: () => void
}

function SignedIn({ session, onSession, onExpired, onSignedOut }: SignedInProps) {
  const copy = copyFor(session.language)
  const today = useOsloDate()
  const records = useRecords(today)
  const [languagePending, setLanguagePending] = useState(false)
  const [languageError, setLanguageError] = useState(false)
  const [logoutError, setLogoutError] = useState(false)

  useEffect(() => onSessionEnded(onExpired), [onExpired])

  async function changeLanguage(language: Language) {
    setLanguagePending(true)
    setLanguageError(false)
    try {
      onSession(await api.setLanguage(language))
    } catch {
      setLanguageError(true)
    } finally {
      setLanguagePending(false)
    }
  }

  async function signOut() {
    setLogoutError(false)
    try {
      await api.logout()
    } catch {
      setLogoutError(true)
      return
    }
    READER_KEYS.forEach(forgetStored)
    writeStored(ACCOUNT_KEY, NOBODY)
    onSignedOut()
  }

  const { progress, books } = records
  if (!progress || !books) {
    return (
      <StartScreen copy={copy} onRetry={records.loadFailed ? () => void records.sync() : undefined} />
    )
  }
  return (
    <Workspace
      copy={copy}
      language={session.language}
      today={today}
      records={{ ...records, progress, books }}
      languagePending={languagePending}
      languageError={languageError}
      onLanguageChange={(language) => void changeLanguage(language)}
      onSignOut={signOut}
      logoutError={logoutError}
    />
  )
}

export default function App() {
  const [checking, setChecking] = useState(true)
  const [bootError, setBootError] = useState(false)
  const [bootAttempt, setBootAttempt] = useState(0)
  const [session, setSession] = useState<Session | null>(null)
  const [gateLanguage, setGateLanguage] = useState<Language>('nb')
  const [sessionExpired, setSessionExpired] = useState(false)

  const language = session?.language ?? gateLanguage

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const enter = useCallback((next: Session) => {
    rememberAccount(next.accountId)
    setSession(next)
    setGateLanguage(next.language)
    setSessionExpired(false)
  }, [])

  useEffect(() => {
    let active = true
    api
      .session()
      .then(
        (next) => {
          if (active) enter(next)
        },
        (error: unknown) => {
          if (active && !(error instanceof ApiError && error.status === 401)) setBootError(true)
        },
      )
      .finally(() => {
        if (active) setChecking(false)
      })
    return () => {
      active = false
    }
  }, [bootAttempt, enter])

  const startOver = useCallback(() => {
    setSession(null)
    setChecking(true)
    setBootError(false)
    setBootAttempt((attempt) => attempt + 1)
  }, [])

  // Another window signed out or signed in as somebody else. That counts for this one too.
  const accountId = session?.accountId
  useEffect(() => {
    if (accountId === undefined) return
    return onStoredChange(ACCOUNT_KEY, (stored) => {
      if (stored !== accountId) startOver()
    })
  }, [accountId, startOver])

  const expire = useCallback(() => {
    setSession(null)
    setSessionExpired(true)
  }, [])

  if (checking) return <StartScreen copy={copyFor(language)} />

  if (bootError) {
    return <StartScreen copy={copyFor(language)} onRetry={startOver} />
  }

  if (!session) {
    return (
      <Gate
        language={gateLanguage}
        onLanguageChange={setGateLanguage}
        onAuthenticated={enter}
        sessionExpired={sessionExpired}
      />
    )
  }

  return (
    <SignedIn
      session={session}
      onSession={enter}
      onExpired={expire}
      onSignedOut={() => setSession(null)}
    />
  )
}
