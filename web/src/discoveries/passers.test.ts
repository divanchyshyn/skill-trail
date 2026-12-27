import { describe, expect, it } from 'vitest'

import { CREATURES } from '../dive/creatures'
import { JELLIES, SHOALS } from './companions'
import { COMPANION_SOURCES } from './companionSources'
import { PASSING_ANIMALS } from './passers'
import { PASSER_SOURCES } from './passerSources'
import { nameOf, visitorsOn } from './visitors'

const daysFrom = (count: number) =>
  Array.from({ length: count }, (_, day) =>
    new Date(Date.UTC(2026, 11, 20 + day)).toISOString().slice(0, 10),
  )

const COMPANIONS = [...SHOALS, ...JELLIES]

describe('the animals that pass', () => {
  it('each have a body, and a source for their depths', () => {
    const ids = PASSING_ANIMALS.map((animal) => animal.id).sort()
    expect(new Set(ids).size).toBe(ids.length)
    expect(Object.keys(CREATURES).sort()).toEqual(ids)
    expect(Object.keys(PASSER_SOURCES).sort()).toEqual(ids)
    for (const id of ids) {
      const { depth, outline, author, licence } = PASSER_SOURCES[id]
      expect(depth).toMatch(/^https:\/\//)
      if (!outline) continue
      expect(outline).toMatch(/^https:\/\/www\.phylopic\.org\/images\/[0-9a-f-]{36}$/)
      expect(author && licence).toBeTruthy()
    }
  })

  it.each(PASSING_ANIMALS)('$id is shown only where it is known to live', ({ id, from, to }) => {
    const [highest, deepest] = PASSER_SOURCES[id].known
    expect(from).toBeGreaterThanOrEqual(highest)
    expect(to).toBeLessThanOrEqual(deepest)
  })
})

describe('the small animals', () => {
  it('has a source for each, and an id that no other animal has', () => {
    const ids = COMPANIONS.map(({ id }) => id)
    expect(Object.keys(COMPANION_SOURCES).sort()).toEqual([...ids].sort())
    expect(new Set([...ids, ...PASSING_ANIMALS.map(({ id }) => id)]).size).toBe(ids.length + PASSING_ANIMALS.length)
    ids.forEach((id) => expect(COMPANION_SOURCES[id].depth).toMatch(/^https:\/\//))
  })

  it.each(COMPANIONS)('$id is shown only where it is known to live', ({ id, from, to }) => {
    const [highest, deepest] = COMPANION_SOURCES[id].known
    expect(from).toBeGreaterThanOrEqual(highest)
    expect(to).toBeLessThanOrEqual(deepest)
  })
})

describe('those who come to the boat', () => {
  const idsOn = (date: string, depth: number) => visitorsOn(date, depth).map(({ id }) => id)

  it('are everybody who lives there, and somebody at every depth down to the deepest trench', () => {
    for (let depth = 0; depth <= 10_890; depth += 10) {
      const here = [...PASSING_ANIMALS, ...COMPANIONS].filter(({ from, to }) => from <= depth && depth <= to)
      expect(here.length, `${depth} m`).toBeGreaterThan(0)
      expect([...new Set(idsOn('2026-12-21', depth))].sort(), `${depth} m`).toEqual(here.map(({ id }) => id).sort())
    }
  })

  it('are another one first every day, and the same all day', () => {
    for (const depth of [0, 50, 200, 610, 1000, 2300]) {
      const first = daysFrom(8).map((date) => idsOn(date, depth)[0])
      first.slice(1).forEach((id, day) => expect(id, `${depth} m`).not.toBe(first[day]))
      expect(new Set(first).size).toBeGreaterThanOrEqual(4)
    }
    expect(visitorsOn('2026-12-21', 50)).toEqual(visitorsOn('2026-12-21', 50))
  })

  it('are a large animal every second time', () => {
    visitorsOn('2026-12-21', 410).forEach(({ kind }, i) => expect(kind === 'passer').toBe(i % 2 === 0))
  })

  it('have a name in both languages', () => {
    expect(nameOf('torsk', 'nb')).toBe('Torsk')
    expect(nameOf('sild', 'en')).toBe('Atlantic herring')
    expect(nameOf(null, 'nb')).toBeNull()
  })
})
