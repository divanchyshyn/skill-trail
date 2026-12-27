import { useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import { copyFor, type Copy } from '../i18n'
import { problemText } from '../problem'
import type { Language, Session } from '../types'
import { GateFrame } from './GateFrame'
import { PasswordField } from './PasswordField'
import { PrivacyLink } from './PrivacyLink'

type GateError =
  | 'bothRequired'
  | 'invalidPassword'
  | 'blocked'
  | 'tooManyAttempts'
  | 'signInFailed'

const errors: Record<string, GateError> = {
  invalid_credentials: 'invalidPassword',
  account_blocked: 'blocked',
  too_many_attempts: 'tooManyAttempts',
}

/** Why somebody is asked to sign in, when there is something to say about it. */
export type GateNotice = 'sessionExpired' | 'passwordSaved' | 'signInToConfirm' | 'accountDeleted'

interface GateProps {
  language: Language
  onLanguageChange: (language: Language) => void
  onAuthenticated: (session: Session) => Promise<void>
  notice: GateNotice | null
}

export function Gate({ language, onLanguageChange, onAuthenticated, notice }: GateProps) {
  const copy = copyFor(language)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [forgotten, setForgotten] = useState(false)
  const [error, setError] = useState<GateError | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!email.trim() || !password) {
      setError('bothRequired')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const session = await api.login(email, password)
      setPassword('')
      await onAuthenticated(session)
    } catch (requestError) {
      const code = requestError instanceof ApiError ? requestError.code : ''
      setError(errors[code] ?? 'signInFailed')
    } finally {
      setBusy(false)
    }
  }

  if (forgotten) {
    return (
      <GateFrame
        title={copy.gate.forgotTitle}
        language={language}
        onLanguageChange={onLanguageChange}
      >
        <ForgottenPassword
          copy={copy}
          email={email}
          onEmailChange={setEmail}
          onBack={() => setForgotten(false)}
        />
      </GateFrame>
    )
  }

  const problemId = error ? 'gate-problem' : undefined
  return (
    <GateFrame title={copy.gate.title} language={language} onLanguageChange={onLanguageChange}>
      {notice && (
        <p className="gate-notice" role="status">
          {copy.gate[notice]}
        </p>
      )}
      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <label htmlFor="gate-email">{copy.gate.email}</label>
        <input
          id="gate-email"
          className="large-field"
          type="email"
          autoComplete="username"
          value={email}
          aria-invalid={error !== null}
          aria-describedby={problemId}
          onChange={(event) => {
            setEmail(event.target.value)
            setError(null)
          }}
        />
        <PasswordField
          copy={copy}
          id="gate-password"
          label={copy.gate.password}
          value={password}
          problemId={problemId}
          onChange={(value) => {
            setPassword(value)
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
        <button className="quiet-button" type="button" onClick={() => setForgotten(true)}>
          {copy.gate.forgot}
        </button>
      </form>
      <PrivacyLink copy={copy} />
    </GateFrame>
  )
}

interface ForgottenPasswordProps {
  copy: Copy
  email: string
  onEmailChange: (email: string) => void
  onBack: () => void
}

/** Sends a link. The answer never says whether the address has an account. */
function ForgottenPassword({ copy, email, onEmailChange, onBack }: ForgottenPasswordProps) {
  const [state, setState] = useState<'ready' | 'sending' | 'sent'>('ready')
  const [problem, setProblem] = useState('')

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!email.trim()) {
      setProblem(copy.problems.validation_error)
      return
    }
    setState('sending')
    setProblem('')
    try {
      await api.forgotPassword(email)
      setState('sent')
    } catch (error) {
      setProblem(problemText(error, copy))
      setState('ready')
    }
  }

  const back = (
    <button className="quiet-button" type="button" onClick={onBack}>
      {copy.gate.back}
    </button>
  )
  if (state === 'sent') {
    return (
      <>
        <p role="status">{copy.gate.forgotSent.replace('{email}', email.trim())}</p>
        {back}
      </>
    )
  }
  return (
    <form onSubmit={(event) => void send(event)} noValidate>
      <p>{copy.gate.forgotIntro}</p>
      <label htmlFor="forgotten-email">{copy.gate.email}</label>
      <input
        id="forgotten-email"
        className="large-field"
        type="email"
        autoComplete="username"
        value={email}
        aria-invalid={problem !== ''}
        aria-describedby={problem ? 'forgotten-problem' : undefined}
        onChange={(event) => {
          onEmailChange(event.target.value)
          setProblem('')
        }}
      />
      {problem && (
        <p id="forgotten-problem" className="reader-problem" role="alert">
          {problem}
        </p>
      )}
      <button className="main-button" type="submit" disabled={state === 'sending'}>
        {state === 'sending' ? copy.gate.sending : copy.gate.sendLink}
      </button>
      {back}
    </form>
  )
}
