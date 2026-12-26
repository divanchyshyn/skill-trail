import type { Passer } from '../dive'
import type { Language } from '../types'

export interface PassingAnimal extends Passer {
  name: Record<Language, string>
  /** Shown only between these depths in metres, which lie inside what `passerSources.ts` records. */
  from: number
  to: number
}

/** In an order that puts unlike animals after each other, because every day takes the next one. */
export const PASSING_ANIMALS: readonly PassingAnimal[] = [
  {
    id: 'nise',
    name: { nb: 'Nise', en: 'Harbor porpoise' },
    from: 0,
    to: 220,
    length: 1.6,
    speed: 0.75,
    behind: -1,
    count: 2,
  },
  {
    id: 'torsk',
    name: { nb: 'Torsk', en: 'Atlantic cod' },
    from: 0,
    to: 600,
    length: 1,
    speed: 0.32,
    behind: -1.5,
    count: 1,
  },
  {
    id: 'havlaerskilpadde',
    name: { nb: 'Havlærskilpadde', en: 'Leatherback turtle' },
    from: 0,
    to: 1200,
    length: 2,
    speed: 0.4,
    behind: -1,
    count: 1,
  },
  {
    id: 'spekkhogger',
    name: { nb: 'Spekkhogger', en: 'Orca' },
    from: 0,
    to: 1000,
    length: 6.5,
    speed: 0.9,
    behind: 8,
    count: 1,
  },
  {
    id: 'sei',
    name: { nb: 'Sei', en: 'Saithe' },
    from: 40,
    to: 360,
    length: 0.8,
    speed: 0.4,
    behind: -1,
    count: 9,
  },
  {
    id: 'haakjerring',
    name: { nb: 'Håkjerring', en: 'Greenland shark' },
    from: 200,
    to: 2900,
    length: 4.5,
    speed: 0.34,
    behind: 5,
    count: 1,
  },
  {
    id: 'makrellstorje',
    name: { nb: 'Makrellstørje', en: 'Atlantic bluefin tuna' },
    from: 0,
    to: 900,
    length: 2.4,
    speed: 0.8,
    behind: 4,
    count: 3,
  },
  {
    id: 'kjempeblekksprut',
    name: { nb: 'Kjempeblekksprut', en: 'Giant squid' },
    from: 300,
    to: 1000,
    length: 9,
    speed: 0.6,
    behind: 7,
    count: 1,
  },
  {
    id: 'knolhval',
    name: { nb: 'Knølhval', en: 'Humpback whale' },
    from: 0,
    to: 600,
    length: 13,
    speed: 0.8,
    behind: 11,
    count: 1,
  },
  {
    id: 'pigghaa',
    name: { nb: 'Pigghå', en: 'Spiny dogfish' },
    from: 20,
    to: 900,
    length: 1,
    speed: 0.35,
    behind: -1.5,
    count: 4,
  },
  {
    id: 'pelikanaal',
    name: { nb: 'Pelikanål', en: 'Pelican eel' },
    from: 500,
    to: 7600,
    length: 0.75,
    speed: 0.14,
    behind: -2.5,
    count: 1,
  },
  {
    id: 'dumboblekksprut',
    name: { nb: 'Dumboblekksprut', en: 'Dumbo octopus' },
    from: 1000,
    to: 7000,
    length: 0.6,
    speed: 0.16,
    behind: -2,
    count: 2,
  },
  {
    id: 'maanefisk',
    name: { nb: 'Månefisk', en: 'Ocean sunfish' },
    from: 30,
    to: 1500,
    length: 2,
    speed: 0.3,
    behind: 4,
    count: 1,
  },
  {
    id: 'spermhval',
    name: { nb: 'Spermhval', en: 'Sperm whale' },
    from: 200,
    to: 2200,
    length: 15,
    speed: 0.8,
    behind: 12,
    count: 1,
  },
  {
    id: 'laks',
    name: { nb: 'Laks', en: 'Atlantic salmon' },
    from: 0,
    to: 210,
    length: 0.9,
    speed: 0.5,
    behind: -1,
    count: 4,
  },
  {
    id: 'skolest',
    name: { nb: 'Skolest', en: 'Grenadier' },
    from: 300,
    to: 5100,
    length: 0.9,
    speed: 0.2,
    behind: -1.5,
    count: 1,
  },
  {
    id: 'nebbhval',
    name: { nb: 'Nebbhval', en: 'Northern bottlenose whale' },
    from: 100,
    to: 2300,
    length: 8,
    speed: 0.8,
    behind: 8,
    count: 2,
  },
]

const DAY_MS = 86_400_000

/** Everyone in the list who lives at this depth, in turn. The next day somebody else comes first. */
export function ofTheDay<Animal extends { from: number; to: number }>(
  animals: readonly Animal[],
  date: string,
  depth: number,
): Animal[] {
  const here = animals.filter((animal) => animal.from <= depth && depth <= animal.to)
  if (here.length === 0) return []
  const first = Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS) % here.length
  return [...here.slice(first), ...here.slice(0, first)]
}

/** Who passes at this depth on this day, one after the other. */
export const animalsOn = (date: string, depth: number): PassingAnimal[] => ofTheDay(PASSING_ANIMALS, date, depth)
