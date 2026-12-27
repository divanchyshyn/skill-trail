import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'

import { ApiError, api } from '../api'
import { formatDate, formatMoment } from '../format'
import type { Copy } from '../i18n'
import type {
  AccountAction,
  AdminAccount,
  AdminOverview,
  Invitation,
  Language,
  SecurityEvent,
} from '../types'
import { LanguageSwitch } from './LanguageSwitch'
import { SettingsGroup } from './SettingsGroup'
import { useRequest } from './useRequest'

const EVENTS_AT_ONCE = 10

interface AdminOverviewPageProps {
  copy: Copy
  language: Language
  /** The door is closed, by the administrator or because the time is up. */
  onShut: () => void
}

/** Does something and brings the page up to date afterwards. */
type Change = (work: () => Promise<void>) => Promise<void>

/** Everything the administrator can do for others. It never shows what they read. */
export function AdminOverviewPage({ copy, language, onShut }: AdminOverviewPageProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [failed, setFailed] = useState(false)
  const closing = useRequest(copy)

  const load = useCallback(
    () =>
      api.adminOverview().then(
        (next) => {
          setOverview(next)
          setFailed(false)
        },
        (error: unknown) => {
          if (isShut(error)) onShut()
          else setFailed(true)
        },
      ),
    [onShut],
  )

  useEffect(() => {
    void load()
  }, [load])

  const change: Change = useCallback(
    async (work) => {
      try {
        await work()
      } catch (error) {
        if (isShut(error)) onShut()
        // Somebody may have joined or left meanwhile.
        else await load()
        throw error
      }
      await load()
    },
    [load, onShut],
  )

  // Only the server can close it: otherwise it would be open again after a look elsewhere.
  const close = () =>
    closing.run(async () => {
      await api.closeAdmin()
      onShut()
    })

  return (
    <div className="area-page">
      <div className="settings-group">
        <p className="form-note">{copy.admin.openNote}</p>
        {closing.message}
        <button
          className="button button-secondary"
          type="button"
          disabled={closing.busy}
          onClick={() => void close()}
        >
          {copy.admin.close}
        </button>
        {failed && (
          <>
            <p className="form-error" role="alert">
              {copy.common.loadFailed}
            </p>
            <button className="button button-secondary" type="button" onClick={() => void load()}>
              {copy.common.retry}
            </button>
          </>
        )}
      </div>
      {overview ? (
        <>
          <Invite copy={copy} language={language} change={change} />
          <Invitations
            copy={copy}
            language={language}
            invitations={overview.invitations}
            change={change}
          />
          <Accounts copy={copy} language={language} accounts={overview.accounts} change={change} />
          <Events copy={copy} language={language} events={overview.events} />
        </>
      ) : (
        !failed && <p role="status">{copy.common.loading}</p>
      )}
    </div>
  )
}

/** For what has just appeared in place of the button that was pressed. */
const takeFocus = (element: HTMLElement | null) => element?.focus()

const isShut = (error: unknown) => error instanceof ApiError && error.code === 'admin_closed'

function Invite({ copy, language, change }: { copy: Copy; language: Language; change: Change }) {
  const [email, setEmail] = useState('')
  const [letterLanguage, setLetterLanguage] = useState(language)
  const { busy, run, message } = useRequest(copy)

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const guest = email.trim().toLowerCase()
    void run(async () => {
      await change(() => api.invite(guest, letterLanguage))
      setEmail('')
      return copy.admin.invited.replace('{email}', guest)
    })
  }

  return (
    <SettingsGroup title={copy.admin.inviteTitle}>
      <p className="form-note">{copy.admin.inviteNote}</p>
      <form className="account-form field" onSubmit={invite} noValidate>
        <label htmlFor="invite-email">{copy.gate.email}</label>
        <input
          id="invite-email"
          className="large-field"
          type="email"
          autoComplete="off"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <p className="form-note">{copy.admin.inviteLanguage}</p>
        <div>
          <LanguageSwitch
            language={letterLanguage}
            label={copy.admin.inviteLanguage}
            onChange={setLetterLanguage}
          />
        </div>
        {message}
        <div className="form-actions">
          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? copy.common.loading : copy.admin.inviteButton}
          </button>
        </div>
      </form>
    </SettingsGroup>
  )
}

interface InvitationsProps {
  copy: Copy
  language: Language
  invitations: Invitation[]
  change: Change
}

