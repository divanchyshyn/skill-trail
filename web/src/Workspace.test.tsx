import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, api } from './api'
import { Workspace } from './components/Workspace'
import { copyFor } from './i18n'
import type { Book, Language, Progress } from './types'

const emptyProgress: Progress = {
  today: '2026-12-21',
  summary: {
    totalSeconds: 0,
    totalPages: 0,
    secondsPerPage: null,
    currentStreakDays: 0,
    finishedBooks: 0,
  },
  readings: [],
}

function renderWorkspace(
  language: Language = 'en',
  books: Book[] = [{ id: 1, title: 'Månebok', finishedOn: null }],
) {
  const onRefresh = vi.fn(async () => undefined)
  const onUnauthorized = vi.fn()
  const props = {
    progress: emptyProgress,
    books,
    today: '2026-12-21',
    onRefresh,
    onUnauthorized,
    onStopwatchActiveChange: vi.fn(),
  }
  const view = render(
    <Workspace
      {...props}
      copy={copyFor(language)}
      language={language}
    />,
  )
  return { onRefresh, onUnauthorized, view, props }
}

function openPage(name: string) {
  fireEvent.click(screen.getByRole('link', { name }))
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
      .mockResolvedValue({ id: 1, title: 'Måneboka', finishedOn: null })
    const { onRefresh } = renderWorkspace()
    openPage('Books')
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
    openPage('Books')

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
    openPage('Books')

    fireEvent.click(screen.getByRole('button', { name: 'Edit title' }))
    fireEvent.change(screen.getByLabelText('New book title'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save title' }))

    expect(screen.getByText('Enter a book title.')).toHaveAttribute('role', 'alert')
    expect(renameBook).not.toHaveBeenCalled()
  })
})

describe('marking books finished', () => {
  it('defaults the finish date to Oslo today and saves the chosen date', async () => {
    const finishBook = vi
      .spyOn(api, 'finishBook')
      .mockResolvedValue({ id: 1, title: 'Månebok', finishedOn: '2026-12-20' })
    const { onRefresh } = renderWorkspace()
    openPage('Books')

    fireEvent.click(screen.getByRole('button', { name: 'Mark as finished' }))

    const date = screen.getByLabelText('Finish date')
    expect(date).toHaveValue('2026-12-21')
    expect(date).toHaveAttribute('max', '2026-12-21')
    expect(date).toHaveFocus()
    fireEvent.change(date, { target: { value: '2026-12-20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mark as finished' }))

    await waitFor(() => expect(finishBook).toHaveBeenCalledWith(1, '2026-12-20'))
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Book marked as finished.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Finish date')).not.toBeInTheDocument()
  })

  it('shows a finished date and lets the date be corrected', async () => {
    const finishBook = vi
      .spyOn(api, 'finishBook')
      .mockResolvedValue({ id: 1, title: 'Månebok', finishedOn: '2026-12-19' })
    renderWorkspace('en', [
      { id: 1, title: 'Månebok', finishedOn: '2026-12-20' },
    ])
    openPage('Books')

    const finishedDate = screen.getByText('Dec 20, 2026')
    expect(finishedDate.closest('.book-finished')).toHaveTextContent(
      'Finished Dec 20, 2026',
    )
    expect(finishedDate).toHaveAttribute('datetime', '2026-12-20')
    fireEvent.click(screen.getByRole('button', { name: 'Change date' }))

    const date = screen.getByLabelText('Finish date')
    expect(date).toHaveValue('2026-12-20')
    fireEvent.change(date, { target: { value: '2026-12-19' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save finish date' }))

    await waitFor(() => expect(finishBook).toHaveBeenCalledWith(1, '2026-12-19'))
    expect(await screen.findByText('Finish date updated.')).toBeInTheDocument()
  })

  it('refuses missing or future dates before making a request', () => {
    const finishBook = vi.spyOn(api, 'finishBook')
    renderWorkspace()
    openPage('Books')
    fireEvent.click(screen.getByRole('button', { name: 'Mark as finished' }))

    fireEvent.change(screen.getByLabelText('Finish date'), {
      target: { value: '2026-12-22' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Mark as finished' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The finish date cannot be in the future.',
    )

    fireEvent.change(screen.getByLabelText('Finish date'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mark as finished' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a finish date.')
    expect(finishBook).not.toHaveBeenCalled()
  })

  it('clears a finish without deleting the book', async () => {
    const clearBookFinish = vi
      .spyOn(api, 'clearBookFinish')
      .mockResolvedValue({ id: 1, title: 'Månebok', finishedOn: null })
    const { onRefresh } = renderWorkspace('en', [
      { id: 1, title: 'Månebok', finishedOn: '2026-12-20' },
    ])
    openPage('Books')

    fireEvent.click(screen.getByRole('button', { name: 'Mark as unfinished' }))

    await waitFor(() => expect(clearBookFinish).toHaveBeenCalledWith(1))
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Book marked as unfinished.')).toBeInTheDocument()
  })

  it('shows a localized failure and keeps the date form open', async () => {
    vi.spyOn(api, 'finishBook').mockRejectedValue(new Error('offline'))
    renderWorkspace()
    openPage('Books')
    fireEvent.click(screen.getByRole('button', { name: 'Mark as finished' }))
    fireEvent.change(screen.getByLabelText('Finish date'), {
      target: { value: '2026-12-20' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Mark as finished' }))

    expect(
      await screen.findByText('Could not save the finish date. Try again.'),
    ).toHaveAttribute('role', 'alert')
    expect(screen.getByLabelText('Finish date')).toHaveValue('2026-12-20')
  })
})

describe('language changes with existing feedback', () => {
  it('shows a book-added notice in the newly selected language', async () => {
    vi.spyOn(api, 'addBook').mockResolvedValue({ id: 2, title: 'Nattboken', finishedOn: null })
    const { view, props } = renderWorkspace()
    openPage('Books')

    fireEvent.change(screen.getByLabelText('Book title'), {
      target: { value: 'Nattboken' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add book' }))
    expect(await screen.findByText('Book added.')).toBeInTheDocument()

    view.rerender(
      <Workspace {...props} copy={copyFor('nb')} language="nb" />,
    )

    expect(screen.getByText('Boka er lagt til.')).toBeInTheDocument()
    expect(screen.queryByText('Book added.')).not.toBeInTheDocument()
  })

  it('replaces a server validation message with localized text', async () => {
    vi.spyOn(api, 'addBook').mockRejectedValue(
      new ApiError(
        422,
        'validation_error',
        'Book titles must contain 1 to 200 characters and no control characters.',
      ),
    )
    renderWorkspace('nb')
    openPage('Bøker')

    fireEvent.change(screen.getByLabelText('Boktittel'), {
      target: { value: 'Gyldig tittel' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Legg til bok' }))

    expect(
      await screen.findByText('Bruk 1 til 200 tegn uten kontrolltegn.'),
    ).toHaveAttribute('role', 'alert')
    expect(
      screen.queryByText(
        'Book titles must contain 1 to 200 characters and no control characters.',
      ),
    ).not.toBeInTheDocument()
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
    openPage('Settings')
    expect(screen.queryByRole('heading', { name: 'Child profile' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Display name')).not.toBeInTheDocument()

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
    openPage('Settings')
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
