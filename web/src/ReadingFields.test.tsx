import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ReadingFields } from './components/ReadingFields'
import { copyFor } from './i18n'

const books = [{ id: 1, title: 'Månebok' }]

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
})
