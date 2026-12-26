import { useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import { copyFor } from '../i18n'
import type { Language, Session } from '../types'
import { LanguageSwitch } from './LanguageSwitch'

type GateError =
  | 'passwordRequired'
  | 'invalidPassword'
  | 'tooManyAttempts'
  | 'signInFailed'

interface GateProps {
  language: Language
  onLanguageChange: (language: Language) => void
  onAuthenticated: (session: Session) => void
  sessionExpired: boolean
}

export function Gate({
  language,
  onLanguageChange,
  onAuthenticated,
  sessionExpired,
}: GateProps) {
  const copy = copyFor(language)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<GateError | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!password) {
      setError('passwordRequired')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const session = await api.login(password)
      setPassword('')
      onAuthenticated(session)
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.code === 'invalid_credentials') {
        setError('invalidPassword')
      } else if (requestError instanceof ApiError && requestError.code === 'too_many_attempts') {
        setError('tooManyAttempts')
      } else {
        setError('signInFailed')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="gate">
      <LanguageSwitch
        language={language}
        label={copy.common.language}
        onChange={onLanguageChange}
      />
      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <img src="/icon-192.png" alt="" width="96" height="96" />
        <h1>{copy.gate.title}</h1>

        {sessionExpired && (
          <p className="reader-problem" role="status">
            {copy.common.sessionExpired}
          </p>
        )}

        <label htmlFor="gate-password">{copy.gate.password}</label>
        <input
          id="gate-password"
          className="large-field"
          type="password"
          autoComplete="current-password"
          value={password}
          aria-invalid={error !== null}
          aria-describedby={error ? 'gate-problem' : undefined}
          onChange={(event) => {
            setPassword(event.target.value)
            setError(null)
          }}
        />
        {error && (
          <p id="gate-problem" className="reader-problem" role="alert">
            {copy.gate[error]}
          </p>
        )}
        <button className="main-button" type="submit" disabled={busy}>
          {busy ? copy.common.loading : copy.gate.signIn}
        </button>
      </form>
    </main>
  )
}
