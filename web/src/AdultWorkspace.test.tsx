import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  vi.spyOn(api, 'childProfile').mockReturnValue(new Promise(() => undefined))
  const onRefresh = vi.fn(async () => undefined)
  const onUnauthorized = vi.fn()
  render(
    <AdultWorkspace
      copy={copyFor('en')}
      language="en"
      progress={emptyProgress}
      books={[{ id: 1, title: 'Månebok' }]}
      today="2026-12-21"
      onRefresh={onRefresh}
      onUnauthorized={onUnauthorized}
      onStopwatchActiveChange={vi.fn()}
    />,
  )
  return { onRefresh, onUnauthorized }
}

const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  if (originalCreateObjectURL) {
    URL.createObjectURL = originalCreateObjectURL
  } else {
    Reflect.deleteProperty(URL, 'createObjectURL')
  }
  if (originalRevokeObjectURL) {
    URL.revokeObjectURL = originalRevokeObjectURL
  } else {
    Reflect.deleteProperty(URL, 'revokeObjectURL')
  }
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

describe('exporting data', () => {
  it('downloads the returned archive with a predictable filename', async () => {
    vi.useFakeTimers()
    const archive = new Blob(['PK test'], { type: 'application/zip' })
    const downloadExport = vi.spyOn(api, 'downloadExport').mockResolvedValue(archive)
    const createObjectURL = vi.fn(() => 'blob:export')
    const revokeObjectURL = vi.fn()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
    const clicked: { anchor: HTMLAnchorElement | null } = { anchor: null }
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.anchor = this
    })
    renderWorkspace()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Download export' }))
    })

    expect(screen.getByText('Export download started.')).toBeInTheDocument()
    expect(downloadExport).toHaveBeenCalledTimes(1)
    expect(createObjectURL).toHaveBeenCalledWith(archive)
    expect(clicked.anchor).not.toBeNull()
    expect(clicked.anchor?.getAttribute('download')).toBe('skill-trail-export.zip')
    expect(clicked.anchor?.getAttribute('href')).toBe('blob:export')
    expect(revokeObjectURL).not.toHaveBeenCalled()
    expect(document.body.querySelector('a[download]')).not.toBeNull()

    await act(async () => {
      vi.advanceTimersByTime(1000)
    })

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:export')
    expect(document.body.querySelector('a[download]')).toBeNull()
  })

  it('shows export failure and handles an expired session', async () => {
    vi.spyOn(api, 'downloadExport').mockRejectedValueOnce(new Error('offline'))
    const { onUnauthorized } = renderWorkspace()
    fireEvent.click(screen.getByRole('button', { name: 'Download export' }))
    expect(await screen.findByText('Could not create the export. Try again.')).toHaveAttribute(
      'role',
      'alert',
    )
    expect(onUnauthorized).not.toHaveBeenCalled()

    vi.spyOn(api, 'downloadExport').mockRejectedValueOnce(
      new ApiError(401, 'unauthorized', 'Sign in to continue.'),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Download export' }))
    await waitFor(() => expect(onUnauthorized).toHaveBeenCalledTimes(1))
  })
})
