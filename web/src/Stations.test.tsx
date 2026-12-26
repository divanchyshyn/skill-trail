import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { SEEN_DEPTH_KEY } from './components/DiveScene'
import { TAP_GUARD_MS } from './components/Workspace'
import { newBook } from './demo/fakeServer'
import { readStored } from './device'
import { SLIP_MS } from './discoveries/FindScreen'
import { fakeDive } from './test/fakeDive'
import { stubServer } from './test/stubServer'

vi.mock('./dive', () => import('./test/fakeDive'))

let server: ReturnType<typeof stubServer>
const realTimeout = window.setTimeout

/** Lets requests, answers and steps back in the browser history happen, then time pass. */
async function wait(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => realTimeout(resolve, 2))
    await vi.advanceTimersByTimeAsync(ms)
  })
}

async function open(address = '#/') {
  window.history.replaceState(null, '', address)
  render(<App />)
  await wait(50)
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = async (name: string | RegExp) => {
  fireEvent.click(button(name))
  await wait()
}
/** Steps back in the browser history take a moment. */
const until = (check: () => void) =>
  vi.waitFor(async () => {
    await wait()
    check()
  })
const finishButton = () => screen.queryByRole('button', { name: 'Finished the book' })
const heading = (name: RegExp) => screen.queryByRole('heading', { level: 1, name })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-21T15:00:00Z'))
  fakeDive.reset()
  server = stubServer()
})

