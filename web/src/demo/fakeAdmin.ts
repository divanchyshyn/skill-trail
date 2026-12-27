import type { AccountAction, AdminAccount, AdminOverview, Language, SecurityEvent } from '../types'
import { done, failure, json } from './answers'

/** The code that the made-up authenticator app always shows. */
export const CODE = '123456'

interface Owner {
  id: number
  email: string
  password: string
}

/** The administrator's part of the stand-in for the API. */
export class FakeAdmin {
  hasAuthenticator = false
  /** Null when the door is closed. */
  secondsLeft: number | null = null
  /** The accounts of others. */
  others: AdminAccount[] = []
  invitations: AdminOverview['invitations'] = []
  /** The newest first. */
  events: SecurityEvent[] = []
  /** Every letter that was asked for here. */
  letters: { to: string; language?: Language }[] = []
  now = '2026-12-21T12:00:00Z'

  record(kind: string, accountId: number | null = null, email: string | null = null) {
    const id = this.events.length + 1
    this.events.unshift({ id, kind, accountId, email, happenedAt: this.now })
  }

  /** What the real server answers to somebody who is the administrator. */
  answer(call: string, body: Record<string, unknown>, owner: Owner): Response {
    const { hasAuthenticator, secondsLeft } = this
    if (call === 'GET /api/admin') return json({ hasAuthenticator, secondsLeft })
    if (call === 'POST /api/admin/close') {
      this.secondsLeft = null
      return done()
    }
    if (call === 'POST /api/admin/authenticator' || call === 'POST /api/admin/open') {
      if (body.password !== owner.password) return failure(403, 'wrong_password')
      if (call === 'POST /api/admin/authenticator') {
        if (hasAuthenticator) return failure(409, 'authenticator_exists')
        return json({ secret: 'JBSWY3DPEHPK3PXP', link: 'otpauth://totp/made-up' })
      }
      if (String(body.code).replaceAll(' ', '') !== CODE) return failure(403, 'wrong_code')
      this.hasAuthenticator = true
      this.secondsLeft = 900
      this.record('admin_opened', owner.id, owner.email)
      return json({ hasAuthenticator: true, secondsLeft: 900 })
    }
    if (secondsLeft === null) return failure(403, 'admin_closed')
    if (call === 'GET /api/admin/overview') return json(this.overview(owner))
    if (call === 'POST /api/admin/invitations') return this.invite(body)
    if (call === 'POST /api/admin/invitations/cancel') {
      this.invitations = this.invitations.filter(({ email }) => email !== body.email)
      this.record('invitation_cancelled')
      return done()
    }
    const [, id, action] = /^POST \/api\/admin\/accounts\/(\d+)\/([a-z-]+)$/.exec(call) ?? []
    const account = this.others.find((other) => other.id === Number(id))
    if (!account) return failure(404, 'account_not_found')
    return this.change(account, action as AccountAction)
  }

  private overview({ id, email }: Owner): AdminOverview {
    const { invitations, events, now } = this
    const own = { id, email, admin: true, blocked: false }
    const accounts = [
      { ...own, joinedAt: '2026-01-02T12:00:00Z', lastSeenOn: now.slice(0, 10) },
      ...this.others,
    ]
    return { accounts, invitations, events }
  }

  private invite({ email, language }: Record<string, unknown>): Response {
    const to = String(email)
    if (!to.includes('@')) return failure(422, 'validation_error')
    if (this.others.some((other) => other.email === to)) return failure(409, 'account_exists')
    this.letters.push({ to, language: language as Language })
    this.invitations = [
      { email: to, madeAt: this.now, expiresAt: '2026-12-28T12:00:00Z' },
      ...this.invitations.filter((other) => other.email !== to),
    ]
    this.record('invited')
    return done()
  }

  private change(account: AdminAccount, action: AccountAction): Response {
    const { id, email } = account
    if (action === 'delete') {
      this.others = this.others.filter((other) => other !== account)
      this.record('deleted', id)
      return done()
    }
    if (action === 'password-link') {
      this.letters.push({ to: email ?? '' })
      this.record('password_link_sent', id, email)
      return done()
    }
    if (action !== 'sign-out') account.blocked = action === 'block'
    const kinds = { block: 'blocked', unblock: 'unblocked', 'sign-out': 'signed_out' }
    this.record(kinds[action], id, email)
    return done()
  }
}
