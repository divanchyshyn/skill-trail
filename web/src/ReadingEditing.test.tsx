import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, api } from './api'
import { HistoryPage } from './components/HistoryPage'
import { newBook } from './demo/fakeServer'
import { copyFor } from './i18n'
import { PLAIN_SUBMARINE, type Progress, type Reading } from './types'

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
  submarine: PLAIN_SUBMARINE,
}

/** Opens the reading at this place on the way down, or the newest one. */
function openReading(index = -1) {
  const row = screen.getAllByRole('button', { name: /per page$/ }).at(index)
  if (!row) throw new Error('No such reading')
  fireEvent.click(row)
}

function renderHistory(readings: Reading[] = progress.readings) {
  const onRefresh = vi.fn(async () => undefined)
  const props = {
    readings,
    books: [newBook(1, 'Månebok')],
    today: '2026-12-21',
    copy: copyFor('en'),
    language: 'en' as const,
    onRefresh,
    onUnauthorized: vi.fn(),
  }
  const view = render(<HistoryPage {...props} />)
  return {
    props,
    onRefresh,
    rerender: (nextReadings: Reading[]) =>
      view.rerender(<HistoryPage {...props} readings={nextReadings} />),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the way down', () => {
  it('shows each reading at the depth it reached, the newest last', () => {
    renderHistory()
    expect(screen.getAllByRole('button').map((row) => row.textContent)).toEqual([
      '10 m Månebok 1 page 10:00 per page',
      '30 m Månebok 2 pages 4:00 per page',
    ])
    expect(screen.getAllByRole('heading', { level: 2 }).map((day) => day.textContent)).toEqual([
      'Sunday, December 20',
      'Monday, December 21',
    ])
  })

  it('names the year of a day in another year', () => {
    renderHistory([{ ...progress.readings[0], activityDate: '2025-12-20' }])
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Saturday, December 20, 2025')
  })
})

describe('editing recorded readings', () => {
  it('prefills an edit and saves exactly the changed fields', async () => {
    const updateReading = vi
      .spyOn(api, 'updateReading')
      .mockResolvedValue(progress.readings[1])
    const { onRefresh } = renderHistory()
    openReading()

    expect(screen.getByRole('heading', { name: 'Edit reading' })).toBeInTheDocument()
    expect(screen.getByLabelText('Book')).toHaveValue('1')
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-21')
    expect(screen.getByLabelText('Whole pages')).toHaveValue(2)
    expect(screen.getByLabelText('Minutes')).toHaveValue(8)
    expect(screen.getByLabelText('Seconds')).toHaveValue(0)

    fireEvent.change(screen.getByLabelText('Whole pages'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(updateReading).toHaveBeenCalledWith(2, {
        bookId: 1,
        activityDate: '2026-12-21',
        pages: 3,
        activeSeconds: 480,
      }),
    )
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Reading updated.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Edit reading' })).not.toBeInTheDocument()
  })

  it('explains a refused change in its own words and keeps the editor open', async () => {
    const fromServer = 'Pages must be a positive whole number.'
    vi.spyOn(api, 'updateReading').mockRejectedValue(
      new ApiError(422, 'validation_error', fromServer),
    )
    renderHistory()
    openReading()
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not save the reading. Try again.',
    )
    expect(screen.queryByText(fromServer)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Edit reading' })).toBeInTheDocument()
  })

  it('refreshes and closes the editor when the reading no longer exists', async () => {
    vi.spyOn(api, 'updateReading').mockRejectedValue(
      new ApiError(404, 'reading_not_found', 'That reading was not found.'),
    )
    const { onRefresh } = renderHistory()
    openReading()
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(
      await screen.findByText('That reading is no longer available. The list has been refreshed.'),
    ).toHaveAttribute('role', 'alert')
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('heading', { name: 'Edit reading' })).not.toBeInTheDocument()
  })

  it('asks before deleting and keeps the reading when the confirmation is cancelled', () => {
    const deleteReading = vi.spyOn(api, 'deleteReading')
    renderHistory()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)

    openReading()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    expect(confirm).toHaveBeenCalledWith(
      'Delete this reading? It will disappear from progress and totals. A database administrator can restore it.',
    )
    expect(deleteReading).not.toHaveBeenCalled()
  })

  it('deletes after confirmation, refreshes, and reports a failure', async () => {
    const deleteReading = vi.spyOn(api, 'deleteReading').mockResolvedValue(undefined)
    const { onRefresh } = renderHistory()
    vi.spyOn(window, 'confirm').mockReturnValue(true)

    openReading()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(deleteReading).toHaveBeenCalledWith(2))
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Reading deleted.')).toBeInTheDocument()

    deleteReading.mockRejectedValueOnce(new Error('offline'))
    openReading()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Could not delete the reading. Try again.')).toHaveAttribute(
      'role',
      'alert',
    )
  })

  it('keeps the delete success message after the last reading is removed', async () => {
    vi.spyOn(api, 'deleteReading').mockResolvedValue(undefined)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { rerender } = renderHistory([progress.readings[1]])

    openReading()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Reading deleted.')).toHaveAttribute('role', 'status')
    rerender([])

    expect(screen.getByText('Reading deleted.')).toBeInTheDocument()
  })

  it('keeps a missing-reading alert after a stale last row empties the list', async () => {
    vi.spyOn(api, 'deleteReading').mockRejectedValue(
      new ApiError(404, 'reading_not_found', 'That reading was not found.'),
    )
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { rerender } = renderHistory([progress.readings[1]])

    openReading()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(
      await screen.findByText('That reading is no longer available. The list has been refreshed.'),
    ).toHaveAttribute('role', 'alert')
    rerender([])

    expect(
      screen.getByText('That reading is no longer available. The list has been refreshed.'),
    ).toBeInTheDocument()
  })

  it('does not leave the remaining rows locked when the edited reading disappears', () => {
    const { rerender } = renderHistory()
    openReading()
    expect(screen.getByRole('heading', { name: 'Edit reading' })).toBeInTheDocument()

    rerender([progress.readings[0]])

    expect(screen.queryByRole('heading', { name: 'Edit reading' })).not.toBeInTheDocument()
    openReading()
    expect(screen.getByLabelText('Minutes')).toHaveValue(10)
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled()
  })
})
