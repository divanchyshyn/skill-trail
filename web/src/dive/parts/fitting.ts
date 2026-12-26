import type { Object3D } from 'three'
import type { Assembly } from '../assembly'
import type { Shot } from '../cameraRig'
import type { Point } from '../geometry'
import type { Lamp } from '../lamps'
import type { WaterUniforms } from '../waterShader'

/** What the boat is doing at this moment. */
export interface Moment {
  /** Seconds since the picture started. Stands still with reduced motion. */
  time: number
  seconds: number
  /** Metres per second downwards. */
  sinking: number
  /** How bright the lamps burn, 0 to 1. */
  light: number
}

/** A lamp of a part. Without `power` only the glass glows. */
export interface PartLamp extends Lamp {
  power?: number
  spread?: number
  colour?: readonly [red: number, green: number, blue: number]
}

/** A piece that turns, swings or swims, drawn around its own pivot. */
export interface MovingPiece {
  /** The earlier piece it hangs on, by its place in the list. The boat itself when left out. */
  on?: number
  at: Point
  build(shop: Assembly): void
  lamps?: readonly PartLamp[]
  move?(piece: Object3D, moment: Moment): void
}

/** Where to look from to see a part well. */
export interface View extends Shot {
  target: Point
}

/** Something from the Workshop, drawn in the boat's own frame. */
export interface Fitting {
  view: View
  /** What is bolted on and stays still. */
  fixed?(shop: Assembly): void
  lamps?: readonly PartLamp[]
  /** Light in the water from a lamp that is drawn elsewhere. */
  beams?: readonly PartLamp[]
  moving?: readonly MovingPiece[]
  /** Anything that is not a solid piece: a loose cable, light in the water. */
  extra?(water: WaterUniforms): Extra
}

export interface Extra {
  object: Object3D
  /** `pieces` are the moving pieces of the same part, already in their place. */
  update(moment: Moment, pieces: readonly Object3D[]): void
  dispose(): void
}
