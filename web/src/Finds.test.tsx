import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { TAP_GUARD_MS } from './components/Workspace'
import { writeStored } from './device'
import { SHOWN_FINDS_KEY } from './discoveries/logic'
import { animalOn, PASSING_ANIMALS } from './discoveries/passers'
import { fakeDive } from './test/fakeDive'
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

/** Opens the app with this many pages read before today. */
async function openAfter(pages: number) {
  for (let page = 0; page < pages; page += 1) server.read(1, '2026-12-20')
  render(<App />)
  await wait(50)
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const arrive = async (depth: number) => {
  act(() => fakeDive.arrive(depth))
  await wait(TAP_GUARD_MS)
}
const found = () => screen.queryByRole('dialog')?.querySelector('h2')?.textContent ?? null

async function readPage() {
  await wait(TAP_GUARD_MS)
  press('Start')
  await wait(60_000)
  press('Page done')
  await wait()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-21T15:00:00Z'))
  fakeDive.reset()
  server = stubServer()
})

afterEach(async () => {
  await wait()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the animal of the day', () => {
  it('is given to the dive, and named only while it can be seen', async () => {
    await openAfter(5)
    await vi.waitFor(async () => {
      await wait()
      expect(fakeDive.passer).not.toBeNull()
    })
    const { id, name } = animalOn('2026-12-21', 50)!
    expect(fakeDive.passer!.id).toBe(id)
    expect(screen.queryByText(name.en)).toBeNull()
    act(() => fakeDive.events.onPass?.(id))
    expect(screen.getByText(name.en)).toBeVisible()
    act(() => fakeDive.events.onPass?.(null))
    expect(screen.queryByText(name.en)).toBeNull()
  })

  it('is named after the one in the picture, even when another is next', async () => {
    await openAfter(5)
    const today = animalOn('2026-12-21', 50)!
    const other = PASSING_ANIMALS.find((animal) => animal !== today)!
    act(() => fakeDive.events.onPass?.(other.id))
    expect(screen.getByText(other.name.en)).toBeVisible()
    expect(screen.queryByText(today.name.en)).toBeNull()
  })
})

describe('finds on the way down', () => {
  it('come once, after the boat has sunk, and leave the boat waiting meanwhile', async () => {
    await openAfter(5)
    expect(found()).toBeNull()
    await readPage()
    expect(found()).toBeNull()

    await arrive(60)
    expect(found()).toBe('Atlantic puffin')
    expect(fakeDive.active).toBe(false)
    press('Continue')
    expect(found()).toBeNull()
    expect(fakeDive.active).toBe(true)
    expect(screen.getByRole('heading', { level: 1, name: /Depth/ })).toHaveFocus()

    cleanup()
    render(<App />)
    await wait(50)
    expect(found()).toBeNull()
  })

  it('are not there on a page that reached nothing new', async () => {
    writeStored(SHOWN_FINDS_KEY, ['uss-monitor'])
    await openAfter(7)
    await readPage()
    await arrive(80)
    expect(found()).toBeNull()
    expect(screen.getByText('23 m below')).toBeInTheDocument()
  })

  it('never stand in the way of Start', async () => {
    await openAfter(5)
    await readPage()
    await wait(TAP_GUARD_MS)
    press('Start')
    press('Page done')
    await wait(30_000)
    expect(screen.getByRole('timer')).toBeInTheDocument()
    expect(found()).toBeNull()

    // The page after it reaches another find. The first one waits in the logbook.
    press('Page done')
    await wait()
    await arrive(70)
    expect(found()).toBe('USS Monitor')
    press('Continue')
    expect(found()).toBeNull()
    press(/^Logbook/)
    expect(screen.getAllByText('New')).toHaveLength(3)
  })

  it('do not come up in the middle of a page', async () => {
    await openAfter(5)
    await readPage()
    await wait(TAP_GUARD_MS)
    press('Start')
    await wait(5_000)
    press('Pause')
    await arrive(60)
    expect(found()).toBeNull()
    press('Done for today')
    expect(found()).toBe('Atlantic puffin')
  })

  it('go away again when the page that reached them is corrected', async () => {
    await openAfter(5)
    await readPage()
    server.readings.pop()
    await arrive(60)
    expect(found()).toBe('Atlantic puffin')
    await wait(10 * 60_000)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    await wait(50)
    expect(found()).toBeNull()
  })

  it('wait in the logbook, which the back button closes', async () => {
    await openAfter(6)
    press(/^Logbook \(New\)/)
    expect(window.location.hash).toBe('#/logbook')
    expect(screen.getByRole('heading', { level: 1, name: 'Logbook' })).toHaveFocus()
    const passed = document.querySelector<HTMLElement>('.find-log')!
    expect(within(passed).getAllByRole('listitem')).toHaveLength(3)
    press(/Atlantic puffin/)
    expect(found()).toBe('Atlantic puffin')
    press('Back')
    expect(screen.getAllByText('New')).toHaveLength(2)

    press('To the dive')
    await vi.waitFor(async () => {
      await wait()
      expect(window.location.hash).not.toBe('#/logbook')
    })
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })
})
