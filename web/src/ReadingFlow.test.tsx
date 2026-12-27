import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TAP_GUARD_MS } from './components/Workspace'
import { newBook, type FakeServer } from './demo/fakeServer'
import { fakeDive } from './test/fakeDive'
import { openApp, press, reloadApp, startClock, stopClock, until, wait } from './test/wholeApp'

vi.mock('./dive', () => import('./test/fakeDive'))

let server: FakeServer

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
  await press('Page done')
}

beforeEach(() => {
  server = startClock()
})

afterEach(stopClock)

describe('reading', () => {
  it('saves a page with one tap, stops the clock and is back at the boat', async () => {
    server.read(1, '2026-12-20', 200)
    await openApp()
    expect(depth()).toBe('Depth 10 m')
    expect(screen.queryByRole('list', { name: 'Latest pages' })).not.toBeInTheDocument()

    await press('Start')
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
    await until(() => expect(window.location.hash).not.toBe('#/read'))
    expect(fakeDive.active).toBe(true)
    expect(fakeDive.sails).toEqual([20])
    expect(latestPages()).toEqual(['3:20', '3:50'])
  })

  it('starts each page by hand, also after a reload', async () => {
    await openApp()
    await press('Start')
    await finishPageAfter(60)
    await wait(600_000)
    await reloadApp()
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(savedSeconds()).toEqual([60])

    await press('Start')
    expect(time()).toBe('0:00')
    await finishPageAfter(200)
    expect(savedSeconds()).toEqual([60, 200])
    expect(latestPages()).toEqual(['1:00', '3:20'])
  })

  it('ignores a second tap by mistake', async () => {
    await openApp()
    await press('Start')
    await press('Page done')
    await finishPageAfter(60)
    await press('Start')
    await press('Change book: Månebok')
    await wait(TAP_GUARD_MS - 200)
    await press('Start')
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(savedSeconds()).toEqual([60])
    await wait(200)
    await press('Start')
    expect(screen.getByRole('timer')).toBeInTheDocument()
  })

  it('goes on after a reload in the middle of a page', async () => {
    await openApp()
    await press('Start')
    await wait(90_000)
    await reloadApp()
    await wait(30_000)
    expect(time()).toBe('2:00')
    await press('Page done')
    await wait()
    expect(savedSeconds()).toEqual([120])
  })

  it('pauses into the dive and does not count the break', async () => {
    await openApp()
    expect(fakeDive.mountedAt).toEqual([0])
    await press('Start')
    expect(fakeDive.active).toBe(false)
    await wait(40_000)
    await press('Pause')
    expect(fakeDive.active).toBe(true)
    expect(fakeDive.sails).toEqual([])

    await wait(600_000)
    await reloadApp()
    await press('Continue')
    await finishPageAfter(20)
    expect(savedSeconds()).toEqual([60])
    expect(fakeDive.sails).toEqual([10])
    act(() => fakeDive.arrive(10))
    expect(depth()).toBe('Depth 10 m')
  })

  it('pauses when the phone goes back', async () => {
    await openApp()
    await press('Start')
    await wait(5_000)
    act(() => {
      window.history.replaceState(null, '', '#/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
    await wait(60_000)
    await press('Continue')
    expect(time()).toBe('0:05')
  })

  it('asks about an unfinished page when the reader stops after a pause', async () => {
    await openApp()
    await press('Start')
    await wait(120_000)
    await press('Pause')
    await press('Done for today')
    expect(screen.getByRole('heading', { name: 'Did you finish the page?' })).toBeInTheDocument()
    await wait(30_000)
    await press('Yes, save the page')
    await wait()
    expect(savedSeconds()).toEqual([120])
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()

    await wait(TAP_GUARD_MS)
    await press('Start')
    await wait(120_000)
    await press('Pause')
    await press('Done for today')
    await press('No, do not count it')
    await wait()
    expect(savedSeconds()).toEqual([120])
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('ends without a question when the page had only just begun', async () => {
    await openApp()
    await press('Start')
    await wait(5_000)
    await press('Pause')
    await press('Done for today')
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('stops a forgotten clock after an hour', async () => {
    await openApp()
    await press('Start')
    await wait(61 * 60_000)
    expect(screen.getByText('The clock stopped by itself after 60 minutes.')).toBeInTheDocument()
    await press('Continue')
    expect(time()).toBe('0:00')
  })

  it('hides the clock and the times with one switch', async () => {
    server.read(1, '2026-12-20', 200)
    await openApp('#/settings')
    fireEvent.click(screen.getByRole('switch', { name: 'Show the time while reading' }))
    await press(/To the dive/)
    await press('Start')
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
    await openApp()
    await press('Start')
    server.trouble = 'offline'
    await finishPageAfter(100)
    expect(screen.getByText(/^1 page has not been sent yet/)).toBeInTheDocument()
    await wait(TAP_GUARD_MS)
    await press('Start')
    await finishPageAfter(110)
    expect(screen.getByText(/^2 pages have not been sent yet/)).toBeInTheDocument()
    expect(latestPages()).toEqual(['1:40', '1:50'])
    expect(fakeDive.sails).toEqual([10, 20])

    server.trouble = null
    await press('Try now')
    await wait()
    expect(savedSeconds()).toEqual([100, 110])
    expect(screen.queryByText(/not been sent/)).not.toBeInTheDocument()
    act(() => fakeDive.arrive(20))
    expect(depth()).toBe('Depth 20 m')
    expect(fakeDive.sails).toEqual([10, 20])
  })

  it('tries again by itself, also after a reload', async () => {
    await openApp()
    await press('Start')
    server.trouble = 'refuses-readings'
    await finishPageAfter(100)
    await reloadApp()
    expect(screen.getByText(/^1 page has not been sent yet/)).toBeInTheDocument()
    server.trouble = null
    await wait(60_000)
    expect(savedSeconds()).toEqual([100])
    expect(screen.queryByText(/not been sent/)).not.toBeInTheDocument()
  })

  it('keeps a page that has no room, without asking all the time', async () => {
    await openApp()
    await press('Start')
    server.trouble = 'no-room'
    await finishPageAfter(100)
    expect(screen.getByText(/^1 page has not been sent yet/)).toBeInTheDocument()
    const calls = server.calls
    await wait(600_000)
    expect(server.calls).toBe(calls)

    server.trouble = null
    await press('Try now')
    await wait()
    expect(savedSeconds()).toEqual([100])
  })

  it('does not count a page twice when only the answer was lost', async () => {
    await openApp()
    await press('Start')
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
    await openApp()
    await press('Start')
    await wait(100_000)
    server.signedIn = false
    await press('Page done')
    await wait()
    const { email, password } = server.account
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
    await press('Sign in')
    await wait()
    expect(savedSeconds()).toEqual([100])
    expect(latestPages()).toEqual(['1:40'])
  })
})

describe('signing out', () => {
  async function signOut() {
    await press('For grown-ups')
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    await press('Sign out')
    await wait()
  }

  it('asks first when a page would be lost', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await openApp()
    await press('Start')
    server.trouble = 'refuses-readings'
    await finishPageAfter(100)
    await wait(TAP_GUARD_MS)
    await press('Start')
    await wait(5_000)
    await press('Pause')
    await signOut()
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/^Some pages have not been sent/))
    expect(server.signedIn).toBe(true)

    server.trouble = null
    confirm.mockReturnValue(true)
    await press('Sign out')
    await wait()
    expect(confirm).toHaveBeenLastCalledWith(expect.stringMatching(/^A page is not finished/))
    expect(savedSeconds()).toEqual([100])
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
  })

  it('leaves nothing about the reader on the device', async () => {
    server.read(1, '2026-12-20')
    await openApp()
    act(() => {
      fakeDive.events.onReady?.()
      fakeDive.arrive(10)
    })
    await press('Start')
    await wait(5_000)
    await press('Pause')
    await press('Done for today')
    expect(window.localStorage.length).toBeGreaterThan(0)
    await signOut()
    expect(Object.entries(window.localStorage)).toEqual([['skill-trail.account', '0']])
  })
})

describe('the dive', () => {
  it('plays pages that were logged on another device since the last visit', async () => {
    server.read(1, '2026-12-20')
    await openApp()
    expect(fakeDive.mountedAt).toEqual([10])
    expect(fakeDive.sails).toEqual([])
    cleanup()

    server.read(1, '2026-12-21')
    server.read(1, '2026-12-21')
    await openApp()
    expect(fakeDive.mountedAt).toEqual([10, 10])
    expect(fakeDive.sails).toEqual([30])
    expect(depth()).toBe('Depth 10 m')
    act(() => fakeDive.arrive(30))
    expect(depth()).toBe('Depth 30 m')
  })

  it('corrects the depth without a journey when a page was removed', async () => {
    server.read(1, '2026-12-20')
    server.read(1, '2026-12-21')
    await openApp()
    cleanup()
    server.readings.pop()
    await openApp()
    expect(fakeDive.mountedAt).toEqual([20, 10])
    expect(depth()).toBe('Depth 10 m')
  })

  it('is not built until it is shown', async () => {
    await openApp('#/books')
    expect(fakeDive.mountedAt).toEqual([])
    await press(/To the dive/)
    await wait()
    expect(fakeDive.mountedAt).toEqual([0])
  })

  it('comes back when the phone took the graphics away for a while', async () => {
    server.read(1, '2026-12-20')
    await openApp()
    act(() => fakeDive.events.onReady?.())
    act(() => fakeDive.events.onFailure?.())
    expect(depth()).toBe('Depth 10 m')
    await wait(2_000)
    expect(fakeDive.mountedAt).toEqual([10, 10])
  })

  it('works without the 3D picture', async () => {
    await openApp()
    act(() => fakeDive.events.onFailure?.())
    await press('Start')
    await finishPageAfter(60)
    expect(depth()).toBe('Depth 10 m')
    await reloadApp()
    expect(depth()).toBe('Depth 10 m')
  })

  it('lights a lamp for each day of this week with reading', async () => {
    server.read(1, '2026-12-20')
    vi.setSystemTime(new Date('2026-12-24T12:00:00Z'))
    server.read(1, '2026-12-22')
    server.read(1, '2026-12-24')
    await openApp()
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
      newBook(1, 'Månebok'),
      newBook(2, 'Broer'),
      newBook(3, 'Ferdig bok', '2026-12-01'),
    ]
    server.read(1, '2026-12-20')
  })

  it('is the one read last until another is chosen', async () => {
    await openApp()
    await press('Change book: Månebok')
    expect(screen.queryByRole('button', { name: 'Ferdig bok' })).not.toBeInTheDocument()
    await press('Broer')
    await reloadApp()
    expect(screen.getByRole('button', { name: 'Change book: Broer' })).toBeInTheDocument()
    await press('Start')
    await finishPageAfter(60)
    expect(server.readings.at(-1)?.bookId).toBe(2)
  })

  it('must exist before reading can start', async () => {
    server.books = []
    server.readings = []
    await openApp()
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument()
    await press('Add a book')
    expect(screen.getByLabelText('What is the book called?')).toHaveFocus()
    typeTitle('  Havboka ')
    await press('Add book')
    await wait(100)
    expect(server.books).toEqual([newBook(1, 'Havboka')])
    expect(screen.getByRole('button', { name: 'Change book: Havboka' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('is chosen at once when it was added from the dive', async () => {
    await openApp()
    await press('Change book: Månebok')
    await press('Add a book')
    typeTitle('Havboka')
    await press('Add book')
    await wait(100)
    await press('Start')
    await finishPageAfter(60)
    expect(server.readings.at(-1)?.bookId).toBe(4)
  })

  it('keeps the title when adding it fails, and can be given up', async () => {
    await openApp()
    await press('Change book: Månebok')
    await press('Add a book')
    await press('Add book')
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a book title.')
    typeTitle('Havboka')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    server.trouble = 'offline'
    await press('Add book')
    await wait()
    expect(screen.getByRole('alert')).toHaveTextContent('Could not add the book. Try again.')
    expect(screen.getByLabelText('What is the book called?')).toHaveValue('Havboka')
    await press('Cancel')
    await wait(100)
    expect(screen.getByRole('button', { name: 'Change book: Månebok' })).toBeInTheDocument()
    expect(server.books).toHaveLength(3)
  })
})

it('offers to try again when the server cannot be reached', async () => {
  server.trouble = 'offline'
  await openApp()
  expect(screen.getByRole('alert')).toHaveTextContent('Kunne ikke laste Skill Trail.')
  server.trouble = null
  await press('Prøv igjen')
  await wait()
  expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
})
