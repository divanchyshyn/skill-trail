import type { BufferGeometry, Vector3 } from 'three'
import type { Assembly } from './assembly'
import { aim, boltCircle, turned } from './geometry'
import type { Point } from './geometry'
import type { Lamp } from './lamps'

export const UP: Point = [0, 1, 0]
export const ring = (x0: number, x1: number, from: number, to: number, segments = 64): BufferGeometry =>
  turned([[x0, from], [x0, to], [x1, to], [x1, from]], segments)

/** A lathe profile with extra points on its long straight stretches, so that contact shadows have somewhere to be. */
export function fine(profile: readonly (readonly [number, number])[], step = 0.16): [number, number][] {
  const out: [number, number][] = []
  profile.forEach(([x, r], i) => {
    if (i > 0) {
      const [px, pr] = profile[i - 1]
      const n = Math.ceil(Math.hypot(x - px, r - pr) / step)
      for (let k = 1; k < n; k += 1) out.push([px + ((x - px) * k) / n, pr + ((r - pr) * k) / n])
    }
    out.push([x, r])
  })
  return out
}

export interface Porthole {
  at: Point
  towards: Point
  radius: number
}

/** The shape of a station, its lights, and where it stands. */
export interface Design {
  /** Room for all of it, in metres from its middle. */
  min: Vector3
  max: Vector3
  /** Its place as the camera sees it when the boat is at its depth: metres behind the boat, above the line of sight past it, and to the right, and how far it is turned, in radians. */
  place: { behind: number; up: number; aside: number; turn: number }
  /** How the camera looks at it close by: from how many degrees further round than usual, and how far above its middle. */
  view: { swing: number; elevation: number; halfWidth: number; rise: number }
  build(shop: Assembly): void
  /** The lit case for the cover, and the most room it may take. */
  sign: { at: Point; width: number; height: number }
  portholes: Porthole[]
  lamps: Lamp[]
  /** Light in the water below a lamp. */
  cones: { at: Point; towards: Point; length: number; spread: number }[]
  /** Light on its own skin. */
  wash: { at: Point; power: number }[]
  /** The lines it hangs on. */
  tethers: { from: Point; to: Point; radius: number }[]
}

export function porthole(shop: Assembly, { at, towards, radius: r }: Porthole): void {
  const w = 0.06 + 0.13 * Math.sqrt(r)
  shop.add('steel', aim(turned([[-0.14, r + w], [0.06, r + w], [0.1, r + w * 0.86], [0.1, r + w * 0.14], [0.02, r]], 48), at, towards))
  shop.add('frame', aim(turned([[-0.14, r + w * 1.28], [0.01, r + w * 1.28], [0.03, r + w * 1.16], [0.03, r + w * 0.95]], 48), at, towards))
  shop.add('steel', aim(boltCircle(Math.round(14 + r * 12), r + w * 0.5, 0.11, 0.02), at, towards))
}

export const bottle = (at: Point, height: number, radius: number): BufferGeometry =>
  aim(turned([[0, 0], [0, radius * 0.8], [radius * 0.25, radius], [height, radius], [height + radius * 0.6, radius * 0.72], [height + radius, radius * 0.3], [height + radius * 1.5, radius * 0.28], [height + radius * 1.5, 0]], 18), at, UP)
