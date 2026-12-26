import { readStored, writeStored } from '../device'
import { FINDS, type Find } from './finds'

/** The finds this device has shown. Only the reader's memory: what is found follows from the depth. */
export const SHOWN_FINDS_KEY = 'shown-finds'

/** How far below the boat the sonar sees something. */
export const SONAR_RANGE = 30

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

/**
 * The one find to show now, or null. It comes between two pages, so there is
 * never more than one: the deepest. Anything passed above it waits in the
 * logbook, marked as new, and does not come up by itself later.
 */
export function findToShow(
  depth: number,
  shown: ReadonlySet<string>,
  finds: readonly Find[] = FINDS,
): Find | null {
  const deepest = findsAbove(depth, finds).at(-1)
  return deepest && !shown.has(deepest.id) ? deepest : null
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
