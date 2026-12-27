import type { Visitor } from '../dive'
import type { Language } from '../types'
import { JELLIES, SHOALS } from './companions'
import type { Companion } from './companions'
import { ofTheDay, PASSING_ANIMALS } from './passers'

/** Everyone in the water who has a name. */
const ALIVE: readonly { id: string; name: Record<Language, string> }[] = [...PASSING_ANIMALS, ...SHOALS, ...JELLIES]

export const nameOf = (id: string | null, language: Language): string | null =>
  ALIVE.find((animal) => animal.id === id)?.name[language] ?? null

/** One of each in turn. The shorter list starts over until the longer one is through. */
function inTurn<A, B>(first: readonly A[], second: readonly B[]): (A | B)[] {
  if (first.length === 0 || second.length === 0) return [...first, ...second]
  return Array.from({ length: Math.max(first.length, second.length) }, (_, i) => [
    first[i % first.length],
    second[i % second.length],
  ]).flat()
}

/** Who comes to the boat at this depth on this day, one after the other: every second time a large animal. */
export function visitorsOn(date: string, depth: number): Visitor[] {
  const dressed = <Looks,>({ id, looks }: Companion<Looks>) => ({ id, ...looks })
  const large = ofTheDay(PASSING_ANIMALS, date, depth).map((animal): Visitor => ({ kind: 'passer', ...animal }))
  const shoals = ofTheDay(SHOALS, date, depth).map((shoal): Visitor => ({ kind: 'shoal', ...dressed(shoal) }))
  const jellies = ofTheDay(JELLIES, date, depth).map((jelly): Visitor => ({ kind: 'jellies', ...dressed(jelly) }))
  return inTurn(large, inTurn(shoals, jellies))
}
