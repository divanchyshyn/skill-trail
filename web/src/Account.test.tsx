import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import type { FakeServer } from './demo/fakeServer'
import { readStored, writeStored } from './device'
import { stubServer } from './test/stubServer'

vi.mock('./dive', () => import('./test/fakeDive'))

let server: FakeServer

beforeEach(() => {
  server = stubServer()
})

afterEach(() => vi.unstubAllGlobals())

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

async function openAccount() {
  window.history.replaceState(null, '', '#/account')
  render(<App />)
  await screen.findByRole('heading', { level: 1, name: 'Account' })
}

describe("the reader's own account", () => {
  it('opens from the settings and leads back there', async () => {
    window.history.replaceState(null, '', '#/settings')
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Manage the account' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Account' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/account')
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page')
    press('Settings')
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
  })

  it('changes the password with the old one', async () => {
    await openAccount()
    press('Change password')
    type('Current password', 'something else')
    type('New password', 'nine orange crabs')
    press('Save password')
    expect(await screen.findByRole('alert')).toHaveTextContent('That is not your password.')
    // A wrong password there is not the end of the session.
    type('Current password', server.account.password)
    press('Save password')
    expect(await screen.findByText(/^The password is changed/)).toBeInTheDocument()
    expect(server.account.password).toBe('nine orange crabs')
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
    press('Change password')
    expect(screen.getByLabelText('New password')).toHaveValue('')
    expect(screen.queryByText(/^The password is changed/)).not.toBeInTheDocument()
  })

  it('sends a link to a new address and keeps the old one until then', async () => {
    await openAccount()
    press('Change address')
    type('New email address', ' Reader@example.test ')
    type('Your password', server.account.password)
    press('Send link')
    expect(screen.getByRole('alert')).toHaveTextContent('That is your address already.')
    type('New email address', 'nonsense')
    press('Send link')
    expect(await screen.findByText('That is not an email address.')).toBeInTheDocument()
    type('New email address', 'new@example.test')
    press('Send link')
    expect(await screen.findByText(/sent to new@example.test/)).toBeInTheDocument()
    expect(server.sentTo).toEqual(['new@example.test'])
    expect(screen.getByText('reader@example.test')).toBeInTheDocument()
  })

  it('shows an address that was confirmed on another device', async () => {
    window.history.replaceState(null, '', '#/settings')
    render(<App />)
    expect(await screen.findByText('reader@example.test')).toBeInTheDocument()
    server.account.email = 'new@example.test'
    press('Manage the account')
    expect(await screen.findByText('new@example.test')).toBeInTheDocument()
  })

  it.each([
    [0, 'No other device was signed in.'],
    [1, '1 other device is signed out.'],
    [3, '3 other devices are signed out.'],
  ])('signs out %i other devices', async (count, text) => {
    server.otherDevices = count
    await openAccount()
    press('Sign out other devices')
    expect(await screen.findByText(text)).toBeInTheDocument()
  })

  it('deletes everything with the password, and forgets it here too', async () => {
    await openAccount()
    press('Delete the account')
    type('Your password', 'something else')
    press('Delete everything')
    expect(await screen.findByRole('alert')).toHaveTextContent('That is not your password.')
    press('Cancel')
    expect(screen.queryByLabelText('Your password')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete the account' })).toHaveFocus()
    writeStored('book', { bookId: 1, after: null })
    press('Delete the account')
    expect(screen.getByLabelText('Your password')).toHaveFocus()
    type('Your password', server.account.password)
    press('Delete everything')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('The account is deleted.')
    expect(readStored('account')).toBe(0)
    expect(readStored('book')).toBeNull()
  })

  it("does not offer to delete the administrator's", async () => {
    server.account.admin = true
    await openAccount()
    expect(screen.getByText(/This is the administrator’s account/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete the account' })).not.toBeInTheDocument()
  })
})
