import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import type { Progress, Session } from './types'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const session: Session = { language: 'en' }
const progress: Progress = {
  today: '2026-12-21',
  summary: {
    totalSeconds: 18 * 60,
    totalPages: 3,
    secondsPerPage: 6 * 60,
    currentStreakDays: 2,
    finishedBooks: 0,
  },
  readings: [
    {
      id: 1,
      bookId: 1,
      bookTitle: 'Månebok',
      activityDate: '2026-12-20',
      pages: 1,
      activeSeconds: 10 * 60,
      secondsPerPage: 10 * 60,
    },
    {
      id: 2,
      bookId: 1,
      bookTitle: 'Månebok',
      activityDate: '2026-12-21',
      pages: 2,
      activeSeconds: 8 * 60,
      secondsPerPage: 4 * 60,
    },
  ],
}
const books = [{ id: 1, title: 'Månebok', finishedOn: null }]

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

  it('signs in with only a password and opens the full workspace', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      if (url === '/api/auth/session') {
        return jsonResponse(
          { error: { code: 'unauthorized', message: 'Sign in to continue.' } },
          401,
        )
      }
      if (url === '/api/auth/login' && method === 'POST') {
        expect(JSON.parse(String(init?.body))).toEqual({ password: 'the shared password' })
        return jsonResponse(session)
      }
      if (url === '/api/progress') return jsonResponse(progress)
      if (url === '/api/books') return jsonResponse(books)
      throw new Error(`Unexpected request ${method} ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<App />)
    await screen.findByRole('heading', { name: 'Velkommen tilbake' })
    fireEvent.change(screen.getByLabelText('Passord'), {
      target: { value: 'the shared password' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Logg inn' }))

    expect(
      await screen.findByRole('heading', { name: 'Record a reading' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled()
    expect(screen.queryByRole('heading', { name: 'Who is signing in?' })).not.toBeInTheDocument()
  })

  it('switches the one saved app language and offers only a password after signing out', async () => {
    let failLanguage = false
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/auth/session') return jsonResponse(session)
      if (url === '/api/settings/language' && init?.method === 'PATCH') {
        if (failLanguage) {
          return jsonResponse({ error: { code: 'request_failed', message: 'failed' } }, 500)
        }
        const next = JSON.parse(String(init.body)) as { language: 'nb' | 'en' }
        return jsonResponse({ language: next.language })
      }
      if (url === '/api/auth/logout' && init?.method === 'POST') {
        return new Response(null, { status: 204 })
      }
      if (url === '/api/progress') {
        return jsonResponse({
          today: '2026-12-21',
          summary: {
            totalSeconds: 0,
            totalPages: 0,
            secondsPerPage: null,
            currentStreakDays: 0,
    finishedBooks: 0,
          },
          readings: [],
        })
      }
      if (url === '/api/books') return jsonResponse([])
      throw new Error(`Unexpected request ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Record a reading' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Books' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Use the stopwatch' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'English' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Norsk' }))

    expect(await screen.findByRole('heading', { name: 'Registrer en lesing' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Bruk stoppeklokke' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Bøker' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Record a reading' })).not.toBeInTheDocument()
    await waitFor(() => expect(document.documentElement.lang).toBe('nb'))
    const patchCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url) === '/api/settings/language' && init?.method === 'PATCH',
    )
    expect(patchCall).toBeDefined()
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({ language: 'nb' })

    failLanguage = true
    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Kunne ikke lagre språkvalget. Prøv igjen.',
    )
    expect(screen.getByRole('heading', { name: 'Registrer en lesing' })).toBeInTheDocument()

    failLanguage = false
    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(await screen.findByRole('heading', { name: 'Record a reading' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Progress' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Reading progress' }),
    ).toHaveFocus()
    fireEvent.click(screen.getByRole('link', { name: 'Skip to content' }))
    expect(screen.getByRole('main')).toHaveFocus()
    expect(window.location.hash).toBe('#/progress')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Reading progress' }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
  })

  it('keeps the active stopwatch on screen when the midnight refresh fails', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T22:59:45Z'))
    let failRefresh = false
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url === '/api/auth/session') return jsonResponse(session)
        if (url === '/api/progress') {
          if (failRefresh) throw new Error('offline')
          return jsonResponse({
            today: '2026-12-21',
            summary: {
              totalSeconds: 0,
              totalPages: 0,
              secondsPerPage: null,
              currentStreakDays: 0,
    finishedBooks: 0,
            },
            readings: [],
          })
        }
        if (url === '/api/books') {
          if (failRefresh) throw new Error('offline')
          return jsonResponse([{ id: 1, title: 'Månebok', finishedOn: null }])
        }
        throw new Error(`Unexpected request ${url}`)
      }),
    )

    render(<App />)
    await act(async () => {
      for (let turn = 0; turn < 8; turn += 1) await Promise.resolve()
    })
    expect(screen.getByRole('heading', { name: 'Record a reading' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    failRefresh = true
    vi.setSystemTime(new Date('2026-12-22T00:00:20Z'))
    await act(async () => {
      vi.advanceTimersByTime(30_000)
      for (let turn = 0; turn < 8; turn += 1) await Promise.resolve()
    })

    expect(screen.getByRole('heading', { name: 'Record a reading' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load Skill Trail')
  })
})
