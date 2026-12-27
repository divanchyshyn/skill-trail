import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { api } from './api'
import { MADE_UP_EDITIONS } from './demo/editions'
import { newBook } from './demo/fakeServer'
import { stubServer } from './test/stubServer'
import { fakeDive } from './test/fakeDive'

vi.mock('./dive', () => import('./test/fakeDive'))

let server: ReturnType<typeof stubServer>

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const [bridges, moon] = MADE_UP_EDITIONS

async function open(address = '#/dive') {
  window.history.replaceState(null, '', address)
  render(<App />)
}

async function addBook(title: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'Add a book' }))
  fireEvent.change(screen.getByLabelText('What is the book called?'), { target: { value: title } })
  press('Add book')
}

beforeEach(() => {
  fakeDive.reset()
  server = stubServer()
  server.editions = MADE_UP_EDITIONS
})

/** Leaving a screen steps back in the browser history, which takes a moment. */
const settled = () => waitFor(() => expect(window.location.hash).not.toBe('#/new-book'))

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await settled()
})

describe('a new book from the dive', () => {
  beforeEach(() => {
    server.books = []
  })

  it('gets the cover that is picked', async () => {
    await open()
    await addBook('Boka om broer')
    expect(await screen.findByRole('heading', { name: 'Which cover does it have?' })).toHaveFocus()
    fireEvent.click(await screen.findByRole('button', { name: 'Boka om broer 2019 · 64 pages' }))
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(server.books).toEqual([
      { ...newBook(1, 'Boka om broer'), cover: bridges.preview, pages: 64 },
    ])
  })

  it('is ready to read without one', async () => {
    await open()
    await addBook('Boka om broer')
    fireEvent.click(await screen.findByRole('button', { name: 'None of these' }))
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(server.books).toEqual([newBook(1, 'Boka om broer')])
  })

  it('says when the account has no room for it', async () => {
    await open()
    server.trouble = 'no-room'
    await addBook('Boka om broer')
    expect(await screen.findByRole('alert')).toHaveTextContent(/^There is no room for more books/)
    server.trouble = null
    press('Add book')
    fireEvent.click(await screen.findByRole('button', { name: 'None of these' }))
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('asks nothing when the library has nothing or does not answer', async () => {
    await open()
    await addBook('Helt ukjent')
    expect(
      await screen.findByRole('button', { name: 'Change book: Helt ukjent' }),
    ).toBeInTheDocument()
    await settled()

    server.trouble = 'no-library'
    press('Change book: Helt ukjent')
    await addBook('Månebok')
    expect(await screen.findByRole('button', { name: 'Change book: Månebok' })).toBeInTheDocument()
    expect(server.books.map((book) => book.cover)).toEqual([null, null])
  })

  it('need not wait for the library, and a late answer changes nothing', async () => {
    let answer: (editions: typeof MADE_UP_EDITIONS) => void = () => undefined
    vi.spyOn(api, 'findCovers').mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await open()
    await addBook('Månebok')
    expect(await screen.findByRole('heading', { name: 'Looking for the cover …' })).toHaveFocus()
    press('Skip')
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
    const steps = window.history.length
    await act(async () => answer([]))
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(window.location.hash).not.toBe('#/new-book')
    expect(window.history.length).toBe(steps)
  })

  it('can try again when the picture could not be saved', async () => {
    await open()
    await addBook('Månebok')
    const choice = await screen.findByRole('button', { name: /^Månebok/ })
    server.trouble = 'offline'
    fireEvent.click(choice)
    expect(await screen.findByRole('alert')).toHaveTextContent('That did not work. Try again.')
    server.trouble = null
    fireEvent.click(choice)
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
    expect(server.books[0].cover).toBe(moon.preview)
  })
})

describe('covers on the books page', () => {
  it('makes one change at a time', async () => {
    server.books[0].cover = moon.preview
    let done: (book: ReturnType<typeof newBook>) => void = () => undefined
    const choose = vi
      .spyOn(api, 'chooseCover')
      .mockReturnValue(new Promise((resolve) => (done = resolve)))
    const remove = vi.spyOn(api, 'removeCover')
    await open('#/books')
    fireEvent.click(await screen.findByRole('button', { name: 'Change cover: Månebok' }))
    const choice = await screen.findByRole('button', { name: /^Månebok/ })
    fireEvent.click(choice)
    fireEvent.click(choice)
    press('Remove the cover')
    expect(choose).toHaveBeenCalledTimes(1)
    expect(remove).not.toHaveBeenCalled()
    await act(async () => done(newBook(1, 'Månebok')))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('finds, changes and removes a cover, and shows how much has been read', async () => {
    server.read(1, '2026-12-20', 200, 12)
    await open('#/books')
    fireEvent.click(await screen.findByRole('button', { name: 'Find cover: Månebok' }))
    const sheet = await screen.findByRole('dialog', { name: 'Cover' })
    expect(within(sheet).queryByRole('button', { name: 'Remove the cover' })).not.toBeInTheDocument()
    fireEvent.click(await within(sheet).findByRole('button', { name: /^Månebok/ }))

    const slot = await screen.findByRole('button', { name: 'Change cover: Månebok' })
    expect(slot.querySelector('img')).toHaveAttribute('src', moon.preview)
    expect(screen.getByText('12 of 48 pages read')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Another title can be looked for. The library does not know how long this one is.
    fireEvent.click(slot)
    fireEvent.change(screen.getByLabelText('Title to look for'), { target: { value: 'skogens' } })
    press('Search')
    fireEvent.click(await screen.findByRole('button', { name: /^Skogens spor/ }))
    await waitFor(() => expect(server.books[0].cover).toBe(MADE_UP_EDITIONS[3].preview))
    await waitFor(() => expect(screen.queryByText(/pages read/)).not.toBeInTheDocument())
    expect(server.books[0].title).toBe('Månebok')

    fireEvent.click(screen.getByRole('button', { name: 'Change cover: Månebok' }))
    press('Remove the cover')
    expect(await screen.findByRole('button', { name: 'Find cover: Månebok' })).toBeInTheDocument()
    expect(server.books[0].cover).toBeNull()
  })

  it('says when there is nothing, and when the library does not answer', async () => {
    server.books = [newBook(1, 'Helt ukjent')]
    await open('#/books')
    fireEvent.click(await screen.findByRole('button', { name: 'Find cover: Helt ukjent' }))
    expect(await screen.findByText(/^No cover found/)).toBeInTheDocument()

    server.trouble = 'no-library'
    press('Search')
    expect(await screen.findByRole('alert')).toHaveTextContent(/not answering right now/)
    server.trouble = null
    fireEvent.change(screen.getByLabelText('Title to look for'), { target: { value: 'Månebok' } })
    press('Search')
    expect(await screen.findByRole('button', { name: /^Månebok/ })).toBeInTheDocument()
  })
})
