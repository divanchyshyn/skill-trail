import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CODE } from './demo/fakeAdmin'
import type { FakeServer } from './demo/fakeServer'
import { copyFor } from './i18n'
import { openApp, press, startClock, stopClock, wait } from './test/wholeApp'

vi.mock('./dive', () => import('./test/fakeDive'))

let server: FakeServer

beforeEach(() => {
  server = startClock()
  server.account.admin = true
  server.admin.others = [
    {
      id: 2,
      email: 'guest@example.test',
      admin: false,
      joinedAt: '2026-12-10T12:00:00Z',
      lastSeenOn: '2026-12-20',
      blocked: false,
    },
  ]
})

afterEach(stopClock)

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const heading = (name: string) => screen.getByRole('heading', { name })
const row = (text: string, title: string) =>
  within(within(heading(title).parentElement!).getByText(text).closest('li')!)

/** Goes in with an app that was added before. */
async function openDoor() {
  server.admin.hasAuthenticator = true
  await openApp('#/admin')
  type('Your password', server.account.password)
  type('Code from the app', CODE)
  await press('Open')
}

async function act(name: string) {
  fireEvent.click(row('guest@example.test', 'Who has an account').getByRole('button', { name }))
  await wait()
}

describe('the way into the admin area', () => {
  it('is shown to the administrator only', async () => {
    server.account.admin = false
    await openApp('#/settings')
    expect(screen.queryByRole('button', { name: 'Manage accounts' })).not.toBeInTheDocument()
    await stopClock()

    server = startClock()
    server.account.admin = true
    await openApp('#/settings')
    await press('Manage accounts')
    expect(window.location.hash).toBe('#/admin')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Accounts')
    expect(screen.queryByText('guest@example.test')).not.toBeInTheDocument()
  })

  it('shows nothing to others who know the address', async () => {
    server.account.admin = false
    await openApp('#/admin')
    expect(screen.queryByLabelText('Your password')).not.toBeInTheDocument()
    expect(screen.queryByText('guest@example.test')).not.toBeInTheDocument()
  })

  it('starts with putting the key into the app', async () => {
    await openApp('#/admin')
    type('Your password', 'something else')
    await press('Add the app')
    expect(screen.getByRole('alert')).toHaveTextContent('That is not your password.')
    type('Your password', server.account.password)
    await press('Add the app')
    expect(screen.getByRole('link', { name: 'Open the app on this phone' })).toHaveAttribute(
      'href',
      'otpauth://totp/made-up',
    )
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument()

    // Going to the app and back does not start over.
    document.dispatchEvent(new Event('visibilitychange'))
    await wait()
    type('Code from the app', '654321')
    await press('Open')
    expect(screen.getByRole('alert')).toHaveTextContent('That code is not right')
    expect(server.admin.hasAuthenticator).toBe(false)
    type('Code from the app', CODE)
    await press('Open')
    expect(heading('Invite somebody')).toBeInTheDocument()
  })

  it('closes by itself, by hand, and when the server says so', async () => {
    await openDoor()
    expect(screen.getByText('Joined Dec 10, 2026, last used Dec 20, 2026')).toBeInTheDocument()
    await wait(899_000)
    expect(screen.getByText('guest@example.test')).toBeInTheDocument()
    await wait(1_000)
    expect(screen.queryByText('guest@example.test')).not.toBeInTheDocument()

    const again = async () => {
      type('Your password', server.account.password)
      type('Code from the app', CODE)
      await press('Open')
    }
    await again()
    await press('Close now')
    expect(screen.getByLabelText('Code from the app')).toHaveValue('')
    expect(server.admin.secondsLeft).toBeNull()

    await again()
    server.admin.secondsLeft = null
    await act('Block')
    expect(screen.getByLabelText('Code from the app')).toBeInTheDocument()
    expect(server.admin.others[0].blocked).toBe(false)
  })

  it('is closed when a phone wakes up too late', async () => {
    await openDoor()
    server.admin.secondsLeft = null
    document.dispatchEvent(new Event('visibilitychange'))
    await wait()
    expect(screen.queryByText('guest@example.test')).not.toBeInTheDocument()
  })

  it('is closed as well when the phone wakes up without a connection', async () => {
    await openDoor()
    server.trouble = 'offline'
    document.dispatchEvent(new Event('visibilitychange'))
    await wait()
    expect(screen.getByText('guest@example.test')).toBeInTheDocument()
    // The clock goes on, but the timers of the page have stood still.
    vi.setSystemTime(Date.now() + 15 * 60_000)
    document.dispatchEvent(new Event('visibilitychange'))
    await wait()
    expect(screen.queryByText('guest@example.test')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Code from the app')).toBeInTheDocument()
  })

  it('does not look closed while it is still open', async () => {
    await openDoor()
    server.trouble = 'offline'
    await press('Close now')
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('guest@example.test')).toBeInTheDocument()
    server.trouble = null
    await press('Close now')
    expect(server.admin.secondsLeft).toBeNull()
    expect(screen.queryByText('guest@example.test')).not.toBeInTheDocument()
  })
})

