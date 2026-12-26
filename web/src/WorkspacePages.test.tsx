import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderGrownUps } from './test/renderWorkspace'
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
    bookTitle: 'Månebok',
    activityDate,
    pages: 1,
    activeSeconds: 60 * id,
    secondsPerPage: 60 * id,
  }
}

function progressWith(readings: Reading[], finishedBooks = 0): Progress {
  return {
    today: '2026-12-21',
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

const renderWorkspace = (progress: Progress, language: Language = 'en') =>
  renderGrownUps({ progress, language })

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

describe('navigation for many readings', () => {
  it('shows finished books even when there are no readings', () => {
    renderWorkspace(progressWith([], 2))
    fireEvent.click(navLink('Progress'))
    expect(screen.getByText('Books finished').closest('.stat-card')).toHaveTextContent('2')
  })

  it('keeps the all-time finished-book count across chart periods', () => {
    renderWorkspace(progressWith([makeReading(1, '2024-01-01')], 3))
    fireEvent.click(navLink('Progress'))
    expect(screen.getByText('Books finished').closest('.stat-card')).toHaveTextContent('3')
    fireEvent.click(screen.getByRole('button', { name: '30 days' }))
    expect(screen.getByText('No readings in this period.')).toBeInTheDocument()
    expect(screen.getByText('Books finished').closest('.stat-card')).toHaveTextContent('3')
  })

  it('uses singular reading counts in both languages', () => {
    renderWorkspace(progressWith([makeReading(1, '2026-12-21')]))
    fireEvent.click(navLink('Progress'))
    expect(screen.getByText('1 reading')).toBeInTheDocument()
  })

  it('uses the Norwegian singular reading count', () => {
    renderWorkspace(progressWith([makeReading(1, '2026-12-21')]), 'nb')
    fireEvent.click(navLink('Framgang'))
    expect(screen.getByText('1 lesing')).toBeInTheDocument()
  })

  it('pages the chart, starts over on a period change, and shows all of History at once', () => {
    const readings = Array.from({ length: 25 }, (_, index) =>
      makeReading(index + 1, shiftDate('2026-12-21', index - 24)),
    )
    renderWorkspace(progressWith(readings))

    fireEvent.click(navLink('Progress'))
    expect(screen.getByText('25 readings')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument()
    expect(document.querySelectorAll('.chart-point')).toHaveLength(12)

    fireEvent.click(screen.getByRole('button', { name: 'Older' }))
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument()
    expect(document.querySelectorAll('.chart-point')).toHaveLength(12)
    fireEvent.click(screen.getByRole('button', { name: 'Older' }))
    expect(screen.getByText('Page 3 of 3')).toBeInTheDocument()
    expect(document.querySelectorAll('.chart-point')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Older' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: '30 days' }))
    expect(screen.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument()

    fireEvent.click(navLink('History'))
    expect(document.querySelectorAll('.reading-row')).toHaveLength(25)
  })

  it('shows an empty period without changing the all-time summary and can return to all dates', () => {
    const readings = [makeReading(1, '2024-01-01')]
    renderWorkspace(progressWith(readings))
    fireEvent.click(navLink('Progress'))
    fireEvent.click(screen.getByRole('button', { name: '30 days' }))

    expect(screen.getByText('No readings in this period.')).toBeInTheDocument()
    expect(screen.getByText('Time spent reading').parentElement).toHaveTextContent('1:00')
    fireEvent.click(screen.getByRole('button', { name: 'Show all dates' }))
    expect(document.querySelectorAll('.chart-point')).toHaveLength(1)
  })
})
