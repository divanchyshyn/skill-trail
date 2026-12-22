import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import type { Account, Progress } from './types'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const child: Account = { role: 'child', displayName: 'Lise', language: 'nb' }
const adult: Account = { role: 'adult', displayName: 'Grown-up', language: null }
const progress: Progress = {
  today: '2026-12-21',
  summary: {
    totalSeconds: 18 * 60,
    totalPages: 3,
    secondsPerPage: 6 * 60,
    currentStreakDays: 2,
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
const books = [{ id: 1, title: 'Månebok' }]

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Skill Trail application', () => {
  it('shows only a private, translated gate when signed out', async () => {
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
      await screen.findByRole('heading', { name: 'Hvem vil inn?' }),
    ).toBeInTheDocument()
    expect(document.body).not.toHaveClass('adult-theme')
    expect(screen.queryByRole('heading', { name: 'Framgang i lesing' })).not.toBeInTheDocument()
    expect(screen.queryByText('Månebok')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /opprett|create account/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(
      screen.getByRole('heading', { name: 'Who is signing in?' }),
    ).toBeInTheDocument()
  })

  it('lets the child read progress, switch language and never edit records', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      if (url === '/api/auth/me') return jsonResponse(child)
      if (url === '/api/progress') return jsonResponse(progress)
      if (url === '/api/books') return jsonResponse(books)
      if (url === '/api/me/language' && method === 'PATCH') {
        return jsonResponse({ ...child, language: 'en' })
      }
      throw new Error(`Unexpected request ${method} ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<App />)

    expect(
      await screen.findByRole('heading', { name: 'Hei, Lise' }),
    ).toBeInTheDocument()
    expect(document.body).not.toHaveClass('adult-theme')
    expect(screen.getByText('18:00')).toBeInTheDocument()
    expect(screen.getByText('6:00')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Boktittel')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'English' }))

    expect(await screen.findByRole('heading', { name: 'Hi, Lise' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Reading progress' })).toBeInTheDocument()
    expect(
      screen.getByRole('img', {
        name: 'Time per page for each recorded reading, from earliest to latest.',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Framgang i lesing')).not.toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    const patchCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url) === '/api/me/language' && init?.method === 'PATCH',
    )
    expect(patchCall).toBeDefined()
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({ language: 'en' })
  })

  it('lets the adult switch to Norwegian from the default English workspace', async () => {
    let failLanguage = false
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/auth/me') return jsonResponse(adult)
      if (url === '/api/me/language' && init?.method === 'PATCH') {
        if (failLanguage) {
          return jsonResponse({ error: { code: 'request_failed', message: 'failed' } }, 500)
        }
        const next = JSON.parse(String(init.body)) as { language: 'nb' | 'en' }
        return jsonResponse({ ...adult, language: next.language })
      }
      if (url === '/api/auth/logout' && init?.method === 'POST') {
        return new Response(null, { status: 204 })
      }
      if (url === '/api/child-profile') return jsonResponse({ displayName: 'Lise' })
      if (url === '/api/progress') {
        return jsonResponse({
          today: '2026-12-21',
          summary: {
            totalSeconds: 0,
            totalPages: 0,
            secondsPerPage: null,
            currentStreakDays: 0,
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
    expect(document.body).toHaveClass('adult-theme')
    expect(document.documentElement).toHaveClass('adult-theme')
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
      ([url, init]) => String(url) === '/api/me/language' && init?.method === 'PATCH',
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
    expect(await screen.findByRole('heading', { name: 'Hvem vil inn?' })).toBeInTheDocument()
    expect(document.body).not.toHaveClass('adult-theme')
    expect(document.documentElement).not.toHaveClass('adult-theme')
  })

  it('keeps the active stopwatch on screen when the midnight refresh fails', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T22:59:45Z'))
    let failRefresh = false
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url === '/api/auth/me') return jsonResponse(adult)
        if (url === '/api/child-profile') return jsonResponse({ displayName: 'Lise' })
        if (url === '/api/progress') {
          if (failRefresh) throw new Error('offline')
          return jsonResponse({
            today: '2026-12-21',
            summary: {
              totalSeconds: 0,
              totalPages: 0,
              secondsPerPage: null,
              currentStreakDays: 0,
            },
            readings: [],
          })
        }
        if (url === '/api/books') {
          if (failRefresh) throw new Error('offline')
          return jsonResponse([{ id: 1, title: 'Månebok' }])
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
