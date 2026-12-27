import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import type { FakeServer } from './demo/fakeServer'
import { privacyText } from './privacy'
import { stubServer } from './test/stubServer'

vi.mock('./dive', () => import('./test/fakeDive'))

let server: FakeServer

beforeEach(() => {
  server = stubServer()
  server.signedIn = false
})

afterEach(() => vi.unstubAllGlobals())

function open(address: string) {
  window.history.replaceState(null, '', address)
  render(<App />)
}

const heading = (name: string) => screen.findByRole('heading', { level: 1, name })

/** What pressing a link does in a browser. */
function follow(name: string) {
  const address = screen.getByRole('link', { name }).getAttribute('href')!
  act(() => {
    window.history.pushState(null, '', address)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

describe('the privacy page', () => {
  it('opens from an email for somebody without an account, in both languages', async () => {
    server.contact = { name: 'Kari Nordmann', email: 'kari@example.test' }
    open('#/privacy')
    await heading('Personvern')
    expect(await screen.findByText(/^Kari Nordmann driver .* kari@example\.test\.$/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    await heading('Privacy')
    expect(screen.getByText(/^Kari Nordmann runs the app/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await heading('Velkommen tilbake')
    expect(window.location.hash).toBe('#/')
  })

  it('leads back to the invitation it was opened from', async () => {
    server.links.set('abc', { purpose: 'invite', email: 'guest@example.test', language: 'en' })
    open('#/join/abc')
    await heading('Welcome aboard')
    follow('Privacy')
    await heading('Privacy')
    // The server has not been told who runs the app.
    expect(screen.getByText(/^The person who invited you runs the app/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await heading('Welcome aboard')
    expect(window.location.hash).toBe('#/join/abc')
  })

  it('leads back to the account page', async () => {
    server.signedIn = true
    open('#/account')
    await heading('Account')
    follow('Privacy')
    await heading('Privacy')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await heading('Account')
  })

  it('can be read without the server', async () => {
    server.trouble = 'offline'
    open('#/privacy')
    await heading('Personvern')
    await waitFor(() => expect(server.calls).toBeGreaterThan(1))
    expect(screen.getByText(/^Den som inviterte deg, driver appen/)).toBeVisible()
  })

  it('says the same in both languages', () => {
    const contact = { name: null, email: null }
    const shape = (language: 'nb' | 'en') =>
      privacyText(language, contact).sections.map(({ items }) => items.length)
    expect(shape('nb')).toEqual(shape('en'))
  })
})
