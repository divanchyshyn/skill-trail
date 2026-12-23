import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Workspace } from './components/Workspace'
import { copyFor } from './i18n'
import type { Book, Language, Progress, Reading } from './types'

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

function renderWorkspace(
  progress: Progress,
  books: Book[] = [{ id: 1, title: 'Månebok', finishedOn: null }],
  language: Language = 'en',
) {
  render(
    <Workspace
      copy={copyFor(language)}
      language={language}
      progress={progress}
      books={books}
      today="2026-12-21"
      onRefresh={vi.fn(async () => undefined)}
      onUnauthorized={vi.fn()}
      onStopwatchActiveChange={vi.fn()}
    />,
  )
}

function navLink(name: string): HTMLElement {
  return within(screen.getByRole('navigation')).getByRole('link', { name })
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('workspace page navigation', () => {
  it('switches focused pages, updates the hash and marks the current menu item', async () => {
    renderWorkspace(progressWith([]))

    expect(
      screen.getByRole('heading', { level: 1, name: 'Record a reading' }),
    ).toBeInTheDocument()
    expect(navLink('Record')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { name: 'Use the stopwatch' })).toBeInTheDocument()

    fireEvent.click(navLink('Progress'))

    const progressHeading = screen.getByRole('heading', {
      level: 1,
      name: 'Reading progress',
    })
    expect(progressHeading).toHaveFocus()
    expect(navLink('Progress')).toHaveAttribute('aria-current', 'page')
    expect(navLink('Record')).not.toHaveAttribute('aria-current')
    expect(window.location.hash).toBe('#/progress')
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download export' })).not.toBeInTheDocument()

    act(() => {
      window.history.replaceState(null, '', '#main')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(
      screen.getByRole('heading', { level: 1, name: 'Reading progress' }),
    ).toBeInTheDocument()

    act(() => {
      window.history.replaceState(null, '', '#/history')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(
      screen.getByRole('heading', { level: 1, name: 'Reading history' }),
    ).toHaveFocus()
    expect(screen.queryByRole('heading', { name: 'Time per page over time' })).not.toBeInTheDocument()
  })

  it('shows Record for an unknown route and requires no server change to reload a section', () => {
    window.history.replaceState(null, '', '#/not-a-page')
    renderWorkspace(progressWith([]))

    expect(
      screen.getByRole('heading', { level: 1, name: 'Record a reading' }),
    ).toBeInTheDocument()
  })
})

describe('the stopwatch across pages', () => {
  it('keeps counting and keeps an unfinished confirmation draft', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T12:00:00Z'))
    renderWorkspace(progressWith([]))

    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    act(() => {
      vi.advanceTimersByTime(2_500)
    })
    fireEvent.click(navLink('Progress'))

    let dock = screen.getByText('Stopwatch running').closest('.stopwatch-dock')
    expect(dock).not.toBeNull()
    expect(within(dock as HTMLElement).getByText('0:02')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(3_000)
    })
    expect(within(dock as HTMLElement).getByText('0:05')).toBeInTheDocument()

    fireEvent.click(within(dock as HTMLElement).getByRole('link', { name: 'Return to stopwatch' }))
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('0:05')

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    fireEvent.click(navLink('History'))
    dock = screen.getByText('Stopwatch paused').closest('.stopwatch-dock')
    expect(within(dock as HTMLElement).getByText('0:05')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(4_000)
    })
    expect(within(dock as HTMLElement).getByText('0:05')).toBeInTheDocument()

    fireEvent.click(navLink('Record'))
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    fireEvent.change(screen.getByLabelText('Whole pages'), { target: { value: '4' } })
    fireEvent.click(navLink('Progress'))

    dock = screen.getByText('Reading waiting to be saved').closest('.stopwatch-dock')
    expect(dock).not.toBeNull()
    fireEvent.click(navLink('Record'))
    expect(screen.getByLabelText('Whole pages')).toHaveValue(4)
    expect(screen.getByRole('heading', { name: 'Check the reading before saving' })).toBeInTheDocument()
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
    fireEvent.click(navLink('History'))
    expect(screen.getByText('1 reading')).toBeInTheDocument()
  })

  it('uses the Norwegian singular reading count', () => {
    renderWorkspace(progressWith([makeReading(1, '2026-12-21')]), undefined, 'nb')
    fireEvent.click(navLink('Framgang'))
    expect(screen.getByText('1 lesing')).toBeInTheDocument()
    fireEvent.click(navLink('Historikk'))
    expect(screen.getByText('1 lesing')).toBeInTheDocument()
  })

  it('pages the chart and History independently and resets the chart page on a period change', () => {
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
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument()
    expect(document.querySelectorAll('.reading-row')).toHaveLength(20)
    fireEvent.click(screen.getByRole('button', { name: 'Older' }))
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()
    expect(document.querySelectorAll('.reading-row')).toHaveLength(5)
    expect(screen.getByRole('button', { name: 'Older' })).toBeDisabled()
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
