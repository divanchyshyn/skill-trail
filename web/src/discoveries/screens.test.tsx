import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { copyFor } from '../i18n'
import { FINDS } from './finds'
import { FindsBar } from './FindsBar'
import { FindScreen, SLIP_MS } from './FindScreen'
import { Logbook } from './Logbook'

const troll = FINDS.find((find) => find.id === 'troll-a')!

afterEach(() => vi.useRealTimers())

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
  })

  it('does not close on a tap that was meant for Start', () => {
    vi.useFakeTimers()
    const close = vi.fn()
    render(<FindScreen find={troll} language="nb" onClose={close} />)
    fireEvent.click(screen.getByRole('button', { name: 'Videre' }))
    expect(close).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(SLIP_MS))
    fireEvent.click(screen.getByRole('button', { name: 'Videre' }))
    expect(close).toHaveBeenCalledOnce()
  })

  it('closes when the browser closes the panel, as Escape and the back button do', () => {
    const close = vi.fn()
    render(<FindScreen find={troll} language="nb" onClose={close} />)
    const panel = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Troll A' })
    panel.close()
    fireEvent(panel, new Event('close'))
    expect(close).toHaveBeenCalledOnce()
  })
})

describe('the logbook', () => {
  const logbook = (depth: number, shown: string[] = []) => {
    const props = { onShown: vi.fn(), onVisit: vi.fn(), onBack: vi.fn() }
    render(
      <Logbook
        copy={copyFor('nb')}
        language="nb"
        depth={depth}
        stations={[]}
        shown={new Set(shown)}
        {...props}
      />,
    )
    return props
  }

  it('lists what was passed, deepest last, and marks what was not seen yet', () => {
    const { onShown } = logbook(65, ['aquarius'])
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((row) => within(row).getByText(/ m$/).textContent)).toEqual([
      '19 m',
      '32 m',
      '60 m',
    ])
    expect(within(rows[0]).queryByText('Ny')).toBeNull()
    expect(within(rows[2]).getByText('Ny')).toBeVisible()

    fireEvent.click(within(rows[2]).getByRole('button'))
    expect(onShown).toHaveBeenCalledWith(FINDS[2])
    fireEvent.click(screen.getByRole('button', { name: 'Tilbake' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says so when nothing has been passed, and leads back', () => {
    const { onBack } = logbook(0)
    expect(screen.getByText('Det første funnet er litt dypere.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Til dykket' }))
    expect(onBack).toHaveBeenCalledOnce()
  })
})

describe('under the boat', () => {
  const bar = (depth: number, shown: string[] = [], guarded = false) => {
    const open = vi.fn()
    const view = render(
      <FindsBar
        depth={depth}
        language="nb"
        shown={new Set(shown)}
        hasStations={false}
        guarded={guarded}
        onLogbook={open}
      />,
    )
    return { open, view }
  }

  it('says how far down the next find is, and never what it is', () => {
    const { view } = bar(40)
    expect(screen.getByText('20 m under')).toBeVisible()
    expect(view.container).not.toHaveTextContent('Lunde')
  })

  it('has no sonar contact in empty water, and no logbook before the first find', () => {
    bar(620)
    expect(screen.queryByText(/under$/)).toBeNull()
    expect(screen.getByRole('button', { name: /^Loggbok/ })).toBeVisible()
    bar(10)
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('opens the logbook, and says when something in it is new', () => {
    const { open } = bar(20)
    fireEvent.click(screen.getByRole('button', { name: 'Loggbok (Ny)' }))
    expect(open).toHaveBeenCalledOnce()
  })

  it('ignores a tap right after a finished page', () => {
    const { open } = bar(20, ['aquarius'], true)
    fireEvent.click(screen.getByRole('button', { name: 'Loggbok' }))
    expect(open).not.toHaveBeenCalled()
  })
})
