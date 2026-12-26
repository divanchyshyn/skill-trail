import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { ApiError } from './api'
import { ReadingFields } from './components/ReadingFields'
import { newBook } from './demo/fakeServer'
import { copyFor } from './i18n'

it('shows localized generic text instead of an English server validation message', async () => {
  const onSubmit = vi.fn(async () => {
    throw new ApiError(422, 'validation_error', 'Pages must be a positive whole number.')
  })
  render(
    <ReadingFields
      uid="edit"
      copy={copyFor('nb')}
      books={[newBook(1, 'Månebok')]}
      today="2026-12-21"
      reading={{
        id: 1,
        bookId: 1,
        bookTitle: 'Månebok',
        activityDate: '2026-12-20',
        pages: 1,
        activeSeconds: 200,
        secondsPerPage: 200,
      }}
      onSubmit={onSubmit}
      onUnauthorized={vi.fn()}
      onCancel={vi.fn()}
    />,
  )

  fireEvent.click(screen.getByRole('button', { name: 'Lagre endringer' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Kunne ikke lagre lesinga. Prøv igjen.',
  )
  expect(screen.queryByText('Pages must be a positive whole number.')).not.toBeInTheDocument()
})
