import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import App from './App'

describe('application shell', () => {
  it('identifies Skill Trail', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: /clear record of reading/i })).toBeInTheDocument()
    expect(screen.getByText('Skill Trail')).toBeInTheDocument()
  })
})
