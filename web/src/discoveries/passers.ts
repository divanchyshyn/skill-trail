import type { Passer } from '../dive'
import type { Language } from '../types'

export interface PassingAnimal {
  id: string
  name: Record<Language, string>
  /** Shown only between these depths in metres, which lie inside what `passerSources.ts` records. */
  from: number
  to: number
  swims: Omit<Passer, 'id' | 'outline' | 'height'>
}

const fish = (length: number, speed: number, behind = 3.5, count = 1): PassingAnimal['swims'] => ({
  length,
  speed,
  behind,
  count,
  beat: 'sideways',
})
const whale = (length: number, speed: number, behind: number, count = 1): PassingAnimal['swims'] => ({
  length,
  speed,
  behind,
  count,
  beat: 'up-down',
})

/** In an order that puts unlike animals after each other, because every day takes the next one. */
export const PASSING_ANIMALS: readonly PassingAnimal[] = [
  {
    id: 'nise',
    name: { nb: 'Nise', en: 'Harbor porpoise' },
    from: 0,
    to: 220,
    swims: whale(1.6, 0.75, 3, 2),
  },
  {
    id: 'torsk',
    name: { nb: 'Torsk', en: 'Atlantic cod' },
    from: 0,
    to: 600,
    swims: fish(1, 0.32, 2.4),
  },
  {
    id: 'havlaerskilpadde',
    name: { nb: 'Havlærskilpadde', en: 'Leatherback turtle' },
    from: 0,
    to: 1200,
    swims: { length: 2, speed: 0.4, behind: 3.5, count: 1, beat: 'none' },
  },
  {
    id: 'spekkhogger',
    name: { nb: 'Spekkhogger', en: 'Orca' },
    from: 0,
    to: 1000,
    swims: whale(6.5, 0.9, 8),
  },
  {
    id: 'sei',
    name: { nb: 'Sei', en: 'Saithe' },
    from: 40,
    to: 360,
    swims: fish(0.8, 0.4, 3.5, 9),
  },
  {
    id: 'haakjerring',
    name: { nb: 'Håkjerring', en: 'Greenland shark' },
    from: 200,
    to: 2900,
    swims: fish(4.5, 0.34, 5),
  },
  {
    id: 'makrellstorje',
    name: { nb: 'Makrellstørje', en: 'Atlantic bluefin tuna' },
    from: 0,
    to: 900,
    swims: fish(2.4, 0.8, 5, 3),
  },
  {
    id: 'kjempeblekksprut',
    name: { nb: 'Kjempeblekksprut', en: 'Giant squid' },
    from: 300,
    to: 1000,
    swims: { length: 9, speed: 0.6, behind: 7, count: 1, beat: 'none' },
  },
  {
    id: 'knolhval',
    name: { nb: 'Knølhval', en: 'Humpback whale' },
    from: 0,
    to: 600,
    swims: whale(13, 0.8, 11),
  },
  {
    id: 'pigghaa',
    name: { nb: 'Pigghå', en: 'Spiny dogfish' },
    from: 20,
    to: 900,
    swims: fish(1, 0.35, 3, 4),
  },
  {
    id: 'pelikanaal',
    name: { nb: 'Pelikanål', en: 'Pelican eel' },
    from: 500,
    to: 7600,
    swims: fish(0.75, 0.14, 1.8),
  },
  {
    id: 'maanefisk',
    name: { nb: 'Månefisk', en: 'Ocean sunfish' },
    from: 30,
    to: 1500,
    swims: { length: 2, speed: 0.3, behind: 4, count: 1, beat: 'none' },
  },
  {
    id: 'spermhval',
    name: { nb: 'Spermhval', en: 'Sperm whale' },
    from: 200,
    to: 2200,
    swims: whale(15, 0.8, 12),
  },
  {
    id: 'laks',
    name: { nb: 'Laks', en: 'Atlantic salmon' },
    from: 0,
    to: 210,
    swims: fish(0.9, 0.5, 2.8, 4),
  },
  {
    id: 'skolest',
    name: { nb: 'Skolest', en: 'Grenadier' },
    from: 300,
    to: 5100,
    swims: fish(0.9, 0.2, 2),
  },
  {
    id: 'nebbhval',
    name: { nb: 'Nebbhval', en: 'Northern bottlenose whale' },
    from: 100,
    to: 2300,
    swims: whale(8, 0.8, 8, 2),
  },
]

const DAY_MS = 86_400_000

/** Who passes at this depth on this day, or null where nobody does. The next day it is somebody else. */
export function animalOn(
  date: string,
  depth: number,
  animals: readonly PassingAnimal[] = PASSING_ANIMALS,
): PassingAnimal | null {
  const here = animals.filter((animal) => animal.from <= depth && depth <= animal.to)
  if (here.length === 0) return null
  return here[Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS) % here.length]
}

const outlines = import.meta.glob<{ outline: string; height: number }>('./passers/*.json')

/** Fetches the outline, only for the animal that is needed. */
export async function loadPasser(animal: PassingAnimal): Promise<Passer> {
  const { outline, height } = await outlines[`./passers/${animal.id}.json`]()
  return { ...animal.swims, id: animal.id, outline, height }
}
