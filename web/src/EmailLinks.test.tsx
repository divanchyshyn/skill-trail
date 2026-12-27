import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import type { FakeServer } from './demo/fakeServer'
import { readStored, writeStored } from './device'
import { emailLinkFrom } from './emailLink'
import { stubServer } from './test/stubServer'

vi.mock('./dive', () => import('./test/fakeDive'))

let server: FakeServer

beforeEach(() => {
  server = stubServer()
  server.signedIn = false
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function open(address: string) {
  window.history.replaceState(null, '', address)
  render(<App />)
}

const heading = (name: string) => screen.findByRole('heading', { name })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

/** A page that somebody has read here, and that the server does not have. */
function leavePageOf(accountId: number) {
  const page = {
    requestId: 'a'.repeat(32),
    bookId: 1,
    activityDate: '2026-12-20',
    pages: 1,
    activeSeconds: 100,
  }
  writeStored('account', accountId)
  writeStored('reading', { clock: { phase: 'idle' }, bookId: null, waiting: [page] })
}
const isPageHere = () => JSON.stringify(readStored('reading')).includes('a'.repeat(32))

describe('a link in an email', () => {
  it('is known by its page and its secret', () => {
    expect(emailLinkFrom('#/join/abc_-1')).toEqual({ page: 'join', token: 'abc_-1' })
    for (const other of ['', '#/', '#/join', '#/join/', '#/join/a/b', '#/books/abc', '/join/abc']) {
      expect(emailLinkFrom(other), other).toBeNull()
    }
  })

  it('lets somebody join in the language of the invitation, with an empty dive', async () => {
    server.links.set('abc', { purpose: 'invite', email: 'guest@example.test', language: 'en' })
    writeStored('book', { bookId: 1, after: null })
    open('#/join/abc')
    await heading('Welcome aboard')
    expect(screen.getByLabelText('Email')).toHaveValue('guest@example.test')
    expect(server.links.size).toBe(1)

    type('Password', 'too short')
    press('Join')
    expect(await screen.findByRole('alert')).toHaveTextContent('Use 15 to 256 characters.')
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
    press('Show the password')
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text')

    press('Norsk')
    type('Passord', 'nine orange crabs')
    press('Bli med')
    // Somebody without books is asked for the first one, in the language they chose.
    expect(await screen.findByRole('button', { name: 'For voksne' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/')
    expect(server.account).toMatchObject({ email: 'guest@example.test', admin: false })
    expect(readStored('book')).toBeNull()
  })

  it('does not put a new account in the place of the one that is signed in', async () => {
    server.signedIn = true
    server.links.set('abc', { purpose: 'invite', email: 'guest@example.test', language: 'en' })
    open('#/join/abc')
    await heading('Somebody is signed in')
    expect(screen.getByText(/reader@example.test is signed in on this device/)).toBeInTheDocument()
    press('To the dive')
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(server.links.size).toBe(1)
  })

  it('asks before somebody who joins takes away the pages of another reader', async () => {
    leavePageOf(1)
    server.links.set('abc', { purpose: 'invite', email: 'guest@example.test', language: 'en' })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    open('#/join/abc')
    await heading('Welcome aboard')
    type('Password', 'nine orange crabs')
    press('Join')
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Another reader has pages'))
    expect(server.links.size).toBe(1)
    expect(isPageHere()).toBe(true)

    confirm.mockReturnValue(true)
    press('Join')
    expect(await screen.findByRole('button', { name: 'For grown-ups' })).toBeInTheDocument()
    expect(isPageHere()).toBe(false)
    expect(server.readings).toEqual([])
  })

  it('does not end in the dive of somebody else after a new password', async () => {
    server.signedIn = true
    server.links.set('abc', { purpose: 'password', email: 'other@example.test', language: 'en' })
    open('#/new-password/abc')
    await heading('Somebody is signed in')
    expect(screen.getByText(/^This link is for another account/)).toBeInTheDocument()
    expect(server.links.size).toBe(1)
  })

  it('works on a device that is signed in to the same account', async () => {
    server.signedIn = true
    server.links.set('abc', { purpose: 'password', email: server.account.email, language: 'en' })
    open('#/new-password/abc')
    await heading('Choose a new password')
    type('New password', 'nine orange crabs')
    press('Save password')
    expect(await screen.findByText(/^Your new password is saved/)).toBeInTheDocument()
  })

  it('sets a new password, and then asks for it', async () => {
    server.links.set('abc', { purpose: 'password', email: server.account.email, language: 'en' })
    open('#/new-password/abc')
    await heading('Choose a new password')
    type('New password', 'nine orange crabs')
    press('Save password')
    await heading('Welcome back')
    expect(screen.getByRole('status')).toHaveTextContent('Your new password is saved.')
    expect(window.location.hash).toBe('#/')
    type('Email', server.account.email)
    type('Password', 'nine orange crabs')
    press('Sign in')
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('confirms a new address only for somebody who is signed in', async () => {
    server.links.set('abc', { purpose: 'email', email: 'new@example.test', language: 'en' })
    open('#/new-email/abc')
    await heading('Velkommen tilbake')
    expect(screen.getByRole('status')).toHaveTextContent('Logg inn med den gamle adressen først.')
    type('E-post', server.account.email)
    type('Passord', server.account.password)
    press('Logg inn')
    await heading('Confirm the address')
    expect(screen.getByText('new@example.test')).toBeInTheDocument()
    press('Use this address')
    await heading('Done')
    expect(screen.getByRole('heading', { name: 'Done' })).toHaveFocus()
    expect(window.location.hash).toBe('#/')
    expect(server.account.email).toBe('new@example.test')
    press('To the dive')
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('asks to sign in again when the session has ended meanwhile', async () => {
    server.signedIn = true
    server.links.set('abc', { purpose: 'email', email: 'new@example.test', language: 'en' })
    open('#/new-email/abc')
    await heading('Confirm the address')
    server.signedIn = false
    press('Use this address')
    await heading('Welcome back')
    expect(screen.getByRole('status')).toHaveTextContent('Sign in with your old address first.')
    expect(window.location.hash).toBe('#/new-email/abc')
  })

  it('says so when it is used up, or meant for something else', async () => {
    open('#/join/abc')
    await heading('Denne lenka virker ikke')
    server.links.set('def', { purpose: 'password', email: 'reader@example.test', language: 'nb' })
    // The same window follows another link.
    act(() => {
      window.history.replaceState(null, '', '#/join/def')
      window.dispatchEvent(new Event('hashchange'))
    })
    await heading('Denne lenka virker ikke')
    press('Til starten')
    await heading('Velkommen tilbake')
  })

  it('can be tried again when the server did not answer', async () => {
    server.links.set('abc', { purpose: 'invite', email: 'guest@example.test', language: 'nb' })
    let answers = 0
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
      if (String(input) === '/api/links/open' && ++answers === 1) throw new TypeError('offline')
      return server.answer(input, init)
    })
    open('#/join/abc')
    expect(await screen.findByRole('alert')).toHaveTextContent('Kunne ikke laste Skill Trail.')
    press('Prøv igjen')
    await heading('Velkommen om bord')
  })
})

describe('signing in where another reader has pages', () => {
  it('asks first, and leaves them alone if the answer is no', async () => {
    leavePageOf(2)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    open('#/')
    await heading('Velkommen tilbake')
    const signIn = () => {
      type('E-post', server.account.email)
      type('Passord', server.account.password)
      press('Logg inn')
    }
    signIn()
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(server.signedIn).toBe(false))
    expect(screen.getByRole('heading', { name: 'Velkommen tilbake' })).toBeInTheDocument()
    expect(isPageHere()).toBe(true)

    confirm.mockReturnValue(true)
    signIn()
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(isPageHere()).toBe(false)
  })

  it('does not ask when they are the reader’s own', async () => {
    leavePageOf(1)
    const confirm = vi.spyOn(window, 'confirm')
    open('#/')
    await heading('Velkommen tilbake')
    type('E-post', server.account.email)
    type('Passord', server.account.password)
    press('Logg inn')
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(server.readings).toHaveLength(1))
  })
})

describe('a forgotten password', () => {
  it('sends a link without saying whether there is an account', async () => {
    open('#/')
    await heading('Velkommen tilbake')
    type('E-post', 'nobody@example.test')
    press('Glemt passordet?')
    await heading('Velg nytt passord')
    expect(screen.getByLabelText('E-post')).toHaveValue('nobody@example.test')
    press('Send lenke')
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Hvis nobody@example.test har en konto, er en lenke på vei.',
    )
    expect(server.sentTo).toEqual([])
    press('Tilbake til innloggingen')
    await heading('Velkommen tilbake')
  })

  it('says when no email can be sent', async () => {
    open('#/')
    await heading('Velkommen tilbake')
    press('Glemt passordet?')
    press('Send lenke')
    expect(screen.getByRole('alert')).toHaveTextContent('Det er ikke en e-postadresse.')
    server.trouble = 'no-email'
    type('E-post', 'reader@example.test')
    press('Send lenke')
    expect(await screen.findByRole('alert')).toHaveTextContent('E-posten kunne ikke sendes.')
  })
})
