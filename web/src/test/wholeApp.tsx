import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'

import App from '../App'
import type { FakeServer } from '../demo/fakeServer'
import { fakeDive } from './fakeDive'
import { stubServer } from './stubServer'

// Tests with the whole app, a made-up server and a clock that moves only when told to.
// A file that uses this has to replace './dive' with './test/fakeDive' itself.

const realTimeout = window.setTimeout

/** For `beforeEach`: a new server, and the time stands still on an afternoon. */
export function startClock(): FakeServer {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-21T15:00:00Z'))
  fakeDive.reset()
  return stubServer()
}

/** For `afterEach`. */
export async function stopClock() {
  await wait()
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
}

/** Lets requests, answers and steps back in the browser history happen, then time pass. */
export async function wait(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => realTimeout(resolve, 2))
    await vi.advanceTimersByTimeAsync(ms)
  })
}

/** Steps back in the browser history take a moment. */
export const until = (check: () => void) =>
  vi.waitFor(async () => {
    await wait()
    check()
  })

export async function openApp(address = '#/') {
  window.history.replaceState(null, '', address)
  render(<App />)
  await wait(50)
}

/** What a reload does: the page goes away, the device's memory stays. */
export async function reloadApp() {
  cleanup()
  render(<App />)
  await wait(50)
}

export const button = (name: string | RegExp) => screen.getByRole('button', { name })

export async function press(name: string | RegExp) {
  fireEvent.click(button(name))
  await wait()
}
