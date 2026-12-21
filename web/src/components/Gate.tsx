import { useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import type { Copy } from '../i18n'
import { copyFor } from '../i18n'
import type { Account, Language, Role } from '../types'
import { Brand } from './Brand'
import { LanguageSwitch } from './LanguageSwitch'

type GateError =
  | 'chooseRole'
  | 'passwordRequired'
  | 'invalidPassword'
  | 'tooManyAttempts'
  | 'signInFailed'

interface GateProps {
  language: Language
  onLanguageChange: (language: Language) => void
  onAuthenticated: (account: Account) => void
  sessionExpired: boolean
}

function gateErrorCopy(copy: Copy, error: GateError): string {
  return copy.gate[error]
}

export function Gate({
  language,
  onLanguageChange,
  onAuthenticated,
  sessionExpired,
}: GateProps) {
  const copy = copyFor(language)
  const [role, setRole] = useState<Role | null>(null)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<GateError | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!role) {
      setError('chooseRole')
      return
    }
    if (!password) {
      setError('passwordRequired')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const account = await api.login(role, password)
      setPassword('')
      onAuthenticated(account)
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
    <div className="app-shell gate-page">
      <header className="topbar">
        <Brand />
        <LanguageSwitch
          language={language}
          label={copy.common.language}
          onChange={onLanguageChange}
        />
      </header>
      <main className="gate-main">
        <section className="gate-card" aria-labelledby="gate-title">
          <p className="eyebrow">{copy.gate.eyebrow}</p>
          <h1 id="gate-title">{copy.gate.title}</h1>
          <p className="lede">{copy.gate.intro}</p>

          {sessionExpired && (
            <p className="notice" role="status">
              {copy.common.sessionExpired}
            </p>
          )}

          <form className="gate-form" onSubmit={handleSubmit} noValidate>
            <fieldset className="role-choice">
              <legend>{copy.gate.roleLegend}</legend>
              <label className="role-option">
                <input
                  type="radio"
                  name="role"
                  value="adult"
                  checked={role === 'adult'}
                  onChange={() => {
                    setRole('adult')
                    setError(null)
                  }}
                />
                <span>
                  <strong>{copy.gate.adult}</strong>
                  <small>{copy.gate.adultHint}</small>
                </span>
              </label>
              <label className="role-option">
                <input
                  type="radio"
                  name="role"
                  value="child"
                  checked={role === 'child'}
                  onChange={() => {
                    setRole('child')
                    setError(null)
                  }}
                />
                <span>
                  <strong>{copy.gate.child}</strong>
                  <small>{copy.gate.childHint}</small>
                </span>
              </label>
            </fieldset>

            <div className="field">
              <label htmlFor="gate-password">{copy.gate.password}</label>
              <input
                id="gate-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value)
                  setError(null)
                }}
              />
            </div>

            {error && (
              <p className="form-error" role="alert">
                {gateErrorCopy(copy, error)}
              </p>
            )}

            <button className="button button-primary button-wide" type="submit" disabled={busy}>
              {busy ? copy.common.loading : copy.gate.signIn}
            </button>
          </form>
        </section>
      </main>
    </div>
  )
}
