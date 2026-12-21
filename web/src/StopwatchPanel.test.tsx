import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { StopwatchPanel } from './components/StopwatchPanel'
import { copyFor } from './i18n'

afterEach(() => {
  vi.useRealTimers()
})

describe('stopwatch panel', () => {
  it('freezes while paused and confirms edited values exactly', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T12:00:00Z'))
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(
      <StopwatchPanel
        copy={copyFor('en')}
        books={[{ id: 7, title: 'Månebok' }]}
        today="2026-12-21"
        onSubmit={onSubmit}
        onUnauthorized={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    act(() => {
      vi.advanceTimersByTime(1_200)
    })
    expect(screen.getByLabelText('Active time')).toHaveTextContent('0:01')

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    act(() => {
      vi.advanceTimersByTime(3_000)
    })
    expect(screen.getByLabelText('Active time')).toHaveTextContent('0:01')

    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    act(() => {
      vi.advanceTimersByTime(1_500)
    })
    expect(screen.getByLabelText('Active time')).toHaveTextContent('0:02')

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(
      screen.getByRole('heading', { name: 'Check the reading before saving' }),
    ).toBeInTheDocument()

    vi.useRealTimers()
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Seconds'), { target: { value: '12' } })
    fireEvent.change(screen.getByLabelText('Whole pages'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reading' }))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        bookId: 7,
        activityDate: '2026-12-21',
        pages: 3,
        activeSeconds: 132,
      })
    })
    expect(
      await screen.findByRole('heading', { name: 'Use the stopwatch' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Reading saved.')).toBeInTheDocument()
  })
})
