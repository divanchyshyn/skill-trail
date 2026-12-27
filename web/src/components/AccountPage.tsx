import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'

import { api } from '../api'
import type { Copy } from '../i18n'
import { problemText } from '../problem'
import type { Session } from '../types'
import { PasswordField } from './PasswordField'

interface AccountPageProps {
  copy: Copy
  account: Session
  onSession: (session: Session) => void
  onDeleted: () => void
}

/** Runs one request at a time and keeps what came of it. */
function useRequest(copy: Copy) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [notice, setNotice] = useState('')

  async function run(work: () => Promise<string | void>) {
    setBusy(true)
    setProblem('')
    setNotice('')
    try {
      setNotice((await work()) ?? '')
    } catch (error) {
      setProblem(problemText(error, copy))
    } finally {
      setBusy(false)
    }
  }

  const message = (
    <>
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
      {notice && (
        <p className="form-success" role="status">
          {notice}
        </p>
      )}
    </>
  )
  const clear = () => {
    setProblem('')
    setNotice('')
  }
  return { busy, run, message, setProblem, clear }
}

export function AccountPage({ copy, account, onSession, onDeleted }: AccountPageProps) {
  // The address may have been confirmed on another device.
  useEffect(() => {
    let active = true
    api.session().then(
      (session) => {
        if (active) onSession(session)
      },
      () => undefined,
    )
    return () => {
      active = false
    }
  }, [onSession])

  return (
    <div className="area-page">
      <Group title={copy.account.emailTitle}>
        <p className="account-address">{account.email}</p>
        <NewEmail copy={copy} email={account.email ?? ''} />
      </Group>
      <Group title={copy.gate.password}>
        <NewPassword copy={copy} email={account.email ?? ''} />
      </Group>
      <Group title={copy.account.devicesTitle}>
        <OtherDevices copy={copy} />
      </Group>
      <Group title={copy.account.deleteTitle}>
        {account.admin ? (
          <p className="form-note">{copy.account.adminStays}</p>
        ) : (
          <DeleteAccount copy={copy} email={account.email ?? ''} onDeleted={onDeleted} />
        )}
      </Group>
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-group">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

interface OpenButtonProps {
  label: string
  /** The form has just closed, so the focus comes back here. */
  wasOpen: boolean
  onOpen: () => void
}

/** A button that opens a form. What came of the form stays when it has closed again. */
function OpenButton({ label, wasOpen, onOpen }: OpenButtonProps) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (wasOpen) button.current?.focus()
  }, [wasOpen])
  return (
    <button className="button button-secondary" type="button" ref={button} onClick={onOpen}>
      {label}
    </button>
  )
}

interface AccountFormProps {
  copy: Copy
  /** Tells a password manager whose password is asked for. */
  email: string
  submitLabel: string
  busy: boolean
  message: ReactNode
  onSubmit: () => void
  onCancel: () => void
  children: ReactNode
}

function AccountForm({
  copy,
  email,
  submitLabel,
  busy,
  message,
  onSubmit,
  onCancel,
  children,
}: AccountFormProps) {
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    form.current?.querySelector<HTMLInputElement>('input:not([hidden])')?.focus()
  }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }
  return (
    <form className="account-form field" ref={form} onSubmit={submit} noValidate>
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      {children}
      {message}
      <div className="form-actions">
        <button className="button button-primary" type="submit" disabled={busy}>
          {busy ? copy.common.loading : submitLabel}
        </button>
        <button
          className="button button-secondary"
          type="button"
          onClick={onCancel}
          disabled={busy}
        >
          {copy.workspace.cancel}
        </button>
      </div>
    </form>
  )
}