afterEach(async () => {
  await wait()
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('finishing a book from the dive', () => {
  it('takes one tap and turns the camera to its station', async () => {
    server.books[0].cover = '/api/books/1/cover?v=1'
    server.read(1, '2026-12-20', 1200, 5)
    await open()
    expect(finishButton(), 'it is not in the way of Start').not.toBeInTheDocument()
    expect(fakeDive.station).toBeNull()

    await press(/^Change book/)
    await press('Finished the book')
    await wait(20)
    expect(server.books[0].finishedOn).toBe('2026-12-21')
    expect(window.location.hash).toBe('#/station')
    expect(heading(/New research station 50 m/)).toHaveFocus()
    expect(screen.getByRole('heading', { level: 2, name: 'Månebok' })).toBeVisible()
    expect(fakeDive.station).toEqual({ depth: 50, title: 'Månebok', cover: '/api/books/1/cover?v=1' })
    expect(fakeDive.focus).toMatchObject({ on: 'station' })
    expect(fakeDive.active).toBe(true)
    expect(fakeDive.places, 'the boat is already there').toEqual([])

    await press('Continue')
    expect(heading(/station/), 'a second tap is a slip').toBeInTheDocument()
    await wait(SLIP_MS)
    await press('Continue')
    await until(() => expect(heading(/Depth/)).toHaveFocus())
    expect(fakeDive.focus).toBeNull()
    expect(fakeDive.station).toMatchObject({ depth: 50 })
    // No other book is open, so the next step is a new one. The way down is still there.
    expect(button('Add a book')).toBeInTheDocument()
    expect(button(/^Logbook/)).toBeInTheDocument()
  })

  it('can be undone at once, and the book goes on', async () => {
    server.read(1, '2026-12-20', 1200, 5)
    await open()
    await press(/^Change book/)
    await press('Finished the book')
    await wait(20)
    server.trouble = 'offline'
    await press('Undo')
    expect(screen.getByRole('alert')).toHaveTextContent('That did not work. Try again.')

    server.trouble = null
    await press('Undo')
    await until(() => expect(button('Start')).toBeInTheDocument())
    expect(server.books[0].finishedOn).toBeNull()
    expect(window.location.hash).toBe('#/')
    expect(fakeDive.station).toBeNull()
    expect(button('Change book: Månebok')).toBeInTheDocument()
  })

  it('says so when it did not work, and leaves the book as it was', async () => {
    server.read(1, '2026-12-20')
    await open()
    server.trouble = 'offline'
    await press(/^Change book/)
    await press('Finished the book')
    expect(screen.getByRole('alert')).toHaveTextContent('That did not work. Try again.')
    expect(heading(/station/)).not.toBeInTheDocument()

    server.trouble = null
    await press('Finished the book')
    await wait(20)
    expect(heading(/New research station 10 m/)).toBeInTheDocument()
  })

  it('is not offered before a page of the book has been read', async () => {
    server.books.push(newBook(2, 'Boka om broer'))
    server.read(1, '2026-12-20')
    await open()
    await press(/^Change book/)
    expect(finishButton()).toBeInTheDocument()
    await press('Boka om broer')
    await press(/^Change book/)
    expect(finishButton()).not.toBeInTheDocument()
  })

  it('waits under the boat near the end, after the find and beside the Workshop', async () => {
    server.books[0].pages = 12
    server.read(1, '2026-12-20', 1800, 9)
    await open()
    expect(finishButton()).not.toBeInTheDocument()
    await press('Start')
    await wait(60_000)
    await press('Page done')
    expect(finishButton(), 'the boat is still on its way down').not.toBeInTheDocument()

    act(() => fakeDive.arrive(100))
    await wait(TAP_GUARD_MS)
    expect(screen.getByRole('dialog')).toHaveTextContent('New find')
    await press('Continue')
    expect(button('New part for the submarine')).toBeInTheDocument()
    await press('Finished the book')
    await wait(20)
    expect(heading(/New research station 100 m/)).toBeInTheDocument()
  })

  it('goes back to where the last page of the book was read', async () => {
    server.books.push(newBook(2, 'Boka om broer'))
    server.read(2, '2026-12-18', 480, 2)
    server.read(1, '2026-12-20', 480, 2)
    await open()
    await press(/^Change book/)
    await press('Boka om broer')
    await press(/^Change book/)
    await press('Finished the book')
    await wait(SLIP_MS)
    expect(heading(/New research station 20 m/)).toBeInTheDocument()
    expect(fakeDive.places).toEqual([20])
    await press('Continue')
    await until(() => expect(fakeDive.places).toEqual([20, 40]))
    expect(fakeDive.sails).toEqual([])
    expect(fakeDive.station, 'nothing stands where the boat is').toBeNull()
  })
})

describe('stations on the way down', () => {
  beforeEach(() => {
    server.books = [
      newBook(1, 'Månebok', '2026-12-18'),
      newBook(2, 'Boka om broer', '2026-12-19'),
      newBook(3, 'Skogens spor'),
    ]
    server.books[0].cover = '/api/books/1/cover?v=1'
    server.read(1, '2026-12-18', 480, 2)
    server.read(2, '2026-12-19', 480, 2)
    server.read(3, '2026-12-20', 720, 3)
  })

  it('are in the logbook between the finds, with a cover or a sign', async () => {
    await open('#/logbook')
    const rows = screen.getAllByRole('listitem').map((row) => row.textContent)
    expect(rows.map((row) => row?.match(/^\d+ m/)?.[0])).toEqual(['19 m', '20 m', '32 m', '40 m', '60 m', '70 m'])
    const [moon, bridges] = [button(/Månebok/), button(/Boka om broer/)]
    expect(moon.querySelector('img')).toHaveAttribute('src', '/api/books/1/cover?v=1')
    expect(bridges.querySelector('img')).toBeNull()
    expect(within(bridges).getAllByText('Boka om broer')).toHaveLength(2)
  })

  it('can be visited, and the boat is back where it was afterwards', async () => {
    await open()
    expect(fakeDive.station).toBeNull()
    await press(/^Logbook/)
    await press(/Research station Månebok/)
    expect(heading(/^Research station 20 m/)).toHaveFocus()
    expect(fakeDive.places).toEqual([20])
    expect(fakeDive.station).toMatchObject({ depth: 20, title: 'Månebok' })
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()

    await press('Back')
    await until(() => expect(heading(/Logbook/)).toBeInTheDocument())
    await press('To the dive')
    await until(() => expect(button('Start')).toBeInTheDocument())
    expect(fakeDive.places).toEqual([20, 70])
    expect(fakeDive.sails).toEqual([])
    expect(readStored(SEEN_DEPTH_KEY)).toBe(70)
  })

  it('have a plain picture where there is no 3D', async () => {
    await open()
    act(() => fakeDive.events.onFailure?.())
    await press(/^Logbook/)
    await press(/Research station Månebok/)
    expect(document.querySelector('.plain-station img')).toHaveAttribute('src', '/api/books/1/cover?v=1')
  })

  it('leave the dive alone when the address is opened by itself', async () => {
    await open('#/station')
    expect(button('Start')).toBeInTheDocument()
    expect(heading(/Depth/)).toBeInTheDocument()
  })
})
