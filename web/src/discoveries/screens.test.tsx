import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { FINDS } from './finds'
import { FindScreen } from './FindScreen'
import { Logbook } from './Logbook'

const troll = FINDS.find((find) => find.id === 'troll-a')!

describe('the find', () => {
  it('shows depth, name, fact and who took the photo', () => {
    render(<FindScreen find={troll} language="nb" onClose={() => undefined} />)
    expect(screen.getByRole('heading', { name: 'Troll A' })).toHaveFocus()
    expect(screen.getByText('Nytt funn')).toBeVisible()
    expect(screen.getByText(/^303/)).toBeVisible()
    expect(screen.getByText(troll.fact.nb)).toBeVisible()
    expect(screen.getByRole('figure')).toHaveTextContent(
      'Foto: Tommy Ellingsen, Norsk olje og gass / CC BY-SA 2.0',
    )
  })

  it('has no read-aloud button when there is no voice', () => {
    render(<FindScreen find={troll} language="en" onClose={() => undefined} />)
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Continue'])
  })

  it('goes back when it was opened from the logbook', () => {
    const close = vi.fn()
    render(<FindScreen find={troll} language="nb" again onClose={close} />)
    expect(screen.queryByText('Nytt funn')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tilbake' }))
    expect(close).toHaveBeenCalledOnce()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(close).toHaveBeenCalledTimes(2)
  })
})

describe('the logbook', () => {
  it('lists what was passed, deepest last, and marks what was not seen yet', () => {
    const open = vi.fn()
    render(<Logbook depth={65} language="nb" shown={new Set(['aquarius'])} onOpen={open} />)
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((row) => within(row).getByText(/ m$/).textContent)).toEqual([
      '19 m',
      '32 m',
      '60 m',
    ])
    expect(within(rows[0]).queryByText('Ny')).toBeNull()
    expect(within(rows[2]).getByText('Ny')).toBeVisible()
    fireEvent.click(within(rows[2]).getByRole('button'))
    expect(open).toHaveBeenCalledWith(FINDS[2])
  })

  it('says so when nothing has been passed', () => {
    render(<Logbook depth={0} language="en" shown={new Set()} onOpen={() => undefined} />)
    expect(screen.getByText('The first find is a little deeper.')).toBeVisible()
  })
})
