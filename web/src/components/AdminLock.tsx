import { useState, type FormEvent } from 'react'

import { api } from '../api'
import type { Copy } from '../i18n'
import type { AdminDoor } from '../types'
import { CodeField } from './CodeField'
import { PasswordField } from './PasswordField'
import { useRequest } from './useRequest'

interface AdminLockProps {
  copy: Copy
  email: string
  onOpen: (door: AdminDoor) => void
}

/** Asks for the password and a code from the authenticator app. */
export function AdminLock({ copy, email, onOpen }: AdminLockProps) {
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const { busy, run, message } = useRequest(copy)

  function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(async () => onOpen(await api.openAdmin(password, code)))
  }

  return (
    <div className="area-page">
      <form className="account-form field" onSubmit={open} noValidate>
        <p className="form-note">{copy.admin.doorNote}</p>
        {/* Only for a password manager, so that it knows whose password this is. */}
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <PasswordField
          copy={copy}
          id="admin-password"
          label={copy.account.yourPassword}
          value={password}
          onChange={setPassword}
        />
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
