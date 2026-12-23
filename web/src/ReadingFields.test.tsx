import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ApiError } from './api'
import { ReadingFields } from './components/ReadingFields'
import { copyFor } from './i18n'

const books = [{ id: 1, title: 'Månebok', finishedOn: null }]

function renderFields(today: string) {
  return (
    <ReadingFields
      uid="manual"
      copy={copyFor('en')}
      books={books}
      today={today}
      initialSeconds={0}
      submitLabel="Save reading"
      onSubmit={vi.fn(async () => undefined)}
      onUnauthorized={vi.fn()}
    />
  )
}

describe('reading fields', () => {
  it('follows a new Oslo date when the untouched form stays open across midnight', () => {
    const { rerender } = render(renderFields('2026-12-20'))

    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-20')
    expect(screen.getByLabelText('Date')).toHaveAttribute('max', '2026-12-20')

    rerender(renderFields('2026-12-21'))

    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-21')
    expect(screen.getByLabelText('Date')).toHaveAttribute('max', '2026-12-21')
  })

  it('shows localized generic text instead of an English server validation message', async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(422, 'validation_error', 'Pages must be a positive whole number.')
    })
    render(
      <ReadingFields
        uid="manual"
        copy={copyFor('nb')}
        books={books}
        today="2026-12-21"
        initialSeconds={0}
        submitLabel="Lagre lesing"
        onSubmit={onSubmit}
        onUnauthorized={vi.fn()}
      />,
    )

    fireEvent.change(screen.getByLabelText('Hele sider'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Minutter'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lagre lesing' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Kunne ikke lagre lesinga. Prøv igjen.',
    )
    expect(screen.queryByText('Pages must be a positive whole number.')).not.toBeInTheDocument()
  })
})
