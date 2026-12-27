import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { newBook } from './demo/fakeServer'
import { noProgress, renderGrownUps } from './test/renderWorkspace'
import type { Language, Progress, Reading } from './types'

vi.mock('./dive', () => import('./test/fakeDive'))

function shiftDate(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function makeReading(id: number, activityDate: string): Reading {
  return {
    id,
    bookId: 1,
    activityDate,
    pages: 1,
    activeSeconds: 60 * id,
    secondsPerPage: 60 * id,
  }
}

function progressWith(readings: Reading[], finishedBooks = 0): Progress {
  return {
    ...noProgress,
    summary: {
      totalSeconds: readings.reduce((total, reading) => total + reading.activeSeconds, 0),
      totalPages: readings.length,
      secondsPerPage: 60,
      currentStreakDays: 0,
      finishedBooks,
    },
    readings,
  }
}

const books = [newBook(1, 'Månebok'), newBook(2, 'Broer')]

const renderWorkspace = (progress: Progress, language: Language = 'en') =>
  renderGrownUps({ progress, books, language })

function navLink(name: string): HTMLElement {
  return within(screen.getByRole('navigation')).getByRole('link', { name })
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('moving between pages', () => {
  it('switches focused pages, updates the address and marks the current menu item', () => {
    renderWorkspace(progressWith([]))
    expect(screen.getByRole('heading', { level: 1, name: 'History' })).toBeInTheDocument()
    expect(navLink('History')).toHaveAttribute('aria-current', 'page')

    fireEvent.click(navLink('Progress'))
    expect(screen.getByRole('heading', { level: 1, name: 'Progress' })).toHaveFocus()
    expect(navLink('Progress')).toHaveAttribute('aria-current', 'page')
    expect(navLink('History')).not.toHaveAttribute('aria-current')
    expect(window.location.hash).toBe('#/progress')
    expect(screen.queryByRole('button', { name: 'Download export' })).not.toBeInTheDocument()

    act(() => {
      window.history.replaceState(null, '', '#main')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(screen.getByRole('heading', { level: 1, name: 'Progress' })).toBeInTheDocument()

    act(() => {
      window.history.replaceState(null, '', '#/history')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.getByRole('heading', { level: 1, name: 'History' })).toHaveFocus()
  })

  it('opens History at its end, where the boat is', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(4000)
    renderWorkspace(progressWith([makeReading(1, '2026-12-21')]))
    expect(scrollTo).toHaveBeenLastCalledWith(0, 4000)
    fireEvent.click(navLink('Books'))
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0)
  })

  it('goes back from the notebook to History', () => {
    renderGrownUps({ address: '#/notebook' })
    fireEvent.click(screen.getByRole('button', { name: 'History' }))
    expect(screen.getByRole('heading', { level: 1, name: 'History' })).toHaveFocus()
  })

  it('goes between the dive and the grown-up area', () => {
    renderWorkspace(progressWith([]))
    fireEvent.click(screen.getByRole('button', { name: /To the dive/ }))
    expect(screen.getByRole('heading', { level: 1, name: /Depth/ })).toHaveFocus()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(window.location.hash).toBe('#/')
    fireEvent.click(screen.getByRole('button', { name: 'For grown-ups' }))
    expect(screen.getByRole('heading', { level: 1, name: 'History' })).toHaveFocus()
  })

  it.each(['', '#/', '#/not-a-page', '#/read'])('opens the dive for the address "%s"', (address) => {
    renderGrownUps({ address })
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})

const number = (label: string) => screen.getByText(label).nextElementSibling?.textContent

describe('the numbers', () => {
  it('shows the totals, also without readings', () => {
    renderWorkspace(progressWith([], 2))
    fireEvent.click(navLink('Progress'))
    expect(number('Books finished')).toBe('2')
    expect(number('Days in a row')).toBe('0')
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('draws each book by itself, the one read last first', () => {
    const readings = Array.from({ length: 8 }, (_, index) => ({
      ...makeReading(index + 1, shiftDate('2026-12-21', index - 7)),
      ...(index > 5 ? { bookId: 2 } : {}),
    }))
    renderWorkspace(progressWith(readings))
    fireEvent.click(navLink('Progress'))
    expect(number('Time spent reading')).toBe('36 min')
    const charts = screen.getAllByRole('img')
    expect(charts.map((chart) => chart.getAttribute('aria-label'))).toEqual([
      'Time per page: Broer',
      'Time per page: Månebok',
    ])
    expect(charts.map((chart) => chart.querySelectorAll('.pace-dot').length)).toEqual([2, 6])
    // Two readings do not make a direction.
    expect(charts.map((chart) => chart.querySelectorAll('.pace-trend').length)).toEqual([0, 1])
  })

  it('names the reading under a finger, and lets go when the mouse leaves', () => {
    renderWorkspace(progressWith([makeReading(3, '2026-12-19'), makeReading(5, '2026-12-21')]))
    fireEvent.click(navLink('Progress'))
    const chart = screen.getByRole('img')
    const panel = chart.closest('section')
    vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 340, 168))
    expect(panel).toHaveTextContent('2 pages · 4:00 per page')
    fireEvent(chart, new MouseEvent('pointerdown', { bubbles: true, clientX: 320 }))
    expect(panel).toHaveTextContent('Dec 21, 2026 · 5:00')
    fireEvent(chart, new MouseEvent('pointermove', { bubbles: true, clientX: 60 }))
    expect(panel).toHaveTextContent('Dec 19, 2026 · 3:00')
  })

  it('shows every reading in History at once', () => {
    renderWorkspace(
      progressWith(
        Array.from({ length: 25 }, (_, index) =>
          makeReading(index + 1, shiftDate('2026-12-21', index - 24)),
        ),
      ),
    )
    expect(document.querySelectorAll('.reading-row')).toHaveLength(25)
  })
})
