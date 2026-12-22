import { useCallback, useEffect, useRef, useState } from 'react'

import { ApiError, api } from './api'
import { AdultWorkspace } from './components/AdultWorkspace'
import { AppFrame } from './components/AppFrame'
import { Brand } from './components/Brand'
import { ChildWorkspace } from './components/ChildWorkspace'
import { Gate } from './components/Gate'
import { copyFor } from './i18n'
import type { Account, Book, Language, Progress } from './types'
import { useOsloDate } from './useOsloDate'

export default function App() {
  const [checking, setChecking] = useState(true)
  const [bootError, setBootError] = useState(false)
  const [bootAttempt, setBootAttempt] = useState(0)
  const [account, setAccount] = useState<Account | null>(null)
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

  const role = account?.role
  const uiLanguage: Language = account
    ? (account.language ?? (account.role === 'child' ? 'nb' : 'en'))
    : gateLanguage
  const copy = copyFor(uiLanguage)

  useEffect(() => {
    document.documentElement.lang = uiLanguage
  }, [uiLanguage])

  useEffect(() => {
    const adult = account?.role === 'adult'
    document.body.classList.toggle('adult-theme', adult)
    document.documentElement.classList.toggle('adult-theme', adult)
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    const previousThemeColor = themeColor?.getAttribute('content') ?? null
    if (adult && themeColor) themeColor.setAttribute('content', '#f3f7fc')
    return () => {
      document.body.classList.remove('adult-theme')
      document.documentElement.classList.remove('adult-theme')
      if (themeColor && previousThemeColor !== null) {
        themeColor.setAttribute('content', previousThemeColor)
      }
    }
  }, [account?.role])

  useEffect(() => {
    let active = true
    api
      .me()
      .then((nextAccount) => {
        if (!active) return
        setAccount(nextAccount)
        if (nextAccount.role === 'child' && nextAccount.language) {
          setGateLanguage(nextAccount.language)
        }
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
    setAccount(null)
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
    if (!role) return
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
  }, [role, workspaceAttempt, todayInOslo, expireSession])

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

  const handleAuthenticated = useCallback((nextAccount: Account) => {
    setAccount(nextAccount)
    hasWorkspaceData.current = false
    setChecking(false)
    setBootError(false)
    setSessionExpired(false)
    setWorkspaceError(false)
    setRefreshError(false)
    setLanguageError(false)
    setLogoutError(false)
    setStopwatchActive(false)
    if (nextAccount.role === 'child' && nextAccount.language) {
      setGateLanguage(nextAccount.language)
    }
    setWorkspaceAttempt((attempt) => attempt + 1)
  }, [])

  const handleSignOut = useCallback(async () => {
    if (stopwatchActive && !window.confirm(copy.adult.stopwatchSignOutConfirm)) {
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
    if (account?.role === 'child' && account.language) {
      setGateLanguage(account.language)
    }
    setAccount(null)
    setProgress(null)
    setBooks(null)
    hasWorkspaceData.current = false
    setWorkspaceError(false)
    setRefreshError(false)
    setLanguageError(false)
    setSessionExpired(false)
    setLogoutError(false)
    setStopwatchActive(false)
  }, [account, copy, stopwatchActive])

  const handleStopwatchActiveChange = useCallback((active: boolean) => {
    setStopwatchActive(active)
  }, [])

  const handleLanguageChange = useCallback(
    async (language: Language) => {
      setLanguagePending(true)
      setLanguageError(false)
      try {
        const updated = await api.setLanguage(language)
        setAccount(updated)
        if (updated.role === 'child') {
          setGateLanguage(updated.language ?? language)
        }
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

  if (!account) {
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
      canSwitchLanguage
      languagePending={languagePending}
      onLanguageChange={handleLanguageChange}
      onSignOut={handleSignOut}
      signingOut={signingOut}
      logoutError={logoutError}
      variant={account.role === 'adult' ? 'adult' : 'child'}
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
          {account.role === 'adult' ? (
            <AdultWorkspace
              copy={copy}
              language={uiLanguage}
              progress={progress}
              books={books}
              today={todayInOslo}
              onRefresh={refreshWorkspace}
              onUnauthorized={expireSession}
              onStopwatchActiveChange={handleStopwatchActiveChange}
            />
          ) : (
            <ChildWorkspace
              account={account}
              language={uiLanguage}
              progress={progress}
              copy={copy}
            />
          )}
        </>
      )}
    </AppFrame>
  )
}
