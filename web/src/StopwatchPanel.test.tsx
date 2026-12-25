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
        books={[{ id: 7, title: 'Månebok', finishedOn: null }]}
        today="2026-12-21"
        onSubmit={onSubmit}
        onUnauthorized={vi.fn()}
        onActiveChange={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByRole('button', { name: 'Pause' })).toHaveFocus()
    expect(screen.getByLabelText('Active time')).toHaveAttribute('role', 'timer')
    expect(screen.getByLabelText('Active time')).toHaveAttribute('aria-live', 'off')
    act(() => {
      vi.advanceTimersByTime(1_200)
    })
    expect(screen.getByLabelText('Active time')).toHaveTextContent('0:01')

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveFocus()
    act(() => {
      vi.advanceTimersByTime(3_000)
    })
    expect(screen.getByLabelText('Active time')).toHaveTextContent('0:01')

    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    expect(screen.getByRole('button', { name: 'Pause' })).toHaveFocus()
    act(() => {
      vi.advanceTimersByTime(1_500)
    })
    expect(screen.getByLabelText('Active time')).toHaveTextContent('0:02')

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(
      screen.getByRole('heading', { name: 'Check the reading before saving' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Check the reading before saving' }),
    ).toHaveFocus()
    expect(screen.getByLabelText('Minutes')).toHaveValue(0)
    expect(screen.getByLabelText('Seconds')).toHaveValue(2)
    expect(screen.getByLabelText('Book')).toHaveValue('7')
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-21')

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
    expect(screen.getByRole('heading', { name: 'Use the stopwatch' })).toHaveFocus()
    expect(screen.getByText('Reading saved.')).toBeInTheDocument()
  })

  it('is still running after a reload, and still paused after another', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T12:00:00Z'))
    const panel = (
      <StopwatchPanel
        copy={copyFor('en')}
        books={[{ id: 7, title: 'Månebok', finishedOn: null }]}
        today="2026-12-21"
        onSubmit={vi.fn(async () => undefined)}
        onUnauthorized={vi.fn()}
        onActiveChange={vi.fn()}
      />
    )
    const first = render(panel)
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    first.unmount()

    vi.setSystemTime(new Date('2026-12-21T12:01:05Z'))
    const second = render(panel)
    expect(screen.getByLabelText('Active time')).toHaveTextContent('1:05')
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    second.unmount()

    vi.setSystemTime(new Date('2026-12-21T12:30:00Z'))
    render(panel)
    expect(screen.getByLabelText('Active time')).toHaveTextContent('1:05')
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument()
  })

  it('keeps the confirmation date captured when the stopwatch stopped', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T12:00:00Z'))
    const { rerender } = render(
      <StopwatchPanel
        copy={copyFor('en')}
        books={[{ id: 7, title: 'Månebok', finishedOn: null }]}
        today="2026-12-21"
        onSubmit={vi.fn(async () => undefined)}
        onUnauthorized={vi.fn()}
        onActiveChange={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-21')

    rerender(
      <StopwatchPanel
        copy={copyFor('en')}
        books={[{ id: 7, title: 'Månebok', finishedOn: null }]}
        today="2026-12-22"
        onSubmit={vi.fn(async () => undefined)}
        onUnauthorized={vi.fn()}
        onActiveChange={vi.fn()}
      />,
    )
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-21')
    expect(screen.getByLabelText('Date')).toHaveAttribute('max', '2026-12-22')
  })

  it('captures the actual Oslo date when stopped just after midnight', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T22:59:45Z'))
    const { rerender } = render(
      <StopwatchPanel
        copy={copyFor('en')}
        books={[{ id: 7, title: 'Månebok', finishedOn: null }]}
        today="2026-12-21"
        onSubmit={vi.fn(async () => undefined)}
        onUnauthorized={vi.fn()}
        onActiveChange={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    vi.setSystemTime(new Date('2026-12-21T23:00:10Z'))
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-22')
    expect(screen.getByLabelText('Date')).toHaveAttribute('max', '2026-12-22')

    rerender(
      <StopwatchPanel
        copy={copyFor('en')}
        books={[{ id: 7, title: 'Månebok', finishedOn: null }]}
        today="2026-12-22"
        onSubmit={vi.fn(async () => undefined)}
        onUnauthorized={vi.fn()}
        onActiveChange={vi.fn()}
      />,
    )
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-22')
  })

  it('locks confirmation controls while a save is in flight', async () => {
    let finishSave: (() => void) | undefined
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishSave = resolve
        }),
    )
    render(
      <StopwatchPanel
        copy={copyFor('en')}
        books={[{ id: 7, title: 'Månebok', finishedOn: null }]}
        today="2026-12-21"
        onSubmit={onSubmit}
        onUnauthorized={vi.fn()}
        onActiveChange={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    fireEvent.change(screen.getByLabelText('Whole pages'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Seconds'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reading' }))

    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByLabelText('Minutes')).toBeDisabled()
    expect(screen.getByLabelText('Whole pages')).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)

    await act(async () => {
      finishSave?.()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Use the stopwatch' })).toBeInTheDocument()
    })
    expect(screen.getByText('Reading saved.')).toBeInTheDocument()
  })
})
