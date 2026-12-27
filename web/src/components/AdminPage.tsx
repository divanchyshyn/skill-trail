import { useCallback, useEffect, useRef, useState } from 'react'

import { api } from '../api'
import type { Copy } from '../i18n'
import type { AdminDoor, Language } from '../types'
import { AdminLock } from './AdminLock'
import { AdminOverviewPage } from './AdminOverviewPage'
import { AuthenticatorSetup } from './AuthenticatorSetup'

interface AdminPageProps {
  copy: Copy
  language: Language
  email: string
}

/** The accounts of others, behind a door that closes by itself. */
export function AdminPage({ copy, language, email }: AdminPageProps) {
  const [door, setDoor] = useState<AdminDoor | null>(null)
  const [failed, setFailed] = useState(false)
  /** By the clock of this device. */
  const closesAt = useRef(0)

  const arrive = useCallback((next: AdminDoor) => {
    closesAt.current = Date.now() + (next.secondsLeft ?? 0) * 1000
    setDoor(next)
  }, [])
  const look = useCallback(() => {
    api.adminDoor().then(
      (next) => {
        arrive(next)
        setFailed(false)
      },
      () => setFailed(true),
    )
  }, [arrive])
  const shut = useCallback(() => setDoor((now) => now && { ...now, secondsLeft: null }), [])

  // A phone stops its timers while the screen is dark, and may wake up without a connection.
  useEffect(() => {
    look()
    const wake = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() >= closesAt.current) shut()
      look()
    }
    document.addEventListener('visibilitychange', wake)
    return () => document.removeEventListener('visibilitychange', wake)
  }, [look, shut])

  // The server lets nobody in after that time. This takes away what is still on the screen.
  useEffect(() => {
    if (!door?.secondsLeft) return
    const timer = window.setTimeout(shut, door.secondsLeft * 1000)
    return () => window.clearTimeout(timer)
  }, [door, shut])

  if (door === null) {
    return (
      <div className="area-page">
        {failed ? (
          <div className="settings-group">
            <p className="form-error" role="alert">
              {copy.common.loadFailed}
            </p>
            <button className="button button-secondary" type="button" onClick={look}>
              {copy.common.retry}
            </button>
          </div>
        ) : (
          <p role="status">{copy.common.loading}</p>
        )}
      </div>
    )
  }
  if (!door.hasAuthenticator) {
    return <AuthenticatorSetup copy={copy} email={email} onOpen={arrive} />
  }
  if (door.secondsLeft === null) return <AdminLock copy={copy} email={email} onOpen={arrive} />
  return <AdminOverviewPage copy={copy} language={language} onShut={shut} />
}
