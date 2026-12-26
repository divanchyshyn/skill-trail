import { readStored, writeStored } from '../device'
import { FINDS, type Find } from './finds'

/** The finds this device has shown. Only the reader's memory: what is found follows from the depth. */
export const SHOWN_FINDS_KEY = 'shown-finds'

/** How far below the boat the sonar sees something. */
export const SONAR_RANGE = 30

/** After many pages at once, only this many finds come up by themselves. The rest wait in the logbook. */
export const MOST_AT_ONCE = 3

/** Everything passed at this depth, from the surface down. */
export function findsAbove(depth: number, finds: readonly Find[] = FINDS): Find[] {
  return finds.filter((find) => find.depth <= depth)
}

export function nextFind(depth: number, finds: readonly Find[] = FINDS): Find | null {
  return finds.find((find) => find.depth > depth) ?? null
}

/** What the sonar sees below the boat, or null when the water is empty. */
export function sonarContact(
  depth: number,
  finds: readonly Find[] = FINDS,
): { find: Find; metresBelow: number } | null {
  const find = nextFind(depth, finds)
  if (!find || find.depth - depth > SONAR_RANGE) return null
  return { find, metresBelow: find.depth - depth }
}

/** Finds that have been reached and not shown on this device, from the surface down. */
export function unseenFinds(
  depth: number,
  shown: ReadonlySet<string>,
  finds: readonly Find[] = FINDS,
): Find[] {
  return findsAbove(depth, finds).filter((find) => !shown.has(find.id))
}

/** The ones to show now: the deepest few, in the order the boat met them. */
export function findsToShow(
  depth: number,
  shown: ReadonlySet<string>,
  finds: readonly Find[] = FINDS,
): Find[] {
  return unseenFinds(depth, shown, finds).slice(-MOST_AT_ONCE)
}

export function loadShownFinds(): ReadonlySet<string> {
  const stored = readStored(SHOWN_FINDS_KEY)
  return new Set(
    Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [],
  )
}

/** Remembers one more shown find, and returns all of them. */
export function rememberShown(findId: string): ReadonlySet<string> {
  const shown = new Set(loadShownFinds()).add(findId)
  writeStored(SHOWN_FINDS_KEY, [...shown])
  return shown
}
