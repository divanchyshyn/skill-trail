import { useState, type FormEvent } from 'react'

import { api } from '../api'
import type { Copy } from '../i18n'
import type { AdminDoor } from '../types'
import { CodeField } from './CodeField'
import { PasswordField } from './PasswordField'
import { useRequest } from './useRequest'

interface AuthenticatorSetupProps {
  copy: Copy
  email: string
  onOpen: (door: AdminDoor) => void
}

/** The first time: puts the key into the authenticator app, and tries a code from it. */
export function AuthenticatorSetup({ copy, email, onOpen }: AuthenticatorSetupProps) {
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [key, setKey] = useState<{ secret: string; link: string } | null>(null)
  const start = useRequest(copy)
  const copying = useRequest(copy)
  const { busy, run, message } = start

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => {
      if (key) onOpen(await api.openAdmin(password, code))
      else setKey(await api.setUpAuthenticator(password))
    })
  }

  if (!key) {
    return (
      <div className="area-page">
        <form className="account-form field" onSubmit={submit} noValidate>
          <p className="form-note">{copy.admin.setUpNote}</p>
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <PasswordField
            copy={copy}
            id="admin-password"
            label={copy.account.yourPassword}
            value={password}
            onChange={setPassword}
          />
          {message}
          <div className="form-actions">
            <button className="button button-primary" type="submit" disabled={busy}>
              {busy ? copy.common.loading : copy.admin.setUpStart}
            </button>
          </div>
        </form>
      </div>
    )
  }

  const copyKey = () =>
    copying.run(async () => {
      await navigator.clipboard.writeText(key.secret)
      return copy.admin.keyCopied
    })

  return (
    <div className="area-page">
      <div className="settings-group">
        <a className="button button-primary" href={key.link}>
          {copy.admin.setUpLink}
        </a>
        <p className="form-note">{copy.admin.setUpByHand}</p>
        <p className="setup-key">{key.secret.match(/.{1,4}/g)?.join(' ')}</p>
        <button
          className="button button-secondary button-small"
          type="button"
          onClick={() => void copyKey()}
        >
          {copy.admin.copyKey}
        </button>
        {copying.message}
      </div>
      <form className="account-form field" onSubmit={submit} noValidate>
        <p className="form-note">{copy.admin.setUpCode}</p>
        <CodeField copy={copy} value={code} onChange={setCode} />
        {message}
        <div className="form-actions">
          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? copy.common.loading : copy.admin.enter}
          </button>
        </div>
      </form>
    </div>
  )
}
