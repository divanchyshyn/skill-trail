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

afterEach(() => vi.unstubAllGlobals())

function open(address: string) {
  window.history.replaceState(null, '', address)
  render(<App />)
}

const heading = (name: string) => screen.findByRole('heading', { name })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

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
    expect(server.account.email).toBe('new@example.test')
    press('To the dive')
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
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
