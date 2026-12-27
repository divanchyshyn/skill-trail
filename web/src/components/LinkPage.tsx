import { useEffect, useState, type FormEvent, type ReactNode } from 'react'

import { ApiError, api } from '../api'
import { leaveLinkAddress, type EmailLink } from '../emailLink'
import { copyFor } from '../i18n'
import { problemText } from '../problem'
import type { Language, OpenedLink, Session } from '../types'
import { GateFrame } from './GateFrame'
import { PasswordField } from './PasswordField'
import { PrivacyLink } from './PrivacyLink'

const purposes = { join: 'invite', 'new-password': 'password', 'new-email': 'email' } as const

interface LinkPageProps {
  link: EmailLink
  session: Session | null
  language: Language
  onLanguageChange: (language: Language) => void
  /** Asks first if joining would take something away from another reader. */
  mayJoin: () => boolean
  /** Somebody has joined, or has another address now. */
  onSession: (session: Session) => void
  /** The session has ended meanwhile. */
  onExpired: () => void
  onPasswordSaved: () => void
  onClose: () => void
}

const isUsedUp = (error: unknown) => error instanceof ApiError && error.code === 'link_not_valid'

/** Where a link from an email leads. Only its button uses the link up, not opening it. */
export function LinkPage({
  link: { page, token },
  session,
  language,
  onLanguageChange,
  mayJoin,
  onSession,
  onExpired,
  onPasswordSaved,
  onClose,
}: LinkPageProps) {
  const copy = copyFor(language)
  const [opened, setOpened] = useState<OpenedLink | 'used-up' | 'failed' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    let active = true
    api.openLink(token).then(
      (found) => {
        if (!active) return
        setOpened(found.purpose === purposes[page] ? found : 'used-up')
        onLanguageChange(found.language)
      },
      (error: unknown) => {
        if (active) setOpened(isUsedUp(error) ? 'used-up' : 'failed')
      },
    )
    return () => {
      active = false
    }
  }, [token, page, attempt, onLanguageChange])

  const frame = (title: string, children: ReactNode) => (
    <GateFrame title={title} language={language} onLanguageChange={onLanguageChange}>
      {children}
    </GateFrame>
  )

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setProblem('')
    try {
      await work()
    } catch (error) {
      if (isUsedUp(error)) setOpened('used-up')
      else if (error instanceof ApiError && error.status === 401) onExpired()
      else setProblem(problemText(error, copy))
    } finally {
      setBusy(false)
    }
  }

  if (opened === null) return frame('Skill Trail', <p role="status">{copy.common.loading}</p>)

  if (opened === 'failed') {
    const retry = () => {
      setOpened(null)
      setAttempt(attempt + 1)
    }
    return frame(
      'Skill Trail',
      <>
        <p role="alert">{copy.common.loadFailed}</p>
        <button className="main-button" type="button" onClick={retry}>
          {copy.common.retry}
        </button>
      </>,
    )
  }

  const close = (label: string) => (
    <button className="main-button" type="button" onClick={onClose}>
      {label}
    </button>
  )

  if (opened === 'used-up') {
    return frame(
      copy.link.usedUpTitle,
      <>
        <p>{copy.link.usedUp[page]}</p>
        {close(copy.link.toStart)}
      </>,
    )
  }

  if (page !== 'new-email' && session && session.email !== opened.email) {
    // Joining would sign the other account out, and lose pages that wait on this device.
    // After a new password, the dive that opens would be the one of the other account.
    return frame(
      copy.link.signedInTitle,
      <>
        <p>{copy.link.signedIn[page].replace('{email}', session.email ?? '')}</p>
        {close(copy.link.toDive)}
      </>,
    )
  }

  if (page === 'new-email') {
    if (done) {
      return frame(
        copy.link.emailDoneTitle,
        <>
          <p role="status">{copy.link.emailDone.replace('{email}', opened.email)}</p>
          {close(copy.link.toDive)}
        </>,
      )
    }
    const confirm = async () => {
      onSession(await api.confirmEmail(token))
      leaveLinkAddress()
      setDone(true)
    }
    return frame(
      copy.link.emailTitle,
      <>
        <p>{copy.link.emailIntro}</p>
        <p className="gate-address">{opened.email}</p>
        {problem && (
          <p className="reader-problem" role="alert">
            {problem}
          </p>
        )}
        <button
          className="main-button"
          type="button"
          disabled={busy}
          onClick={() => void run(confirm)}
        >
          {busy ? copy.common.loading : copy.link.emailButton}
        </button>
      </>,
    )
  }

  const joining = page === 'join'
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (joining && !mayJoin()) return
    void run(async () => {
      if (joining) {
        onSession(await api.join(token, password, language))
        onClose()
      } else {
        await api.setForgottenPassword(token, password)
        onPasswordSaved()
      }
    })
  }

  return frame(
    joining ? copy.link.joinTitle : copy.link.passwordTitle,
    <form onSubmit={submit} noValidate>
      <p>{joining ? copy.link.joinIntro : copy.link.passwordIntro}</p>
      <label htmlFor="link-email">{copy.gate.email}</label>
      <input
        id="link-email"
        className="large-field"
        type="email"
        autoComplete="username"
        value={opened.email}
        readOnly
      />
      <PasswordField
        copy={copy}
        id="link-password"
        label={joining ? copy.gate.password : copy.account.newPassword}
        value={password}
        isNew
        problemId={problem ? 'link-problem' : undefined}
        onChange={(value) => {
          setPassword(value)
          setProblem('')
        }}
      />
      {problem && (
        <p id="link-problem" className="reader-problem" role="alert">
          {problem}
        </p>
      )}
      <button className="main-button" type="submit" disabled={busy}>
        {busy
          ? copy.common.loading
          : joining
            ? copy.link.joinButton
            : copy.account.savePassword}
      </button>
      {joining && <PrivacyLink copy={copy} />}
    </form>,
  )
}
