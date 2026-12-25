import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { stubServer } from './test/stubServer'

vi.mock('./dive', () => import('./test/fakeDive'))

let server: ReturnType<typeof stubServer>

const realTimeout = window.setTimeout

async function wait(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => realTimeout(resolve, 2))
    await vi.advanceTimersByTimeAsync(ms)
  })
}

async function open() {
  render(<App />)
  await wait(50)
}

const field = (label: string, line: number) => screen.getByLabelText(`${label}, line ${line}`)
const type = (label: string, line: number, value: string) =>
  fireEvent.change(field(label, line), { target: { value } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const lineCount = () => screen.getAllByLabelText(/^Minutes, line/).length
const stored = () =>
  server.readings.map(({ bookId, activityDate, pages, activeSeconds }) => [
    bookId,
    activityDate,
    pages,
    activeSeconds,
  ])

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime('2026-12-21T17:00:00Z')
  window.localStorage.clear()
  window.history.replaceState(null, '', '#/notebook')
  server = stubServer()
  server.today = '2026-12-21'
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('copying a paper notebook', () => {
  it('opens from History, which stays marked in the menu', async () => {
    window.history.replaceState(null, '', '#/history')
    await open()
    press('Add from the notebook')
    expect(screen.getByRole('heading', { level: 1, name: 'From the notebook' })).toHaveFocus()
    expect(screen.getByRole('link', { name: 'History' })).toHaveAttribute('aria-current', 'page')
  })

  it('saves many lines in one go, one page each, with the date of the line above', async () => {
    await open()
    expect(field('Pages', 1)).toHaveValue('1')
    expect(field('Date', 1)).toHaveValue('2026-12-21')

    type('Date', 1, '2026-12-14')
    type('Minutes', 1, '4')
    type('Seconds', 1, '05')
    type('Minutes', 2, '3')
    expect(field('Date', 2)).toHaveValue('2026-12-14')
    type('Date', 3, '2026-12-15')
    type('Seconds', 3, '50')
    type('Minutes', 4, '7')
    type('Pages', 4, '2')
    expect(lineCount()).toBe(5)
    press('Save')
    await wait(50)

    expect(screen.getByText('5 pages added.')).toBeInTheDocument()
    expect(stored()).toEqual([
      [1, '2026-12-14', 1, 245],
      [1, '2026-12-14', 1, 180],
      [1, '2026-12-15', 1, 50],
      [1, '2026-12-15', 2, 420],
    ])
    // Ready for more from the same day.
    expect(lineCount()).toBe(4)
    expect(field('Minutes', 1)).toHaveValue('')
    expect(field('Date', 1)).toHaveValue('2026-12-15')
  })

  it('goes from number to number with Enter', async () => {
    await open()
    field('Minutes', 1).focus()
    for (const next of [field('Seconds', 1), field('Minutes', 2)]) {
      fireEvent.keyDown(document.activeElement!, { key: 'Enter' })
      expect(next).toHaveFocus()
    }
    expect(server.readings).toHaveLength(0)
  })

  it('saves nothing until every line is right, and says which one is not', async () => {
    await open()
    press('Save')
    expect(screen.getByRole('alert')).toHaveTextContent('Type the time on at least one line.')
    type('Minutes', 1, '3')
    type('Minutes', 2, '3')
    type('Seconds', 2, '75')
    press('Save')
    await wait(50)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Line 2: Seconds must be a whole number from 0 to 59.',
    )
    expect(field('Seconds', 2)).toHaveFocus()
    expect(server.readings).toHaveLength(0)
  })

  it('does not forget a line with pages but no time', async () => {
    await open()
    type('Pages', 1, '3')
    press('Save')
    expect(screen.getByRole('alert')).toHaveTextContent('Line 1: Enter a reading time')
  })

  it('keeps typed lines and their date when the page reloads the next day', async () => {
    await open()
    type('Minutes', 1, '3')
    cleanup()
    vi.setSystemTime('2026-12-22T08:00:00Z')
    server.today = '2026-12-22'
    await open()
    expect(field('Minutes', 1)).toHaveValue('3')
    expect(field('Date', 1)).toHaveValue('2026-12-21')
  })

  it('follows midnight while nothing is typed', async () => {
    await open()
    vi.setSystemTime('2026-12-21T22:59:00Z')
    await wait(60_000 * 61 * 6)
    expect(field('Date', 1)).toHaveValue('2026-12-22')
    expect(field('Date', 1)).toHaveAttribute('max', '2026-12-22')
  })

  it('keeps the lines on the device without a connection and sends each once', async () => {
    await open()
    server.trouble = 'offline'
    type('Minutes', 1, '3')
    type('Minutes', 2, '4')
    press('Save')
    await wait(100)
    expect(screen.getByText(/^2 pages have not been sent yet/)).toBeInTheDocument()
    server.trouble = null
    press('Try now')
    await wait(100)
    expect(screen.queryByText(/not been sent/)).not.toBeInTheDocument()
    expect(server.readings).toHaveLength(2)
  })
})
