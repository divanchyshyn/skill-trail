import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { stubServer } from './test/stubServer'

vi.mock('./dive', () => import('./test/fakeDive'))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Skill Trail application', () => {
  it('shows only the password gate when signed out, in either language', async () => {
    stubServer().signedIn = false
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Velkommen tilbake' })).toBeInTheDocument()
    expect(screen.getByLabelText('Passord')).toBeInTheDocument()
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Norsk',
      'English',
      'Logg inn',
    ])

    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
  })

  it('opens the dive with only a password', async () => {
    const server = stubServer()
    server.signedIn = false
    render(<App />)
    await screen.findByRole('heading', { name: 'Velkommen tilbake' })

    fireEvent.change(screen.getByLabelText('Passord'), { target: { value: 'something else' } })
    fireEvent.click(screen.getByRole('button', { name: 'Logg inn' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Passordet stemte ikke.')

    fireEvent.change(screen.getByLabelText('Passord'), {
      target: { value: 'the shared password' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Logg inn' }))
    expect(await screen.findByRole('button', { name: 'Start' })).toBeEnabled()
  })

  it('switches the one saved app language and offers only a password after signing out', async () => {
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
