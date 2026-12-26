import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { TAP_GUARD_MS } from './components/Workspace'
import { stubServer } from './test/stubServer'
import { fakeDive } from './test/fakeDive'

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

async function open() {
  render(<App />)
  await wait(50)
}

/** What a reload does: the page goes away, the device's memory stays. */
async function reload() {
  cleanup()
  await open()
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const typeTitle = (title: string) =>
  fireEvent.change(screen.getByLabelText('What is the book called?'), { target: { value: title } })
const time = () => screen.getByRole('timer').textContent
const depth = () =>
  screen.getByRole('heading', { level: 1, name: /Depth/ }).textContent?.replace(/\s+/g, ' ')
const latestPages = () =>
  within(screen.getByRole('list', { name: 'Latest pages' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent)
const savedSeconds = () => server.readings.map((reading) => reading.activeSeconds)

async function finishPageAfter(seconds: number) {
  await wait(seconds * 1000)
  press('Page done')
  await wait(0)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-21T15:00:00Z'))
  fakeDive.reset()
  server = stubServer()
})

afterEach(async () => {
  await wait(0)
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('reading', () => {
  it('saves a page with one tap, stops the clock and is back at the boat', async () => {
    server.read(1, '2026-12-20', 200)
    await open()
    expect(depth()).toBe('Depth 10 m')
    expect(screen.queryByRole('list', { name: 'Latest pages' })).not.toBeInTheDocument()

    press('Start')
    expect(window.location.hash).toBe('#/read')
    await finishPageAfter(230)
    expect(server.readings.at(-1)).toMatchObject({
      bookId: 1,
      activityDate: '2026-12-21',
      pages: 1,
      activeSeconds: 230,
    })
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    // The browser steps back in its own time.
    await vi.waitFor(async () => {
      await wait()
      expect(window.location.hash).not.toBe('#/read')
    })
    expect(fakeDive.active).toBe(true)
    expect(fakeDive.sails).toEqual([20])
    expect(latestPages()).toEqual(['3:20', '3:50'])
  })

  it('starts each page by hand, also after a reload', async () => {
    await open()
    press('Start')
    await finishPageAfter(60)
    await wait(600_000)
    await reload()
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(savedSeconds()).toEqual([60])

    press('Start')
    expect(time()).toBe('0:00')
    await finishPageAfter(200)
    expect(savedSeconds()).toEqual([60, 200])
    expect(latestPages()).toEqual(['1:00', '3:20'])
  })

  it('ignores a second tap by mistake', async () => {
    await open()
    press('Start')
    press('Page done')
    await finishPageAfter(60)
    press('Start')
    press('Change book: Månebok')
    await wait(TAP_GUARD_MS - 200)
    press('Start')
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(savedSeconds()).toEqual([60])
    await wait(200)
    press('Start')
    expect(screen.getByRole('timer')).toBeInTheDocument()
  })

  it('goes on after a reload in the middle of a page', async () => {
    await open()
    press('Start')
    await wait(90_000)
    await reload()
    await wait(30_000)
    expect(time()).toBe('2:00')
    press('Page done')
    await wait()
    expect(savedSeconds()).toEqual([120])
  })

  it('pauses into the dive and does not count the break', async () => {
    await open()
    expect(fakeDive.mountedAt).toEqual([0])
    press('Start')
    expect(fakeDive.active).toBe(false)
    await wait(40_000)
    press('Pause')
    expect(fakeDive.active).toBe(true)
    expect(fakeDive.sails).toEqual([])

    await wait(600_000)
    await reload()
    press('Continue')
    await finishPageAfter(20)
    expect(savedSeconds()).toEqual([60])
    expect(fakeDive.sails).toEqual([10])
    act(() => fakeDive.arrive(10))
    expect(depth()).toBe('Depth 10 m')
  })

  it('pauses when the phone goes back', async () => {
    await open()
    press('Start')
    await wait(5_000)
    act(() => {
      window.history.replaceState(null, '', '#/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
    await wait(60_000)
    press('Continue')
    expect(time()).toBe('0:05')
  })

  it('asks about an unfinished page when the reader stops after a pause', async () => {
    await open()
    press('Start')
    await wait(120_000)
    press('Pause')
    press('Done for today')
    expect(screen.getByRole('heading', { name: 'Did you finish the page?' })).toBeInTheDocument()
    await wait(30_000)
    press('Yes, save the page')
    await wait()
    expect(savedSeconds()).toEqual([120])
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()

    await wait(TAP_GUARD_MS)
    press('Start')
    await wait(120_000)
    press('Pause')
    press('Done for today')
    press('No, do not count it')
    await wait()
    expect(savedSeconds()).toEqual([120])
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('ends without a question when the page had only just begun', async () => {
    await open()
    press('Start')
    await wait(5_000)
    press('Pause')
    press('Done for today')
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('stops a forgotten clock after an hour', async () => {
    await open()
    press('Start')
    await wait(61 * 60_000)
    expect(screen.getByText('The clock stopped by itself after 60 minutes.')).toBeInTheDocument()
    press('Continue')
    expect(time()).toBe('0:00')
  })

  it('hides the clock and the times with one switch', async () => {
    server.read(1, '2026-12-20', 200)
    window.history.replaceState(null, '', '#/settings')
    await open()
    fireEvent.click(screen.getByRole('switch', { name: 'Show the time while reading' }))
    press(/To the dive/)
    press('Start')
    expect(screen.getByText('The clock is running')).toBeInTheDocument()
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(screen.queryByText('3:20')).not.toBeInTheDocument()
    await finishPageAfter(60)
    expect(savedSeconds()).toEqual([200, 60])
    expect(screen.getByText('1 page today')).toBeInTheDocument()
    expect(screen.queryByText('1:00')).not.toBeInTheDocument()
  })
})

describe('a poor connection', () => {
  it('keeps pages, says so and sends each of them once', async () => {
    await open()
    press('Start')
    server.trouble = 'offline'
    await finishPageAfter(100)
    expect(screen.getByText(/^1 page has not been sent yet/)).toBeInTheDocument()
    await wait(TAP_GUARD_MS)
    press('Start')
    await finishPageAfter(110)
    expect(screen.getByText(/^2 pages have not been sent yet/)).toBeInTheDocument()
    expect(latestPages()).toEqual(['1:40', '1:50'])
    expect(fakeDive.sails).toEqual([10, 20])

    server.trouble = null
    press('Try now')
    await wait()
    expect(savedSeconds()).toEqual([100, 110])
    expect(screen.queryByText(/not been sent/)).not.toBeInTheDocument()
    act(() => fakeDive.arrive(20))
    expect(depth()).toBe('Depth 20 m')
    expect(fakeDive.sails).toEqual([10, 20])
  })

  it('tries again by itself, also after a reload', async () => {
    await open()
    press('Start')
    server.trouble = 'refuses-readings'
    await finishPageAfter(100)
    await reload()
    expect(screen.getByText(/^1 page has not been sent yet/)).toBeInTheDocument()
    server.trouble = null
    await wait(60_000)
    expect(savedSeconds()).toEqual([100])
    expect(screen.queryByText(/not been sent/)).not.toBeInTheDocument()
  })

  it('does not count a page twice when only the answer was lost', async () => {
    await open()
    press('Start')
    server.trouble = 'lost-answer'
    await finishPageAfter(100)
    server.trouble = null
    expect(savedSeconds()).toEqual([100])
    await wait(60_000)
    expect(savedSeconds()).toEqual([100])
    expect(screen.queryByText(/not been sent/)).not.toBeInTheDocument()
    expect(fakeDive.sails).toEqual([10])
    expect(fakeDive.places).toEqual([])
  })

  it('keeps the page when the session has ended', async () => {
    await open()
    press('Start')
    await wait(100_000)
    server.signedIn = false
    press('Page done')
    await wait()
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'the shared password' } })
    press('Sign in')
    await wait()
    expect(savedSeconds()).toEqual([100])
    expect(latestPages()).toEqual(['1:40'])
  })
})

describe('signing out', () => {
  async function signOut() {
    press('For grown-ups')
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    press('Sign out')
    await wait()
  }

  it('asks first when a page would be lost', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await open()
    press('Start')
    server.trouble = 'refuses-readings'
    await finishPageAfter(100)
    await wait(TAP_GUARD_MS)
    press('Start')
    await wait(5_000)
    press('Pause')
    await signOut()
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/^Some pages have not been sent/))
    expect(server.signedIn).toBe(true)

    server.trouble = null
    confirm.mockReturnValue(true)
    press('Sign out')
    await wait()
    expect(confirm).toHaveBeenLastCalledWith(expect.stringMatching(/^A page is not finished/))
    expect(savedSeconds()).toEqual([100])
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
  })

  it('leaves nothing about the reader on the device', async () => {
    server.read(1, '2026-12-20')
    await open()
    act(() => {
      fakeDive.events.onReady?.()
      fakeDive.arrive(10)
    })
    press('Start')
    await wait(5_000)
    press('Pause')
    press('Done for today')
    expect(window.localStorage.length).toBeGreaterThan(0)
    await signOut()
    expect(Object.keys(window.localStorage)).toEqual([])
  })
})

describe('the dive', () => {
  it('plays pages that were logged on another device since the last visit', async () => {
    server.read(1, '2026-12-20')
    await open()
    expect(fakeDive.mountedAt).toEqual([10])
    expect(fakeDive.sails).toEqual([])
    cleanup()

    server.read(1, '2026-12-21')
    server.read(1, '2026-12-21')
    await open()
    expect(fakeDive.mountedAt).toEqual([10, 10])
    expect(fakeDive.sails).toEqual([30])
    expect(depth()).toBe('Depth 10 m')
    act(() => fakeDive.arrive(30))
    expect(depth()).toBe('Depth 30 m')
  })

  it('corrects the depth without a journey when a page was removed', async () => {
    server.read(1, '2026-12-20')
    server.read(1, '2026-12-21')
    await open()
    cleanup()
    server.readings.pop()
    await open()
    expect(fakeDive.mountedAt).toEqual([20, 10])
    expect(depth()).toBe('Depth 10 m')
  })

  it('is not built until it is shown', async () => {
    window.history.replaceState(null, '', '#/books')
    await open()
    expect(fakeDive.mountedAt).toEqual([])
    press(/To the dive/)
    await wait()
    expect(fakeDive.mountedAt).toEqual([0])
  })

  it('comes back when the phone took the graphics away for a while', async () => {
    server.read(1, '2026-12-20')
    await open()
    act(() => fakeDive.events.onReady?.())
    act(() => fakeDive.events.onFailure?.())
    expect(depth()).toBe('Depth 10 m')
    await wait(2_000)
    expect(fakeDive.mountedAt).toEqual([10, 10])
  })

  it('works without the 3D picture', async () => {
    await open()
    act(() => fakeDive.events.onFailure?.())
    press('Start')
    await finishPageAfter(60)
    expect(depth()).toBe('Depth 10 m')
    await reload()
    expect(depth()).toBe('Depth 10 m')
  })

  it('lights a lamp for each day of this week with reading', async () => {
    server.read(1, '2026-12-20')
    vi.setSystemTime(new Date('2026-12-24T12:00:00Z'))
    server.read(1, '2026-12-22')
    server.read(1, '2026-12-24')
    await open()
    const lamps = within(screen.getByRole('list', { name: 'This week' })).getAllByRole('listitem')
    expect(lamps.map((lamp) => lamp.getAttribute('aria-label'))).toEqual([
      'Monday',
      'Tuesday: read',
      'Wednesday',
      'Thursday: read',
      'Friday',
      'Saturday',
      'Sunday',
    ])
    expect(lamps[3]).toHaveAttribute('aria-current', 'date')
  })
})

describe('the book', () => {
  beforeEach(() => {
    server.books = [
      { id: 1, title: 'Månebok', finishedOn: null },
      { id: 2, title: 'Broer', finishedOn: null },
      { id: 3, title: 'Ferdig bok', finishedOn: '2026-12-01' },
    ]
    server.read(1, '2026-12-20')
  })

  it('is the one read last until another is chosen', async () => {
    await open()
    press('Change book: Månebok')
    expect(screen.queryByRole('button', { name: 'Ferdig bok' })).not.toBeInTheDocument()
    press('Broer')
    await reload()
    expect(screen.getByRole('button', { name: 'Change book: Broer' })).toBeInTheDocument()
    press('Start')
    await finishPageAfter(60)
    expect(server.readings.at(-1)?.bookId).toBe(2)
  })

  it('must exist before reading can start', async () => {
    server.books = []
    server.readings = []
    await open()
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
    press('Add a book')
    expect(screen.getByLabelText('What is the book called?')).toHaveFocus()
    typeTitle('  Havboka ')
    press('Add book')
    await wait(100)
    expect(server.books).toEqual([{ id: 1, title: 'Havboka', finishedOn: null }])
    expect(screen.getByRole('button', { name: 'Change book: Havboka' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('is chosen at once when it was added from the dive', async () => {
    await open()
    press('Change book: Månebok')
    press('Add a book')
    typeTitle('Havboka')
    press('Add book')
    await wait(100)
    press('Start')
    await finishPageAfter(60)
    expect(server.readings.at(-1)?.bookId).toBe(4)
  })

  it('keeps the title when adding it fails, and can be given up', async () => {
    await open()
    press('Change book: Månebok')
    press('Add a book')
    press('Add book')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a book title.')
    typeTitle('Havboka')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    server.trouble = 'offline'
    press('Add book')
    await wait()
    expect(screen.getByRole('alert')).toHaveTextContent('Could not add the book. Try again.')
    expect(screen.getByLabelText('What is the book called?')).toHaveValue('Havboka')
    press('Cancel')
    await wait(100)
    expect(screen.getByRole('button', { name: 'Change book: Månebok' })).toBeInTheDocument()
    expect(server.books).toHaveLength(3)
  })
})

it('offers to try again when the server cannot be reached', async () => {
  server.trouble = 'offline'
  await open()
  expect(screen.getByRole('alert')).toHaveTextContent('Kunne ikke laste Skill Trail.')
  server.trouble = null
  press('Prøv igjen')
  await wait()
  expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
})
