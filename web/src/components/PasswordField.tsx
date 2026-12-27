import { useState } from 'react'

import type { Copy } from '../i18n'

interface PasswordFieldProps {
  copy: Copy
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  /** Tells a password manager whether to fill in a password or to suggest one. */
  isNew?: boolean
  /** The id of the message about what is wrong with it. */
  problemId?: string
}

/** A long password is easy to get wrong unseen, so it can be shown. */
export function PasswordField({
  copy,
  id,
  label,
  value,
  onChange,
  isNew = false,
  problemId,
}: PasswordFieldProps) {
  const [shown, setShown] = useState(false)
  const hintId = isNew ? `${id}-hint` : undefined
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div className="password-field">
        <input
          id={id}
          className="large-field"
          type={shown ? 'text' : 'password'}
          autoComplete={isNew ? 'new-password' : 'current-password'}
          autoCapitalize="none"
          spellCheck={false}
          value={value}
          aria-invalid={problemId !== undefined}
          aria-describedby={[problemId, hintId].filter(Boolean).join(' ') || undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          aria-label={shown ? copy.account.hidePassword : copy.account.showPassword}
          onClick={() => setShown(!shown)}
        >
          {shown ? copy.account.hide : copy.account.show}
        </button>
      </div>
      {isNew && (
        <p id={hintId} className="form-note">
          {copy.account.passwordHint}
        </p>
      )}
    </>
  )
}
