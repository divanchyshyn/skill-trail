import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, api } from './api'
import { AdultWorkspace } from './components/AdultWorkspace'
import { copyFor } from './i18n'
import type { Progress } from './types'

const emptyProgress: Progress = {
  today: '2026-12-21',
  summary: {
    totalSeconds: 0,
    totalPages: 0,
    secondsPerPage: null,
    currentStreakDays: 0,
  },
  readings: [],
}

function renderWorkspace() {
  const onRefresh = vi.fn(async () => undefined)
  render(
    <AdultWorkspace
      copy={copyFor('en')}
      progress={emptyProgress}
      books={[{ id: 1, title: 'Månebok' }]}
      today="2026-12-21"
      onRefresh={onRefresh}
      onUnauthorized={vi.fn()}
      onStopwatchActiveChange={vi.fn()}
    />,
  )
  return { onRefresh }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('correcting a book title', () => {
  it('edits the title from the book list and refreshes after saving', async () => {
    const renameBook = vi
      .spyOn(api, 'renameBook')
      .mockResolvedValue({ id: 1, title: 'Måneboka' })
    const { onRefresh } = renderWorkspace()
    const bookList = screen.getByRole('list', { name: 'Book list' })

    fireEvent.click(within(bookList).getByRole('button', { name: 'Edit title' }))
    const input = screen.getByLabelText('New book title')
    expect(input).toHaveValue('Månebok')
    expect(input).toHaveFocus()

    fireEvent.change(input, { target: { value: '  Måneboka  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save title' }))

    await waitFor(() => expect(renameBook).toHaveBeenCalledWith(1, 'Måneboka'))
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Book title updated.')).toBeInTheDocument()
    expect(screen.queryByLabelText('New book title')).not.toBeInTheDocument()
  })

  it('shows a duplicate-title error and keeps the editor open', async () => {
    vi.spyOn(api, 'renameBook').mockRejectedValue(
      new ApiError(409, 'book_exists', 'A book with that title already exists.'),
    )
    renderWorkspace()

    fireEvent.click(screen.getByRole('button', { name: 'Edit title' }))
    fireEvent.change(screen.getByLabelText('New book title'), {
      target: { value: 'Nattboken' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save title' }))

    expect(
      await screen.findByText(
        'A book with that title already exists. Choose it in the list instead.',
      ),
    ).toHaveAttribute('role', 'alert')
    expect(screen.getByLabelText('New book title')).toHaveValue('Nattboken')
  })

  it('rejects an empty title before making a request', () => {
    const renameBook = vi.spyOn(api, 'renameBook')
    renderWorkspace()

    fireEvent.click(screen.getByRole('button', { name: 'Edit title' }))
    fireEvent.change(screen.getByLabelText('New book title'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save title' }))

    expect(screen.getByText('Enter a book title.')).toHaveAttribute('role', 'alert')
    expect(renameBook).not.toHaveBeenCalled()
  })
})
