import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountDive } from './index'
import { createOverlay, headingText } from './overlay'
import type { DiveReading } from './scene'

const reading = (change: Partial<DiveReading> = {}): DiveReading => ({
  depth: 15,
  heading: 42,
  lampsOn: false,
  diving: false,
  ...change,
})

function setUp() {
  const actions = { onDive: vi.fn(), onHalt: vi.fn(), onJump: vi.fn(), onLamps: vi.fn() }
  const host = document.createElement('div')
  document.body.append(host)
  const overlay = createOverlay(host, actions)
  const button = (name: string): HTMLButtonElement => {
    const found = [...host.querySelectorAll('button')].find((item) => item.textContent === name)
    if (!found) throw new Error(`no button "${name}"`)
    return found
  }
  return { actions, host, overlay, button }
}

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('instrument overlay', () => {
  it('shows depth, heading and lamp state', () => {
    const { host, overlay, button } = setUp()
    overlay.show(reading({ depth: 90, heading: 7, lampsOn: true }))
    expect(host.querySelector('.dive-depth')?.textContent).toBe('Dybde90m')
    expect(host.querySelector('.dive-heading')?.textContent).toBe('Kurs007°')
    expect(button('Lys på').getAttribute('aria-pressed')).toBe('true')
    expect(button('90 m').getAttribute('aria-pressed')).toBe('true')
    expect(button('15 m').getAttribute('aria-pressed')).toBe('false')
  })

  it('jumps to a depth and switches the lamps', () => {
    const { actions, overlay, button } = setUp()
    overlay.show(reading())
    button('600 m').click()
    expect(actions.onJump).toHaveBeenCalledWith(600)
    button('Lys av').click()
    expect(actions.onLamps).toHaveBeenLastCalledWith(true)
    overlay.show(reading({ lampsOn: true }))
    button('Lys på').click()
    expect(actions.onLamps).toHaveBeenLastCalledWith(false)
  })

  it('starts the dive, and stops it while it runs', () => {
    const { actions, overlay, button } = setUp()
    overlay.show(reading())
    button('Start dykk').click()
    expect(actions.onDive).toHaveBeenCalledOnce()
    overlay.show(reading({ depth: 48, diving: true }))
    button('Stopp').click()
    expect(actions.onHalt).toHaveBeenCalledOnce()
    expect(actions.onDive).toHaveBeenCalledOnce()
  })

  it('reports the frame rate with the size it was drawn at', () => {
    const { host, overlay } = setUp()
    overlay.showFrameRate({ current: 58, lowest: null }, { width: 721, height: 1601 })
    expect(host.querySelector('.dive-rate')?.textContent).toBe('58 bilder/s · 721×1601')
    overlay.showFrameRate({ current: 58, lowest: 41 }, { width: 721, height: 1601 })
    expect(host.querySelector('.dive-rate')?.textContent).toBe('58 bilder/s · lavest 41 · 721×1601')
  })

  it('writes headings with three digits', () => {
    expect(headingText(0)).toBe('000°')
    expect(headingText(359.6)).toBe('000°')
    expect(headingText(-5)).toBe('355°')
  })
})

describe('without WebGL', () => {
  it('says so instead of showing an empty picture, and cleans up', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const host = document.createElement('div')
    document.body.append(host)
    const mounted = mountDive(host)
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Gjør klar ubåten')
    await vi.waitFor(() => expect(host.querySelector('[role="status"]')?.textContent).toContain('Kan ikke vise 3D'))
    expect(host.querySelector<HTMLElement>('[role="status"]')?.hidden).toBe(false)
    expect(host.querySelector('canvas')).toBeNull()
    mounted.dispose()
    expect(host.childElementCount).toBe(0)
  })
})
