import { useCallback, useEffect, useRef, useState } from 'react'

import { ApiError, api } from './api'
import { STOPWATCH_KEY, forgetStored } from './device'
import { AppFrame } from './components/AppFrame'
import { Brand } from './components/Brand'
import { Gate } from './components/Gate'
import { Workspace } from './components/Workspace'
import { copyFor } from './i18n'
import type { Book, Language, Progress, Session } from './types'
import { useOsloDate } from './useOsloDate'

export default function App() {
  const [checking, setChecking] = useState(true)
  const [bootError, setBootError] = useState(false)
  const [bootAttempt, setBootAttempt] = useState(0)
  const [session, setSession] = useState<Session | null>(null)
  const [gateLanguage, setGateLanguage] = useState<Language>('nb')
  const [sessionExpired, setSessionExpired] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [books, setBooks] = useState<Book[] | null>(null)
  const [workspaceAttempt, setWorkspaceAttempt] = useState(0)
  const [workspaceError, setWorkspaceError] = useState(false)
  const [refreshError, setRefreshError] = useState(false)
  const [languagePending, setLanguagePending] = useState(false)
  const [languageError, setLanguageError] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [logoutError, setLogoutError] = useState(false)
  const [stopwatchActive, setStopwatchActive] = useState(false)
  const hasWorkspaceData = useRef(false)
  const todayInOslo = useOsloDate()

  const signedIn = session !== null
  const uiLanguage: Language = session ? session.language : gateLanguage
  const copy = copyFor(uiLanguage)

  useEffect(() => {
    document.documentElement.lang = uiLanguage
  }, [uiLanguage])

  useEffect(() => {
    let active = true
    api
      .session()
      .then((nextSession) => {
        if (!active) return
        setSession(nextSession)
        setGateLanguage(nextSession.language)
        setBootError(false)
        setChecking(false)
      })
      .catch((error: unknown) => {
        if (!active) return
        setChecking(false)
        if (!(error instanceof ApiError && error.status === 401)) {
          setBootError(true)
        }
      })
    return () => {
      active = false
    }
  }, [bootAttempt])

  const expireSession = useCallback(() => {
    setSession(null)
    setProgress(null)
    setBooks(null)
    setStopwatchActive(false)
    setWorkspaceError(false)
    setRefreshError(false)
    setLanguageError(false)
    setLogoutError(false)
    hasWorkspaceData.current = false
    setSessionExpired(true)
    setChecking(false)
  }, [])

  useEffect(() => {
    if (!signedIn) return
    let active = true
    Promise.all([api.progress(), api.books()])
      .then(([nextProgress, nextBooks]) => {
        if (!active) return
        setProgress(nextProgress)
        setBooks(nextBooks)
        hasWorkspaceData.current = true
        setWorkspaceError(false)
        setRefreshError(false)
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ApiError && error.status === 401) {
          expireSession()
        } else if (hasWorkspaceData.current) {
          setRefreshError(true)
        } else {
          setWorkspaceError(true)
        }
      })
    return () => {
      active = false
    }
  }, [signedIn, workspaceAttempt, todayInOslo, expireSession])

  const refreshWorkspace = useCallback(async () => {
    try {
      const [nextProgress, nextBooks] = await Promise.all([api.progress(), api.books()])
      setProgress(nextProgress)
      setBooks(nextBooks)
      hasWorkspaceData.current = true
      setRefreshError(false)
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        expireSession()
      } else {
        setRefreshError(true)
      }
    }
  }, [expireSession])

  const handleAuthenticated = useCallback((nextSession: Session) => {
    setSession(nextSession)
    setGateLanguage(nextSession.language)
    hasWorkspaceData.current = false
    setChecking(false)
    setBootError(false)
    setSessionExpired(false)
    setWorkspaceError(false)
    setRefreshError(false)
    setLanguageError(false)
    setLogoutError(false)
    setStopwatchActive(false)
    setWorkspaceAttempt((attempt) => attempt + 1)
  }, [])

  const handleSignOut = useCallback(async () => {
    if (stopwatchActive && !window.confirm(copy.workspace.stopwatchSignOutConfirm)) {
      return
    }
    setSigningOut(true)
    setLogoutError(false)
    try {
      await api.logout()
    } catch (error: unknown) {
      if (!(error instanceof ApiError && error.status === 401)) {
        setLogoutError(true)
        setSigningOut(false)
        return
      }
    }
    setSigningOut(false)
    forgetStored(STOPWATCH_KEY)
    setGateLanguage(uiLanguage)
    setSession(null)
    setProgress(null)
    setBooks(null)
    hasWorkspaceData.current = false
    setWorkspaceError(false)
    setRefreshError(false)
    setLanguageError(false)
    setSessionExpired(false)
    setLogoutError(false)
    setStopwatchActive(false)
  }, [copy, stopwatchActive, uiLanguage])

  const handleStopwatchActiveChange = useCallback((active: boolean) => {
    setStopwatchActive(active)
  }, [])

  const handleLanguageChange = useCallback(
    async (language: Language) => {
      setLanguagePending(true)
      setLanguageError(false)
      try {
        const updated = await api.setLanguage(language)
        setSession(updated)
      } catch (error: unknown) {
        if (error instanceof ApiError && error.status === 401) {
          expireSession()
        } else {
          setLanguageError(true)
        }
      } finally {
        setLanguagePending(false)
      }
    },
    [expireSession],
  )

  function retryBoot() {
    setChecking(true)
    setBootError(false)
    setBootAttempt((attempt) => attempt + 1)
  }

  function retryWorkspace() {
    setWorkspaceError(false)
    setWorkspaceAttempt((attempt) => attempt + 1)
  }

  if (checking) {
    return (
      <div className="boot-screen">
        <Brand />
        <p role="status">{copy.common.loading}</p>
      </div>
    )
  }

  if (bootError) {
    return (
      <div className="boot-screen">
        <Brand />
        <p role="alert">{copy.common.loadFailed}</p>
        <button className="button button-primary" type="button" onClick={retryBoot}>
          {copy.common.retry}
        </button>
      </div>
    )
  }

  if (!session) {
    return (
      <Gate
        language={gateLanguage}
        onLanguageChange={setGateLanguage}
        onAuthenticated={handleAuthenticated}
        sessionExpired={sessionExpired}
      />
    )
  }

  return (
    <AppFrame
      copy={copy}
      language={uiLanguage}
      languagePending={languagePending}
      onLanguageChange={handleLanguageChange}
      onSignOut={handleSignOut}
      signingOut={signingOut}
      logoutError={logoutError}
    >
      {languageError && (
        <p className="shell-alert" role="alert">
          {copy.common.languageFailed}
        </p>
      )}

      {workspaceError ? (
        <section className="state-card" role="alert">
          <p>{copy.common.loadFailed}</p>
          <button className="button button-primary" type="button" onClick={retryWorkspace}>
            {copy.common.retry}
          </button>
        </section>
      ) : !progress || !books ? (
        <p className="loading-state" role="status">
          {copy.common.loading}
        </p>
      ) : (
        <>
          {refreshError && (
            <section className="shell-alert" role="alert">
              <p>{copy.common.loadFailed}</p>
              <button
                className="button button-secondary button-small"
                type="button"
                onClick={() => void refreshWorkspace()}
              >
                {copy.common.retry}
              </button>
            </section>
          )}
          <Workspace
            copy={copy}
            language={uiLanguage}
            progress={progress}
            books={books}
            today={todayInOslo}
            onRefresh={refreshWorkspace}
            onUnauthorized={expireSession}
            onStopwatchActiveChange={handleStopwatchActiveChange}
          />
        </>
      )}
    </AppFrame>
  )
}
