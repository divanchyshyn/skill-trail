import { box } from '../assembly'
import type { Assembly } from '../assembly'
import { aim, boltCircle, cable, pipe, turned } from '../geometry'
import type { Point } from '../geometry'
import type { Fitting, MovingPiece } from './fitting'

/**
 * A work arm like those on deep-sea research boats: seven joints, driven by
 * oil, long enough to reach everything in front of the dome.
 */
const UP: Point = [0, 1, 0]
const ACROSS: Point = [0, 0, 1]
const UPPER = 0.82
const FORE = 0.66

function joint(shop: Assembly, radius: number, width: number, at: Point = [0, 0, 0]): void {
  const w = width / 2
  shop.add('frame', aim(turned([[-w, 0], [-w, radius * 0.8], [-w + 0.012, radius], [w - 0.012, radius], [w, radius * 0.8], [w, 0]], 28), at, ACROSS))
  shop.add('steel', aim(turned([[w, radius * 0.5], [w + 0.012, radius * 0.45], [w + 0.014, 0]], 20), at, ACROSS))
  shop.add('steel', aim(turned([[w, radius * 0.5], [w + 0.012, radius * 0.45], [w + 0.014, 0]], 20), at, [0, 0, -1]))
  shop.add('steel', aim(boltCircle(8, radius * 0.72, w + 0.003, 0.007), at, ACROSS), aim(boltCircle(8, radius * 0.72, w + 0.003, 0.007), at, [0, 0, -1]))
}

/** Cylinder and polished rod between two eyes. */
function ram(shop: Assembly, from: Point, to: Point, thickness: number): void {
  const middle = from.map((value, i) => value + (to[i] - value) * 0.6) as unknown as Point
  shop.add('graphite', pipe([from, middle], thickness))
  shop.add('steel', pipe([middle, to], thickness * 0.48))
  shop.add('aluminium', aim(turned([[-0.012, 0], [-0.012, thickness * 1.2], [0.012, thickness * 1.2], [0.012, 0]], 16), middle, [to[0] - from[0], to[1] - from[1], to[2] - from[2]]))
}

