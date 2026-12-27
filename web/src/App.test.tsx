import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { readStored, writeStored } from './device'
import { stubServer } from './test/stubServer'

vi.mock('./dive', () => import('./test/fakeDive'))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Skill Trail application', () => {
  it('shows only the sign-in form when signed out, in either language', async () => {
    stubServer().signedIn = false
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Velkommen tilbake' })).toBeInTheDocument()
    expect(screen.getByLabelText('E-post')).toBeInTheDocument()
    expect(screen.getByLabelText('Passord')).toBeInTheDocument()
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Norsk',
      'English',
      'Vis',
      'Logg inn',
      'Glemt passordet?',
    ])

    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
  })

  it('opens the dive with an email address and its password', async () => {
    const server = stubServer()
    server.signedIn = false
    render(<App />)
    await screen.findByRole('heading', { name: 'Velkommen tilbake' })

    const { email, password } = server.account
    fireEvent.change(screen.getByLabelText('Passord'), { target: { value: 'something else' } })
    fireEvent.click(screen.getByRole('button', { name: 'Logg inn' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Skriv inn e-post og passord.')
    fireEvent.change(screen.getByLabelText('E-post'), { target: { value: email } })
    fireEvent.click(screen.getByRole('button', { name: 'Logg inn' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Feil e-post eller passord.')

    fireEvent.change(screen.getByLabelText('Passord'), { target: { value: password } })
    fireEvent.click(screen.getByRole('button', { name: 'Logg inn' }))
    expect(await screen.findByRole('button', { name: 'Start' })).toBeEnabled()
  })

  it("switches the account's language and offers only the sign-in form after signing out", async () => {
    const server = stubServer()
    window.history.replaceState(null, '', '#/settings')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Norsk' }))
    expect(await screen.findByRole('heading', { name: 'Innstillinger' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Bøker' })).toBeInTheDocument()
    await waitFor(() => expect(document.documentElement.lang).toBe('nb'))
    expect(server.language).toBe('nb')

    server.trouble = 'offline'
    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Kunne ikke lagre språkvalget. Prøv igjen.',
    )
    expect(screen.getByRole('heading', { name: 'Innstillinger' })).toBeInTheDocument()

    server.trouble = null
    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Skip to content' }))
    expect(screen.getByRole('main')).toHaveFocus()
    expect(window.location.hash).toBe('#/settings')

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
  })

  it.each([
    ['settings', 'Norsk'],
    ['settings', 'Download export'],
    ['books', 'Find cover: Månebok'],
  ])('asks for the password when the session has ended: %s, %s', async (page, button) => {
    const server = stubServer()
    window.history.replaceState(null, '', `#/${page}`)
    render(<App />)
    const found = await screen.findByRole('button', { name: button })
    server.signedIn = false
    fireEvent.click(found)
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your session ended. Sign in again.')
  })

  it('never hands what waits on this device to another account', async () => {
    const page = {
      requestId: 'a'.repeat(32),
      bookId: 1,
      activityDate: '2026-12-20',
      pages: 1,
      activeSeconds: 100,
    }
    // From before there were accounts: it belongs to the first one.
    writeStored('reading', { clock: { phase: 'idle' }, bookId: null, waiting: [page] })
    writeStored('book', { bookId: 1, after: null })
    const server = stubServer()
    server.trouble = 'refuses-readings'
    const first = render(<App />)
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(readStored('reading')).toHaveProperty('waiting', [page])
    expect(readStored('book')).not.toBeNull()
    first.unmount()

    server.trouble = null
    server.account.id = 2
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(JSON.stringify(readStored('reading'))).not.toContain(page.requestId)
    expect(readStored('book')).toBeNull()
    expect(server.readings).toEqual([])
  })

  it('clears what another window wrote after signing out, even for the first account', async () => {
    stubServer()
    writeStored('account', 0)
    writeStored('book', { bookId: 1, after: null })
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(readStored('book')).toBeNull()
  })

  it('follows when another window signs in as somebody else or signs out', async () => {
    const otherWindow = (change: () => void) => {
      act(() => {
        change()
        window.dispatchEvent(new StorageEvent('storage', { key: 'skill-trail.account' }))
      })
    }
    const server = stubServer()
    render(<App />)
    expect(await screen.findByRole('button', { name: 'For grown-ups' })).toBeInTheDocument()

    otherWindow(() => {
      server.account.id = 2
      server.language = 'nb'
      writeStored('account', 2)
    })
    expect(await screen.findByRole('button', { name: 'For voksne' })).toBeInTheDocument()

    otherWindow(() => {
      server.signedIn = false
      writeStored('account', 0)
    })
    expect(await screen.findByLabelText('E-post')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
  })

  it('keeps the reading screen when the refresh at midnight fails', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T22:59:45Z'))
    const server = stubServer()
    render(<App />)
    await act(() => vi.advanceTimersByTimeAsync(50))
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))

    server.trouble = 'offline'
    await act(() => vi.advanceTimersByTimeAsync(30_000))
    expect(screen.getByRole('button', { name: 'Page done' })).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('0:30')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
