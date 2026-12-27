import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TAP_GUARD_MS } from './components/Workspace'
import type { FakeServer } from './demo/fakeServer'
import { fakeDive } from './test/fakeDive'
import { button, openApp, press, startClock, stopClock, until, wait } from './test/wholeApp'

vi.mock('./dive', () => import('./test/fakeDive'))

let server: FakeServer

const offered = () =>
  within(screen.getByRole('list', { name: 'Choose a part' }))
    .getAllByRole('button')
    .map((option) => option.firstChild?.textContent)
const newPart = () => screen.queryByRole('button', { name: 'New part for the submarine' })
const onBoat = () => fakeDive.looks.at(-1)?.parts

beforeEach(() => {
  server = startClock()
})

afterEach(stopClock)

describe('the way to the Workshop', () => {
  it('opens after the tenth page, once the boat has arrived, and never in the way of Start', async () => {
    server.read(1, '2026-12-20', 1800, 9)
    await openApp()
    expect(newPart()).not.toBeInTheDocument()

    await press('Start')
    await wait(120_000)
    await press('Page done')
    await wait(TAP_GUARD_MS)
    expect(server.readings).toHaveLength(2)
    expect(fakeDive.sails).toEqual([100])
    expect(newPart(), 'the boat is still on its way down').not.toBeInTheDocument()

    act(() => fakeDive.arrive(100))
    expect(newPart()).toBeInTheDocument()
    expect(window.location.hash).not.toBe('#/workshop')

    // It can wait: the next page starts as always.
    await press('Start')
    expect(screen.getByRole('timer')).toBeInTheDocument()
  })

  it('is always open from the settings, and says when the next part comes', async () => {
    server.read(1, '2026-12-20', 1800, 23)
    server.parts = ['light-bar', 'drone']
    await openApp('#/settings')
    await press('Open the Workshop')
    expect(screen.getByRole('heading', { level: 1, name: 'Workshop' })).toHaveFocus()
    expect(screen.getByText('The next part comes at 300 m.')).toBeInTheDocument()
    expect(onBoat()).toEqual(['light-bar', 'drone'])

    await press('To the dive')
    await until(() => expect(screen.queryByRole('heading', { name: 'Workshop' })).not.toBeInTheDocument())
  })
})