export const robotArm: Fitting = {
  view: { azimuth: -40, elevation: 14, halfWidth: 1.9, target: [1.2, -0.2, -0.3] },
  fixed(shop) {
    // Pedestal on the front corner of the skid.
    shop.add('frame', box([0.3, 0.03, 0.26], [1.62, -0.78, -0.84], 0.008), pipe([[1.5, -0.8, -0.74], [1.12, -0.78, -0.62]], 0.026), pipe([[1.62, -0.8, -0.8], [1.35, -1.3, -0.8]], 0.022))
    shop.add('steel', aim(boltCircle(6, 0.1, 0, 0.012), [1.62, -0.757, -0.84], UP))
    shop.add('hose', cable([[1.5, -0.66, -0.84], [1.34, -0.62, -0.8], [1.15, -0.72, -0.7], [0.95, -0.82, -0.62]], 0.013))
    shop.add('rubber', cable([[1.5, -0.69, -0.88], [1.32, -0.68, -0.86], [1.12, -0.78, -0.74], [0.95, -0.86, -0.64]], 0.011))
  },
  moving: [
    {
      at: [1.62, -0.76, -0.84],
      build(shop) {
        shop.add('aluminium', aim(turned([[0, 0], [0, 0.1], [0.05, 0.1], [0.06, 0.088], [0.15, 0.08], [0.16, 0]], 32), [0, 0, 0], UP))
        shop.add('frame', box([0.15, 0.17, 0.025], [0, 0.2, 0.082], 0.02), box([0.15, 0.17, 0.025], [0, 0.2, -0.082], 0.02))
        shop.add('steel', aim(boltCircle(10, 0.088, 0.055, 0.007), [0, 0, 0], UP))
      },
      move(piece, { time }) {
        piece.rotation.y = -0.85 + 0.2 * Math.sin(time * 0.19)
      },
    },
    {
      on: 0,
      at: [0, 0.24, 0],
      build(shop) {
        joint(shop, 0.078, 0.14)
        for (const side of [0.052, -0.052]) shop.add('white', box([UPPER, 0.115, 0.016], [UPPER / 2, 0, side], 0.007))
        shop.add('aluminium', box([UPPER - 0.24, 0.05, 0.09], [UPPER / 2, 0.02, 0], 0.01))
        ram(shop, [0.1, -0.082, 0], [UPPER - 0.06, -0.075, 0], 0.03)
        shop.add('orange', box([0.1, 0.117, 0.122], [0.52, 0, 0], 0.006))
        shop.add('hose', cable([[-0.06, -0.06, 0.09], [0.02, 0.1, 0.085], [0.3, 0.082, 0.06], [0.6, 0.082, 0.06], [UPPER, 0.11, 0.075], [UPPER + 0.12, 0.05, 0.075]], 0.01))
        shop.add('rubber', cable([[-0.06, -0.08, 0.07], [0.0, 0.11, 0.06], [0.3, 0.09, 0.035], [0.6, 0.09, 0.035], [UPPER, 0.125, 0.05], [UPPER + 0.12, 0.06, 0.055]], 0.009))
      },
      move(piece, { time }) {
        piece.rotation.z = 1.02 + 0.1 * Math.sin(time * 0.23 + 0.6)
      },
    },
    {
      on: 1,
      at: [UPPER, 0, 0],
      build(shop) {
        joint(shop, 0.068, 0.15)
        shop.add('aluminium', turned([[0.05, 0.03], [0.07, 0.056], [0.14, 0.058], [0.16, 0.05], [FORE - 0.12, 0.042], [FORE - 0.1, 0.052], [FORE - 0.05, 0.052], [FORE - 0.04, 0.03]], 28))
        ram(shop, [0.06, 0.075, 0], [FORE - 0.05, 0.062, 0], 0.024)
        shop.add('hose', cable([[0.12, 0.03, 0.075], [0.3, -0.02, 0.055], [0.5, -0.03, 0.05], [FORE, -0.05, 0.05]], 0.008))
        shop.add('rubber', cable([[0.12, 0.02, -0.07], [0.3, -0.03, -0.05], [0.5, -0.03, -0.045], [FORE, -0.05, -0.05]], 0.008))
      },
      move(piece, { time }) {
        piece.rotation.z = -1.5 + 0.16 * Math.sin(time * 0.29 + 2)
      },
    },
    {
      on: 2,
      at: [FORE, 0, 0],
      build(shop) {
        joint(shop, 0.05, 0.11)
        shop.add('aluminium', turned([[0.03, 0], [0.04, 0.045], [0.12, 0.045], [0.13, 0.05], [0.165, 0.05], [0.17, 0.035]], 24))
      },
      move(piece, { time }) {
        piece.rotation.z = -0.05 + 0.24 * Math.sin(time * 0.37)
      },
    },
    {
      on: 3,
      at: [0.17, 0, 0],
      build(shop) {
        shop.add('steel', turned([[0, 0], [0, 0.042], [0.02, 0.042], [0.024, 0.03]], 24))
        shop.add('frame', box([0.08, 0.13, 0.055], [0.055, 0, 0], 0.012))
        shop.add('steel', pipe([[0.075, 0.045, -0.036], [0.075, 0.045, 0.036]], 0.012), pipe([[0.075, -0.045, -0.036], [0.075, -0.045, 0.036]], 0.012))
      },
      move(piece, { time }) {
        piece.rotation.x = 0.7 * Math.sin(time * 0.21)
      },
    },
    ...([1, -1] as const).map((side): MovingPiece => ({
      on: 4,
      at: [0.075, side * 0.045, 0],
      build(shop) {
        // Curved jaw with a grooved pad inside.
        shop.add('steel', pipe([[0, 0, 0], [0.075, side * 0.05, 0], [0.2, side * 0.026, 0], [0.235, side * -0.012, 0]], 0.016, 0.06, 8))
        shop.add('steel', box([0.05, 0.03, 0.05], [0.02, side * 0.012, 0], 0.008))
        shop.add('rubber', ...[0.115, 0.14, 0.165, 0.19].map((x) => box([0.012, 0.018, 0.05], [x, side * (0.036 - (x - 0.1) * 0.2), 0], 0.003)))
      },
      move(piece, { time }) {
        piece.rotation.z = side * (0.12 + 0.22 * (0.5 + 0.5 * Math.sin(time * 0.43)))
      },
    })),
  ],
}
