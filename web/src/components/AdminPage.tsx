import { useCallback, useEffect, useState } from 'react'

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

  const look = useCallback(() => {
    api.adminDoor().then(
      (next) => {
        setDoor(next)
        setFailed(false)
      },
      () => setFailed(true),
    )
  }, [])
  const shut = useCallback(() => setDoor({ hasAuthenticator: true, secondsLeft: null }), [])

  // A phone stops its clocks while the screen is dark, so ask again after that.
  useEffect(() => {
    look()
    const wake = () => {
      if (document.visibilityState === 'visible') look()
    }
    document.addEventListener('visibilitychange', wake)
    return () => document.removeEventListener('visibilitychange', wake)
  }, [look])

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
    return <AuthenticatorSetup copy={copy} email={email} onOpen={setDoor} />
  }
  if (door.secondsLeft === null) return <AdminLock copy={copy} email={email} onOpen={setDoor} />
  return <AdminOverviewPage copy={copy} language={language} onShut={shut} />
}