describe('the accounts of others', () => {
  it('starts with an invitation, which can be cancelled', async () => {
    await openDoor()
    type('Email', 'nobody')
    await press('Send invitation')
    expect(screen.getByRole('alert')).toHaveTextContent('That is not an email address.')
    type('Email', ' Friend@Example.test ')
    await press('Norsk')
    await press('Send invitation')
    expect(screen.getByText(/on its way to friend@example\.test/)).toBeInTheDocument()
    expect(server.admin.letters).toEqual([{ to: 'friend@example.test', language: 'nb' }])
    expect(screen.getByLabelText('Email')).toHaveValue('')
    expect(
      row('friend@example.test', 'Open invitations').getByText(
        'Made Dec 21, 2026, works until Dec 28, 2026',
      ),
    ).toBeInTheDocument()

    await press('Cancel the invitation')
    expect(screen.queryByRole('heading', { name: 'Open invitations' })).not.toBeInTheDocument()
    expect(
      screen.getByText('The link sent to friend@example.test no longer works.'),
    ).toBeInTheDocument()
  })

  it('can be blocked and opened again, signed out, or helped with a link', async () => {
    await openDoor()
    await act('Send password link')
    expect(server.admin.letters).toEqual([{ to: 'guest@example.test' }])
    await act('Sign out everywhere')
    expect(screen.getByText(/is signed out on every device/)).toBeInTheDocument()
    await act('Block')
    const guest = row('guest@example.test', 'Who has an account')
    expect(guest.getByText('Blocked')).toBeInTheDocument()
    // Links and signing out are of no use to somebody who is blocked.
    expect(guest.getAllByRole('button').map((item) => item.textContent)).toEqual([
      'Unblock',
      'Delete',
    ])
    await act('Unblock')
    expect(server.admin.others[0].blocked).toBe(false)
    expect(screen.getByText('guest@example.test can sign in again.')).toBeInTheDocument()
  })

  it('is deleted only after a second question', async () => {
    await openDoor()
    await act('Delete')
    await press('Cancel')
    expect(server.admin.others).toHaveLength(1)
    await act('Delete')
    expect(screen.getByText(/All its books and pages go, for good/)).toBeInTheDocument()
    await press('Delete everything')
    expect(server.admin.others).toEqual([])
    expect(screen.getByText('The account of guest@example.test is deleted.')).toBeInTheDocument()
    expect(row('You deleted the account', 'What has happened').getByText(/Account 2, now deleted/))
      .toBeInTheDocument()
  })

  it('says so when somebody has gone meanwhile, and shows how it is now', async () => {
    await openDoor()
    server.admin.others = []
    await act('Block')
    expect(screen.getByRole('alert')).toHaveTextContent('That account is blocked or gone.')
    expect(screen.queryByText('guest@example.test')).not.toBeInTheDocument()
  })

  it('leaves the own account alone', async () => {
    await openDoor()
    const own = row(server.account.email, 'Who has an account')
    expect(own.getByText('Administrator')).toBeInTheDocument()
    expect(own.queryAllByRole('button')).toEqual([])
  })
})

describe('the focus', () => {
  it('stays near what was done when the button goes away', async () => {
    await openDoor()
    await act('Block')
    expect(document.activeElement).toHaveTextContent('guest@example.test is signed out and cannot sign in.')
    await act('Delete')
    expect(document.activeElement).toHaveTextContent(/^Delete the account of guest@example\.test\?/)
    await press('Cancel')
    expect(document.activeElement).toHaveTextContent('guest@example.test')
    await act('Delete')
    await press('Delete everything')
    expect(document.activeElement).not.toBe(document.body)

    type('Email', 'friend@example.test')
    await press('Send invitation')
    await press('Cancel the invitation')
    expect(document.activeElement).toHaveTextContent('no longer works')
  })
})

describe('the log', () => {
  it('starts short', async () => {
    for (let count = 0; count < 12; count += 1) server.admin.record('joined', 2, `${count}@a.test`)
    await openDoor()
    expect(screen.queryByText(/· 0@a\.test/)).not.toBeInTheDocument()
    await press('Show more')
    expect(screen.getByText(/· 0@a\.test/)).toBeInTheDocument()
  })

  // The container for the web checks has no copy of the server. CI has both.
  const source = join(import.meta.dirname, '../../api/src/events.rs')
  it.skipIf(!existsSync(source))('has words for everything the server writes down', () => {
    const kinds = [...readFileSync(source, 'utf8').matchAll(/Self::\w+ => "(\w+)"/g)].map((match) => match[1])
    expect(kinds.length).toBeGreaterThan(10)
    for (const language of ['nb', 'en'] as const) {
      expect(Object.keys(copyFor(language).admin.events).sort()).toEqual([...kinds].sort())
    }
  })
})
