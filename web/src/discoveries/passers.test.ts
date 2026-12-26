import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { animalOn, loadPasser, PASSING_ANIMALS } from './passers'
import { PASSER_SOURCES } from './passerSources'

const FOLDER = join(import.meta.dirname, 'passers')

const daysFrom = (count: number) =>
  Array.from({ length: count }, (_, day) =>
    new Date(Date.UTC(2026, 11, 20 + day)).toISOString().slice(0, 10),
  )

describe('the animals that pass', () => {
  it('each have an outline, a source and a free licence', () => {
    const ids = PASSING_ANIMALS.map((animal) => animal.id).sort()
    expect(new Set(ids).size).toBe(ids.length)
    expect(readdirSync(FOLDER).sort()).toEqual(ids.map((id) => `${id}.json`))
    expect(Object.keys(PASSER_SOURCES).sort()).toEqual(ids)
    for (const id of ids) {
      expect(statSync(join(FOLDER, `${id}.json`)).size).toBeLessThan(5_000)
      expect(PASSER_SOURCES[id].outline).toMatch(/^https:\/\/www\.phylopic\.org\/images\/[0-9a-f-]{36}$/)
      expect(PASSER_SOURCES[id].depth).toMatch(/^https:\/\//)
    }
  })

  it.each(PASSING_ANIMALS)('$id is shown only where it is known to live', ({ id, from, to }) => {
    const [highest, deepest] = PASSER_SOURCES[id].known
    expect(from).toBeGreaterThanOrEqual(highest)
    expect(to).toBeLessThanOrEqual(deepest)
  })

  it('are somebody else every day, and the same all day', () => {
    for (const depth of [0, 50, 200, 610, 1000, 2300]) {
      const week = daysFrom(8).map((date) => animalOn(date, depth)!.id)
      week.slice(1).forEach((id, day) => expect(id, `${depth} m`).not.toBe(week[day]))
      expect(new Set(week).size).toBeGreaterThanOrEqual(4)
    }
    expect(animalOn('2026-12-21', 50)).toBe(animalOn('2026-12-21', 50))
  })

  it('are not there where nothing is known to swim', () => {
    expect(animalOn('2026-12-21', 9000)).toBeNull()
  })

  it('come with their outline', async () => {
    const passer = await loadPasser(PASSING_ANIMALS[0])
    expect(passer.outline).toMatch(/^M\d/)
    expect(passer.height).toBeGreaterThan(0)
    expect(passer.length).toBe(PASSING_ANIMALS[0].swims.length)
  })
})