describe('choosing a part', () => {
  it('shows a part on the boat before it is mounted for good', async () => {
    server.read(1, '2026-12-20', 1800, 10)
    await openApp()
    await press('New part for the submarine')
    expect(window.location.hash).toBe('#/workshop')
    expect(fakeDive.active).toBe(true)
    expect(offered()).toEqual(['Light bar', 'Robot arm', 'Yellow paint'])
    expect(screen.queryByRole('button', { name: 'Mount it' })).not.toBeInTheDocument()
    expect(fakeDive.focus).toMatchObject({ on: null })

    await press('Light bar')
    expect(onBoat()).toEqual(['light-bar'])
    expect(fakeDive.focus).toMatchObject({ on: 'light-bar' })
    expect(button(/^Light bar/)).toHaveTextContent('Four strong lamps')
    await press('Robot arm')
    expect(onBoat()).toEqual(['robot-arm'])
    expect(server.parts, 'looking is not choosing').toEqual([])

    await press('Mount it')
    expect(server.parts).toEqual(['robot-arm'])
    expect(screen.getByRole('status')).toHaveTextContent('Robot arm')
    expect(onBoat()).toEqual(['robot-arm'])

    await press('To the dive')
    await until(() => expect(button('Start')).toBeInTheDocument())
    expect(fakeDive.focus).toBeNull()
    expect(newPart()).not.toBeInTheDocument()
    expect(onBoat()).toEqual(['robot-arm'])
  })

  it('renews the stored picture of the boat soon after leaving', async () => {
    server.read(1, '2026-12-20', 1800, 10)
    await openApp()
    act(() => fakeDive.events.onReady?.())
    await press('New part for the submarine')
    await press('Yellow paint')
    await press('Mount it')
    await press('To the dive')
    await until(() => expect(button('Start')).toBeInTheDocument())
    const bare = localStorage.getItem('skill-trail.picture')
    expect(bare).toContain(btoa('[]'))
    await wait(1_000)
    expect(localStorage.getItem('skill-trail.picture')).toContain(btoa('["yellow-paint"]'))
  })

  it('leaves a part that was only looked at when the choice is put off', async () => {
    server.read(1, '2026-12-20', 1800, 10)
    await openApp()
    await press('New part for the submarine')
    await press('Yellow paint')
    await press('Later')
    await until(() => expect(newPart()).toBeInTheDocument())
    expect(onBoat()).toEqual([])
    expect(server.parts).toEqual([])
  })

  it('offers several waiting choices one after another', async () => {
    server.read(1, '2026-12-20', 3600, 34)
    await openApp('#/workshop')
    expect(screen.getByText('3 choices are waiting')).toBeInTheDocument()
    await press('Light bar')
    await press('Mount it')
    await press('Next part')
    expect(screen.getByText('2 choices are waiting')).toBeInTheDocument()
    expect(offered()).toEqual(['Underwater drone', 'Camera mast', 'Tilting thrusters'])
    await press('Camera mast')
    await press('Mount it')
    await press('Next part')
    await press('Bow stripes')
    await press('Mount it')
    expect(server.parts).toEqual(['light-bar', 'camera-mast', 'bow-stripes'])
    expect(screen.queryByRole('button', { name: 'Next part' })).not.toBeInTheDocument()
  })

  it('keeps the choice open when the network fails, and works the second time', async () => {
    server.read(1, '2026-12-20', 1800, 10)
    await openApp('#/workshop')
    await press('Light bar')
    server.trouble = 'offline'
    await press('Mount it')
    expect(screen.getByRole('alert')).toHaveTextContent('Try again')
    expect(offered()).toHaveLength(3)

    server.trouble = null
    await press('Mount it')
    expect(server.parts).toEqual(['light-bar'])
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows what is true now when another device has used the choice', async () => {
    server.read(1, '2026-12-20', 1800, 10)
    await openApp('#/workshop')
    await press('Light bar')
    server.parts = ['yellow-paint']
    await press('Mount it')
    await wait(50)
    expect(server.parts).toEqual(['yellow-paint'])
    expect(onBoat()).toEqual(['yellow-paint'])
    expect(screen.getByText('The next part comes at 200 m.')).toBeInTheDocument()
  })

  it('works without the 3D picture', async () => {
    server.read(1, '2026-12-20', 1800, 10)
    await openApp('#/workshop')
    act(() => fakeDive.events.onFailure?.())
    await press('Light bar')
    await press('Mount it')
    expect(server.parts).toEqual(['light-bar'])
  })
})

describe('the name', () => {
  const type = (name: string) =>
    fireEvent.change(screen.getByLabelText('What is the submarine called?'), { target: { value: name } })

  it('is painted on the boat, can be changed, and disappears when it is empty', async () => {
    await openApp('#/workshop')
    await press('Name the submarine')
    expect(fakeDive.focus).toMatchObject({ on: 'name' })
    type('  Nautilus ')
    await press('Save')
    expect(server.submarineName).toBe('Nautilus')
    expect(fakeDive.looks.at(-1)?.name).toBe('Nautilus')
    expect(screen.getByRole('status')).toHaveTextContent('Nautilus')

    cleanup()
    await openApp('#/workshop')
    await press('Change the name')
    expect(screen.getByLabelText('What is the submarine called?')).toHaveValue('Nautilus')
    type('')
    await press('Save')
    expect(server.submarineName).toBeNull()
    expect(button('Name the submarine')).toBeInTheDocument()
  })

  it('can be typed while the part before it is still being mounted', async () => {
    server.read(1, '2026-12-20', 1800, 10)
    await openApp('#/workshop')
    await press('Light bar')
    fireEvent.click(button('Mount it'))
    fireEvent.click(button('Name the submarine'))
    type('Nautilus')
    await wait()
    expect(server.parts).toEqual(['light-bar'])
    expect(screen.getByLabelText('What is the submarine called?')).toHaveValue('Nautilus')
    await press('Save')
    expect(server.submarineName).toBe('Nautilus')
  })

  it('has to fit on the hull', async () => {
    await openApp('#/workshop')
    await press('Name the submarine')
    type('a'.repeat(25))
    await press('Save')
    expect(screen.getByRole('alert')).toHaveTextContent('24 characters')
    expect(server.submarineName).toBeNull()
  })
})