function Invitations({ copy, language, invitations, change }: InvitationsProps) {
  const { busy, run, message } = useRequest(copy)
  const section = useRef<HTMLDivElement>(null)

  function cancel(email: string) {
    // The button goes away with the invitation.
    section.current?.focus()
    void run(async () => {
      await change(() => api.cancelInvitation(email))
      return copy.admin.invitationCancelled.replace('{email}', email)
    })
  }

  return (
    <div className="admin-section" ref={section} tabIndex={-1}>
      {/* Stays when the last invitation is gone, to say what has happened to it. */}
      {message}
      {invitations.length > 0 && (
        <SettingsGroup title={copy.admin.invitationsTitle}>
          <ul className="plain-list">
            {invitations.map(({ email, madeAt, expiresAt }) => (
              <li className="admin-row" key={email}>
                <strong>{email}</strong>
                <span className="form-note">
                  {copy.admin.invitationDates
                    .replace('{made}', formatMoment(madeAt, language))
                    .replace('{end}', formatMoment(expiresAt, language))}
                </span>
                <div className="form-actions">
                  <button
                    className="button button-secondary button-small"
                    type="button"
                    disabled={busy}
                    onClick={() => cancel(email)}
                  >
                    {copy.admin.cancelInvitation}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </SettingsGroup>
      )}
    </div>
  )
}

interface AccountsProps {
  copy: Copy
  language: Language
  accounts: AdminAccount[]
  change: Change
}

function Accounts({ copy, language, accounts, change }: AccountsProps) {
  const { busy, run, message, clear } = useRequest(copy)
  /** The account that the message is about, and the one that is about to be deleted. */
  const [about, setAbout] = useState<number | null>(null)
  const [deleting, setDeleting] = useState<number | null>(null)
  const list = useRef<HTMLUListElement>(null)

  // The buttons change with what is done, so the focus moves to what stays.
  const focusOn = (id: number) =>
    list.current?.querySelector<HTMLElement>(`[data-account="${id}"]`)?.focus()

  function act(account: AdminAccount, action: AccountAction) {
    if (action === 'delete') list.current?.focus()
    else focusOn(account.id)
    setAbout(account.id)
    void run(async () => {
      await change(() => api.changeAccount(account.id, action))
      setDeleting(null)
      return copy.admin.done[action].replace('{email}', account.email ?? '')
    })
  }

  const isListed = accounts.some((account) => account.id === about)
  return (
    <SettingsGroup title={copy.admin.accountsTitle}>
      {!isListed && message}
      <ul className="plain-list" ref={list} tabIndex={-1}>
        {accounts.map((account) => (
          <li className="admin-row" key={account.id} data-account={account.id} tabIndex={-1}>
            <strong>
              {account.email}
              {account.admin && <span className="admin-mark">{copy.admin.isAdmin}</span>}
              {account.blocked && <span className="admin-mark">{copy.admin.isBlocked}</span>}
            </strong>
            <span className="form-note">
              {[
                copy.admin.joined.replace('{date}', formatMoment(account.joinedAt, language)),
                account.lastSeenOn &&
                  copy.admin.lastSeen.replace('{date}', formatDate(account.lastSeenOn, language)),
              ]
                .filter(Boolean)
                .join(', ')}
            </span>
            {about === account.id && message}
            {deleting === account.id ? (
              <>
                <p ref={takeFocus} tabIndex={-1}>
                  {copy.admin.deleteAsk.replace('{email}', account.email ?? '')}
                </p>
                <div className="form-actions">
                  <button
                    className="button button-primary button-small"
                    type="button"
                    disabled={busy}
                    onClick={() => act(account, 'delete')}
                  >
                    {copy.admin.deleteConfirm}
                  </button>
                  <button
                    className="button button-secondary button-small"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      focusOn(account.id)
                      setDeleting(null)
                    }}
                  >
                    {copy.workspace.cancel}
                  </button>
                </div>
              </>
            ) : (
              !account.admin && (
                <div className="form-actions">
                  {actionsFor(account).map((action) => (
                    <button
                      className="button button-secondary button-small"
                      type="button"
                      key={action}
                      disabled={busy}
                      onClick={() => {
                        if (action !== 'delete') return act(account, action)
                        clear()
                        setDeleting(account.id)
                      }}
                    >
                      {copy.admin.actions[action]}
                    </button>
                  ))}
                </div>
              )
            )}
          </li>
        ))}
      </ul>
    </SettingsGroup>
  )
}

/** Somebody who is blocked is signed out already, and gets no links. */
const actionsFor = ({ blocked }: AdminAccount): AccountAction[] =>
  blocked ? ['unblock', 'delete'] : ['password-link', 'sign-out', 'block', 'delete']

function Events({
  copy,
  language,
  events,
}: {
  copy: Copy
  language: Language
  events: SecurityEvent[]
}) {
  const [shown, setShown] = useState(EVENTS_AT_ONCE)
  const texts: Record<string, string> = copy.admin.events
  const who = ({ accountId, email }: SecurityEvent) =>
    email ?? (accountId === null ? null : copy.admin.goneAccount.replace('{id}', String(accountId)))

  return (
    <SettingsGroup title={copy.admin.eventsTitle}>
      <p className="form-note">{copy.admin.eventsNote}</p>
      {events.length === 0 && <p>{copy.admin.eventsNone}</p>}
      <ul className="plain-list">
        {events.slice(0, shown).map((event) => (
          <li className="admin-row" key={event.id}>
            <strong>{texts[event.kind] ?? event.kind}</strong>
            <span className="form-note">
              {[formatMoment(event.happenedAt, language, true), who(event)]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </li>
        ))}
      </ul>
      {events.length > shown && (
        <button
          className="button button-secondary"
          type="button"
          onClick={() => setShown(events.length)}
        >
          {copy.admin.eventsMore}
        </button>
      )}
    </SettingsGroup>
  )
}
