import { Group, Texture } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { observatory } from './observatory'
import { createStation, printOf } from './station'
import { createStationInWater, placeOf } from './stationInWater'
import { createWaterUniforms } from './waterShader'

vi.mock('./station', () => ({ createStation: vi.fn(), printOf: vi.fn() }))

const AT_30 = { depth: 30, title: 'Månebok', cover: null }
const AT_50 = { depth: 50, title: 'Boka om broer', cover: '/cover' }
const model = { group: new Group(), setPrint: vi.fn(), setShown: vi.fn(), dispose: vi.fn() }

function build() {
  const station = createStationInWater(observatory, {
    water: createWaterUniforms(),
    breathe: async () => undefined,
    keepOff: (depth) => Math.max(5, depth),
    add: async () => undefined,
  })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
  /** Lets the boat stay at this depth for so long. */
  const rest = (drawn: number, seconds: number, still = false) => station.update(drawn, seconds, true, still)
  return { station, settle, rest }
}
const shown = () => model.setShown.mock.lastCall as [near: number, awake: number]

beforeEach(() => {
  vi.clearAllMocks()
  model.group.visible = false
  vi.mocked(createStation).mockResolvedValue(model)
  vi.mocked(printOf).mockImplementation(async () => ({ texture: new Texture(), width: 3, height: 4 }))
})

describe('the station in the water', () => {
  it('is built only when a book needs one, and comes out of the dark', async () => {
    const { station, settle, rest } = build()
    station.set(null)
    rest(30, 1)
    expect(createStation).not.toHaveBeenCalled()

    station.set(AT_30)
    await settle()
    rest(30, 0.5)
    expect(model.group.visible).toBe(true)
    const early = shown()[1]
    rest(30, 0.5)
    expect(shown()[1]).toBeGreaterThan(early)
    rest(30, 10)
    expect(shown()).toEqual([1, 1])
  })

  it('stays behind with its lights on when the boat sinks, and rises in the picture', async () => {
    const { station, settle, rest } = build()
    station.set(AT_30)
    await settle()
    rest(30, 10)
    const height = model.group.position.y
    station.set(null)
    station.update(36, 1, false, false)
    expect(model.group.position.y).toBeCloseTo(height + 6)
    expect(shown()[0]).toBeLessThan(1)
    expect(shown()[1]).toBe(1)
    station.update(40, 1, false, false)
    expect(model.group.visible).toBe(false)
  })

  it('goes dark when the finish is taken back', async () => {
    const { station, settle, rest } = build()
    station.set(AT_30)
    await settle()
    rest(30, 10)
    station.set(null)
    expect(station.view()).toBeNull()
    rest(30, 0.5)
    expect(shown()[1]).toBeLessThan(1)
    expect(model.group.visible).toBe(true)
    rest(30, 5)
    expect(model.group.visible).toBe(false)
  })

  it('is one model that changes its place and its cover', async () => {
    const { station, settle, rest } = build()
    station.set(AT_30)
    await settle()
    rest(30, 10)
    station.set(AT_50)
    await settle()
    rest(50, 1)
    rest(50, 10)
    expect(createStation).toHaveBeenCalledOnce()
    expect(printOf).toHaveBeenLastCalledWith('Boka om broer', '/cover')
    expect(model.setPrint).toHaveBeenCalledTimes(2)
    expect(shown()).toEqual([1, 1])
  })

  it('throws away a cover that came too late', async () => {
    const { station, settle, rest } = build()
    const late = new Texture()
    const thrown = vi.fn()
    late.addEventListener('dispose', thrown)
    vi.mocked(printOf).mockResolvedValueOnce({ texture: late, width: 3, height: 4 })
    station.set(AT_30)
    station.set(null)
    await settle()
    rest(30, 1)
    expect(thrown).toHaveBeenCalledOnce()
    expect(model.group.visible).toBe(false)
  })

  it('is there at once when nothing should move', async () => {
    const { station, settle, rest } = build()
    station.set(AT_30)
    await settle()
    rest(30, 0, true)
    expect(shown()).toEqual([1, 1])
    station.set(null)
    rest(30, 0, true)
    expect(model.group.visible).toBe(false)
  })
})

describe('where a station stands', () => {
  it('is above the boat, and under the waves', () => {
    expect(placeOf(observatory, 400).position[1]).toBeGreaterThan(3)
    expect(placeOf(observatory, 40).position[1], 'higher, because the camera looks up').toBeGreaterThan(
      placeOf(observatory, 400).position[1],
    )
    for (const drawn of [5, 10, 20]) {
      const highest = placeOf(observatory, drawn).position[1] + observatory.max.y
      expect(highest).toBeLessThan(drawn)
    }
  })
})
