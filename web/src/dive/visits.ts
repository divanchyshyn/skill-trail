import type { IUniform, Object3D, PerspectiveCamera, Vector3 } from 'three'
import { createJellies } from './jellies'
import type { Jelly } from './jellies'
import { createPasser } from './passer'
import type { Passer } from './passer'
import { createShoal } from './shoal'
import type { Shoal } from './shoal'
import { randomFrom } from './textures'
import type { Presence, VisitView } from './visitor'
import { smoothstep } from './water'
import type { LampUniforms, WaterUniforms } from './waterShader'

/** Somebody who comes to the boat, can be seen for a while and leaves again. */
export type Visitor = ({ kind: 'passer' } & Passer) | ({ kind: 'shoal' } & Shoal) | ({ kind: 'jellies' } & Jelly)

/** Seconds until the first one, when the boat has just stopped or the screen has just opened. */
const FIRST_AFTER = 2.5
/** Seconds from when one is out of sight until the next sets out. The wait is what makes it exciting. */
export const QUIET = { least: 5, most: 13 }
/** Metres above or below the boat where a visitor is left behind, and how long it takes to fade there. */
const LEFT_BEHIND = 7
const GOES_S = 1.2

export interface WaterAround {
  camera: PerspectiveCamera
  /** What the camera looks at. */
  target: Vector3
  depth: number
  /** The boat lies still and is seen as a whole. Otherwise nobody comes. */
  open: boolean
  /** The camera is turned to something, and nobody should swim in between. */
  busy: boolean
  /** Nothing should move. */
  still: boolean
}

export interface Visits {
  objects: readonly Object3D[]
  /** Who can come from now on, in turn. Whoever is there finishes the visit. */
  set(visitors: readonly Visitor[]): void
  /** Returns the id of the visitor while it can be seen well. */
  update(around: WaterAround, seconds: number): string | null
  dispose(): void
}

/** Lets the animals come one at a time, with empty water in between. */
export function createVisits(water: WaterUniforms, lamps: LampUniforms): Visits {
  const random = randomFrom(2087)
  /** The filming vehicle's wide light, which reaches everything in the picture a little. */
  const flood: IUniform<number> = { value: 0 }
  const kinds = {
    passer: createPasser(water, lamps),
    shoal: createShoal(water, lamps, flood),
    jellies: createJellies(water, lamps, flood),
  }
  const all = Object.values(kinds)

  let list: readonly Visitor[] = []
  let turn = 0
  let wait = FIRST_AFTER
  let pause = 0
  let now: { who: Visitor; depth: number } | null = null
  let last: string | null = null
  let shown = 1

  const begin = (who: Visitor, view: VisitView): void => {
    if (who.kind === 'passer') kinds.passer.begin(who, view)
    else if (who.kind === 'shoal') kinds.shoal.begin(who, view)
    else kinds.jellies.begin(who, view)
  }

  return {
    objects: all.map(({ mesh }) => mesh),
    set(visitors) {
      list = visitors
    },
    update({ camera, target, depth, open, busy, still }, seconds) {
      flood.value = 0.2 + 0.2 * smoothstep(40, 130, depth)
      wait -= seconds
      if (!now) {
        if (!open) wait = FIRST_AFTER
        if (wait > 0 || list.length === 0) return null
        // At another depth the list is another one, and could go on with the one who just left.
        if (list[turn % list.length].id === last) turn += 1
        now = { who: list[turn % list.length], depth }
        turn += 1
        shown = 1
        pause = QUIET.least + (QUIET.most - QUIET.least) * random()
        begin(now.who, { camera, target, depth, lift: 0, shown, still })
      }
      const { who } = now
      const lift = depth - now.depth
      if (busy || Math.abs(lift) > LEFT_BEHIND) shown = Math.max(0, shown - seconds / GOES_S)
      const kind = kinds[who.kind]
      const presence: Presence = shown > 0 ? kind.update({ camera, target, depth, lift, shown, still }, seconds) : 'gone'
      kind.mesh.visible = presence !== 'gone'
      if (presence === 'seen') {
        wait = pause
        return who.id
      }
      if (presence === 'gone') {
        now = null
        last = who.id
      }
      return null
    },
    dispose() {
      all.forEach((kind) => kind.dispose())
    },
  }
}
