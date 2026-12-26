import { act, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TAP_GUARD_MS } from './components/Workspace'
import type { FakeServer } from './demo/fakeServer'
import { writeStored } from './device'
import { SHOWN_FINDS_KEY } from './discoveries/logic'
import { companyOn, SHOALS } from './discoveries/companions'
import { animalsOn, PASSING_ANIMALS } from './discoveries/passers'
import { fakeDive } from './test/fakeDive'
import { openApp, press, reloadApp, startClock, stopClock, until, wait } from './test/wholeApp'

vi.mock('./dive', () => import('./test/fakeDive'))

let server: FakeServer

/** Opens the app with this many pages read before today. */
async function openAfter(pages: number) {
  for (let page = 0; page < pages; page += 1) server.read(1, '2026-12-20')
  await openApp()
}

const arrive = async (depth: number) => {
  act(() => fakeDive.arrive(depth))
  await wait(TAP_GUARD_MS)
}
const found = () => screen.queryByRole('dialog')?.querySelector('h2')?.textContent ?? null

async function readPage() {
  await wait(TAP_GUARD_MS)
  await press('Start')
  await wait(60_000)
  await press('Page done')
}

beforeEach(() => {
  server = startClock()
})

afterEach(stopClock)

describe('the animals around the boat', () => {
  it('are given to the dive, and named only while they can be seen', async () => {
    await openAfter(5)
    await until(() => expect(fakeDive.passer).not.toBeNull())
    const [{ id, name }] = animalsOn('2026-12-21', 50)
    expect(fakeDive.passer!.id).toBe(id)
    expect(screen.queryByText(name.en)).toBeNull()
    act(() => fakeDive.events.onPass?.(id))
    expect(screen.getByText(name.en)).toBeVisible()
    act(() => fakeDive.events.onPass?.(null))
    expect(screen.queryByText(name.en)).toBeNull()
  })

  it('are named after the one in the picture, even when another is next', async () => {
    await openAfter(5)
    const [today] = animalsOn('2026-12-21', 50)
    const other = PASSING_ANIMALS.find((animal) => animal !== today)!
    act(() => fakeDive.events.onPass?.(other.id))
    expect(screen.getByText(other.name.en)).toBeVisible()
    expect(screen.queryByText(today.name.en)).toBeNull()
  })

  it('take turns, and start over when everybody has passed', async () => {
    await openAfter(5)
    const all = animalsOn('2026-12-21', 50).map(({ id }) => id)
    expect(all.length).toBeGreaterThan(3)
    for (const id of [...all, all[0]]) {
      expect(fakeDive.passer!.id).toBe(id)
      act(() => fakeDive.events.onPass?.(id))
      act(() => fakeDive.events.onPass?.(null))
    }
  })

  it('stay around it too, and are named after the one that passes', async () => {
    await openAfter(5)
    const company = companyOn('2026-12-21', 50)
    await until(() => expect(fakeDive.company).toEqual(company))
    const shoal = SHOALS.find(({ id }) => id === company.shoal!.id)!
    const [passer] = animalsOn('2026-12-21', 50)
    act(() => fakeDive.events.onCompany?.([shoal.id]))
    act(() => fakeDive.events.onPass?.(passer.id))
    expect(screen.getByText(passer.name.en).closest('ul')).toHaveTextContent(passer.name.en + shoal.name.en)
    act(() => fakeDive.events.onCompany?.([]))
    expect(screen.queryByText(shoal.name.en)).toBeNull()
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
    await press('Continue')
    expect(found()).toBeNull()
    expect(fakeDive.active).toBe(true)
    expect(screen.getByRole('heading', { level: 1, name: /Depth/ })).toHaveFocus()

    await reloadApp()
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
    await press('Start')
    await press('Page done')
    await wait(30_000)
    expect(screen.getByRole('timer')).toBeInTheDocument()
    expect(found()).toBeNull()

    // The page after it reaches another find. The first one waits in the logbook.
    await press('Page done')
    await arrive(70)
    expect(found()).toBe('USS Monitor')
    await press('Continue')
    expect(found()).toBeNull()
    await press(/^Logbook/)
    expect(screen.getAllByText('New')).toHaveLength(3)
  })

  it('do not come up in the middle of a page', async () => {
    await openAfter(5)
    await readPage()
    await wait(TAP_GUARD_MS)
    await press('Start')
    await wait(5_000)
    await press('Pause')
    await arrive(60)
    expect(found()).toBeNull()
    await press('Done for today')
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
    await press(/^Logbook \(New\)/)
    expect(window.location.hash).toBe('#/logbook')
    expect(screen.getByRole('heading', { level: 1, name: 'Logbook' })).toHaveFocus()
    const passed = document.querySelector<HTMLElement>('.find-log')!
    expect(within(passed).getAllByRole('listitem')).toHaveLength(3)
    await press(/Atlantic puffin/)
    expect(found()).toBe('Atlantic puffin')
    await press('Back')
    expect(screen.getAllByText('New')).toHaveLength(2)

    await press('To the dive')
    await until(() => expect(window.location.hash).not.toBe('#/logbook'))
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })
})