function NewEmail({ copy, email }: { copy: Copy; email: string }) {
  const [open, setOpen] = useState(false)
  const [wasOpen, setWasOpen] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [password, setPassword] = useState('')
  const { busy, run, message, setProblem, clear } = useRequest(copy)

  function show() {
    clear()
    setOpen(true)
    setWasOpen(true)
  }

  function close() {
    setOpen(false)
    setPassword('')
    clear()
  }

  function send() {
    const wanted = newEmail.trim().toLowerCase()
    if (wanted === email) {
      setProblem(copy.account.sameEmail)
      return
    }
    void run(async () => {
      await api.askForNewEmail(wanted, password)
      close()
      return copy.account.emailSent.replace('{email}', wanted)
    })
  }

  if (!open) {
    return (
      <>
        {message}
        <OpenButton label={copy.account.changeEmail} wasOpen={wasOpen} onOpen={show} />
      </>
    )
  }
  return (
    <AccountForm
      copy={copy}
      email={email}
      submitLabel={copy.gate.sendLink}
      busy={busy}
      message={message}
      onSubmit={send}
      onCancel={close}
    >
      <label htmlFor="account-email">{copy.account.newEmail}</label>
      <input
        id="account-email"
        className="large-field"
        type="email"
        autoComplete="email"
        value={newEmail}
        onChange={(event) => setNewEmail(event.target.value)}
      />
      <PasswordField
        copy={copy}
        id="account-email-password"
        label={copy.account.yourPassword}
        value={password}
        onChange={setPassword}
      />
    </AccountForm>
  )
}

function NewPassword({ copy, email }: { copy: Copy; email: string }) {
  const [open, setOpen] = useState(false)
  const [wasOpen, setWasOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const { busy, run, message, clear } = useRequest(copy)

  function show() {
    clear()
    setOpen(true)
    setWasOpen(true)
  }

  function close() {
    setOpen(false)
    setPassword('')
    setNewPassword('')
    clear()
  }

  function save() {
    void run(async () => {
      await api.changePassword(password, newPassword)
      close()
      return copy.account.passwordSaved
    })
  }

  if (!open) {
    return (
      <>
        {message}
        <OpenButton label={copy.account.changePassword} wasOpen={wasOpen} onOpen={show} />
      </>
    )
  }
  return (
    <AccountForm
      copy={copy}
      email={email}
      submitLabel={copy.account.savePassword}
      busy={busy}
      message={message}
      onSubmit={save}
      onCancel={close}
    >
      <PasswordField
        copy={copy}
        id="account-old-password"
        label={copy.account.currentPassword}
        value={password}
        onChange={setPassword}
      />
      <PasswordField
        copy={copy}
        id="account-new-password"
        label={copy.account.newPassword}
        value={newPassword}
        isNew
        onChange={setNewPassword}
      />
    </AccountForm>
  )
}

function OtherDevices({ copy }: { copy: Copy }) {
  const { busy, run, message } = useRequest(copy)

  const signOut = () =>
    run(async () => {
      const { signedOut } = await api.signOutOthers()
      if (signedOut === 0) return copy.account.signedOutNone
      if (signedOut === 1) return copy.account.signedOutOne
      return copy.account.signedOutMany.replace('{count}', String(signedOut))
    })

  return (
    <>
      <p className="form-note">{copy.account.devicesNote}</p>
      {message}
      <button
        className="button button-secondary"
        type="button"
        disabled={busy}
        onClick={() => void signOut()}
      >
        {copy.account.signOutOthers}
      </button>
    </>
  )
}

interface DeleteAccountProps {
  copy: Copy
  email: string
  onDeleted: () => void
}

function DeleteAccount({ copy, email, onDeleted }: DeleteAccountProps) {
  const [open, setOpen] = useState(false)
  const [wasOpen, setWasOpen] = useState(false)
  const [password, setPassword] = useState('')
  const { busy, run, message, clear } = useRequest(copy)

  function show() {
    clear()
    setOpen(true)
    setWasOpen(true)
  }

  function close() {
    setOpen(false)
    setPassword('')
    clear()
  }

  function remove() {
    void run(async () => {
      await api.deleteAccount(password)
      onDeleted()
    })
  }

  return (
    <>
      <p className="form-note">{copy.account.deleteNote}</p>
      {open ? (
        <AccountForm
          copy={copy}
          email={email}
          submitLabel={copy.account.deleteConfirm}
          busy={busy}
          message={message}
          onSubmit={remove}
          onCancel={close}
        >
          <PasswordField
            copy={copy}
            id="account-delete-password"
            label={copy.account.yourPassword}
            value={password}
            onChange={setPassword}
          />
        </AccountForm>
      ) : (
        <OpenButton label={copy.account.deleteOpen} wasOpen={wasOpen} onOpen={show} />
      )}
    </>
  )
}
