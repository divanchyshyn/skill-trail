import { describe, expect, it } from 'vitest'

import { CREATURES } from '../dive/creatures'
import { companyOn, JELLIES, SHOALS } from './companions'
import { COMPANION_SOURCES } from './companionSources'
import { animalsOn, PASSING_ANIMALS } from './passers'
import { PASSER_SOURCES } from './passerSources'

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

  it('come in another order every day, and in the same one all day', () => {
    for (const depth of [0, 50, 200, 610, 1000, 2300]) {
      const week = daysFrom(8).map((date) => animalsOn(date, depth).map(({ id }) => id))
      week.slice(1).forEach((ids, day) => expect(ids[0], `${depth} m`).not.toBe(week[day][0]))
      expect(new Set(week.map(([first]) => first)).size).toBeGreaterThanOrEqual(4)
      // Everybody who lives there gets a turn.
      week.forEach((ids) => expect([...ids].sort()).toEqual([...week[0]].sort()))
    }
    expect(animalsOn('2026-12-21', 50)).toEqual(animalsOn('2026-12-21', 50))
  })

  it('are not there where nothing is known to swim', () => {
    expect(animalsOn('2026-12-21', 9000)).toEqual([])
  })
})

describe('the company of the boat', () => {
  it('has a source for each, and names that no other animal has as its id', () => {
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

  it('is there at every depth, down to the bottom of the deepest trench', () => {
    for (let depth = 0; depth <= 10_890; depth += 10) {
      const { shoal, jellies } = companyOn('2026-12-21', depth)
      expect(shoal || jellies.length > 0, `${depth} m`).toBeTruthy()
    }
  })

  it('is two different kinds of jellies at most, and another school the next day', () => {
    for (const date of daysFrom(6)) {
      const kinds = companyOn(date, 150).jellies.map(({ id }) => id)
      expect(kinds).toHaveLength(2)
      expect(new Set(kinds).size).toBe(2)
    }
    const [today, tomorrow] = daysFrom(2).map((date) => companyOn(date, 150).shoal?.id)
    expect(today).not.toBe(tomorrow)
  })
})
