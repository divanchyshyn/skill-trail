import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from './App'
<<<<<<< HEAD
import { stubServer } from './test/stubServer'
=======
import { FakeServer } from './test/fakeServer'
>>>>>>> origin/main

vi.mock('./dive', () => import('./test/fakeDive'))

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Skill Trail application', () => {
  it('shows only a translated password gate when signed out', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(
          { error: { code: 'unauthorized', message: 'Sign in to continue.' } },
          401,
        ),
      ),
    )

    render(<App />)

    expect(
      await screen.findByRole('heading', { name: 'Velkommen tilbake' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByText('Voksen')).not.toBeInTheDocument()
    expect(screen.queryByText('Barn')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Passord')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Logg inn' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Framgang i lesing' })).not.toBeInTheDocument()
    expect(screen.queryByText('Månebok')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /opprett|create account/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(
      screen.getByRole('heading', { name: 'Welcome back' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })

  it('opens the dive with only a password', async () => {
<<<<<<< HEAD
    const server = stubServer()
=======
    const server = new FakeServer()
>>>>>>> origin/main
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
<<<<<<< HEAD
    const server = stubServer()
=======
    const server = new FakeServer()
>>>>>>> origin/main
    window.history.replaceState(null, '', '#/progress')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Reading progress' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Norsk' }))
    expect(await screen.findByRole('heading', { name: 'Framgang i lesing' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Bøker' })).toBeInTheDocument()
    await waitFor(() => expect(document.documentElement.lang).toBe('nb'))
    expect(server.language).toBe('nb')

    server.trouble = 'offline'
    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Kunne ikke lagre språkvalget. Prøv igjen.',
    )
    expect(screen.getByRole('heading', { name: 'Framgang i lesing' })).toBeInTheDocument()

    server.trouble = null
    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(await screen.findByRole('heading', { name: 'Reading progress' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Skip to content' }))
    expect(screen.getByText('Reading progress').closest('main')).toHaveFocus()
    expect(window.location.hash).toBe('#/progress')

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
  })

  it('keeps the reading screen when the refresh at midnight fails', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T22:59:45Z'))
<<<<<<< HEAD
    const server = stubServer()
=======
    const server = new FakeServer()
>>>>>>> origin/main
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
