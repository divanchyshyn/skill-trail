import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from './api'
import { ProgressView, type ReadingEditing } from './components/ProgressView'
import { copyFor } from './i18n'
import type { Progress } from './types'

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

function editing(overrides: Partial<ReadingEditing> = {}): ReadingEditing {
  return {
    books: [{ id: 1, title: 'Månebok' }],
    today: '2026-12-21',
    updateReading: vi.fn(async () => undefined),
    deleteReading: vi.fn(async () => undefined),
    refresh: vi.fn(async () => undefined),
    onUnauthorized: vi.fn(),
    ...overrides,
  }
}

function renderAdult(actions = editing()) {
  const view = render(
    <ProgressView
      progress={progress}
      language="en"
      copy={copyFor('en')}
      variant="adult"
      editing={actions}
    />,
  )
  return {
    actions,
    rerender: (nextProgress: Progress) =>
      view.rerender(
        <ProgressView
          progress={nextProgress}
          language="en"
          copy={copyFor('en')}
          variant="adult"
          editing={actions}
        />,
      ),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('editing recorded readings', () => {
  it('prefills an adult edit and saves exactly the changed fields', async () => {
    const { actions } = renderAdult()
    const latest = screen.getAllByRole('listitem')[0]

    fireEvent.click(within(latest).getByRole('button', { name: 'Edit' }))

    expect(screen.getByRole('heading', { name: 'Edit reading' })).toBeInTheDocument()
    expect(screen.getByLabelText('Book')).toHaveValue('1')
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-21')
    expect(screen.getByLabelText('Whole pages')).toHaveValue(2)
    expect(screen.getByLabelText('Minutes')).toHaveValue(8)
    expect(screen.getByLabelText('Seconds')).toHaveValue(0)

    fireEvent.change(screen.getByLabelText('Whole pages'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(actions.updateReading).toHaveBeenCalledWith(2, {
        bookId: 1,
        activityDate: '2026-12-21',
        pages: 3,
        activeSeconds: 480,
      }),
    )
    expect(actions.refresh).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Reading updated.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Edit reading' })).not.toBeInTheDocument()
  })

  it('refreshes and closes the editor when the reading no longer exists', async () => {
    const updateReading = vi.fn(async () => {
      throw new ApiError(404, 'reading_not_found', 'That reading was not found.')
    })
    const { actions } = renderAdult(editing({ updateReading }))
    fireEvent.click(within(screen.getAllByRole('listitem')[0]).getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(
      await screen.findByText('That reading is no longer available. The list has been refreshed.'),
    ).toHaveAttribute('role', 'alert')
    expect(actions.refresh).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('heading', { name: 'Edit reading' })).not.toBeInTheDocument()
  })

  it('asks before deleting and keeps the reading when the confirmation is cancelled', async () => {
    const { actions } = renderAdult()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const latest = screen.getAllByRole('listitem')[0]

    fireEvent.click(within(latest).getByRole('button', { name: 'Delete' }))

    expect(confirm).toHaveBeenCalledWith(
      'Delete this reading? It will disappear from progress and totals. A database administrator can restore it.',
    )
    expect(actions.deleteReading).not.toHaveBeenCalled()
    expect(actions.refresh).not.toHaveBeenCalled()
  })

  it('deletes after confirmation, refreshes, and reports a failure', async () => {
    const deleteReading = vi.fn(async () => undefined)
    const { actions } = renderAdult(editing({ deleteReading }))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const latest = screen.getAllByRole('listitem')[0]

    fireEvent.click(within(latest).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(deleteReading).toHaveBeenCalledWith(2))
    expect(actions.refresh).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Reading deleted.')).toBeInTheDocument()

    deleteReading.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(within(screen.getAllByRole('listitem')[0]).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Could not delete the reading. Try again.')).toHaveAttribute(
      'role',
      'alert',
    )
  })

  it('does not show editing controls to the child', () => {
    render(
      <ProgressView
        progress={progress}
        language="nb"
        copy={copyFor('nb')}
        variant="child"
      />,
    )

    expect(screen.queryByRole('button', { name: 'Endre' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Slett' })).not.toBeInTheDocument()
  })

  it('does not leave the remaining rows locked when the edited reading disappears', () => {
    const { rerender } = renderAdult()
    fireEvent.click(within(screen.getAllByRole('listitem')[0]).getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('heading', { name: 'Edit reading' })).toBeInTheDocument()

    rerender({ ...progress, readings: [progress.readings[0]] })

    expect(screen.queryByRole('heading', { name: 'Edit reading' })).not.toBeInTheDocument()
    const remainingEdit = screen.getByRole('button', { name: 'Edit' })
    expect(remainingEdit).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled()
  })
})
