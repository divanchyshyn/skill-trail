import { TorusGeometry } from 'three'
import { box } from '../assembly'
import { aim, pipe, turned } from '../geometry'
import type { Point } from '../geometry'
import type { Fitting, MovingPiece } from './fitting'

/** Grey bottles with a lid at each end. They are open on the way down and snap shut to bring water home. */
const UP: Point = [0, 1, 0]
const ROW = [0.4, 0.56, 0.72, 0.88] as const
const Y = -0.38
const Z = 1.43
const HALF = 0.27
const R = 0.07

/** Opens slowly, stays open, snaps shut, stays shut. */
export function lidAngle(time: number): number {
  const at = ((time % 14) + 14) % 14
  if (at < 2) return at / 2
  if (at < 9) return 1
  return Math.max(0, 1 - (at - 9) * 5)
}

const lids: MovingPiece[] = ROW.flatMap((x, i) =>
  ([1, -1] as const).map((end): MovingPiece => ({
    at: [x - R, Y + end * HALF, Z],
    build(shop) {
      shop.add('orange', aim(turned([[-0.01, 0], [-0.01, R * 0.92], [0.012, R * 1.06], [0.028, R * 1.02], [0.035, 0.02], [0.05, 0.02], [0.052, 0]], 24), [R, 0, 0], [0, end, 0]))
      shop.add('steel', box([0.05, 0.014, 0.03], [0.02, end * 0.012, 0], 0.004))
    },
    move(piece, { time }) {
      piece.rotation.z = end * 1.35 * lidAngle(time + 4 - i * 1.1)
    },
  })),
)

export const waterBottles: Fitting = {
  view: { azimuth: 58, elevation: 8, halfWidth: 1.6, target: [0.55, -0.2, 0.9] },
  fixed(shop) {
    for (const x of ROW) {
      const at: Point = [x, Y, Z]
      shop.add('duct', aim(turned([[-HALF, R * 0.86], [-HALF, R], [HALF, R], [HALF, R * 0.86], [-HALF, R * 0.86]], 28), at, UP))
      for (const y of [-0.17, 0.17]) shop.add('frame', aim(turned([[y - 0.014, R + 0.001], [y - 0.012, R + 0.009], [y + 0.012, R + 0.009], [y + 0.014, R + 0.001]], 28), at, UP))
      // Tap, and the hook the lids hang on.
      shop.add('steel', pipe([[x, Y - 0.2, Z + R], [x, Y - 0.2, Z + R + 0.035]], 0.009), pipe([[x - R - 0.012, Y - HALF + 0.03, Z], [x - R - 0.012, Y + HALF - 0.03, Z]], 0.005, 0.05, 6))
    }
    for (const y of [Y - 0.17, Y + 0.17]) {
      shop.add('frame', pipe([[0.3, y, Z - R - 0.02], [0.98, y, Z - R - 0.02]], 0.017))
      for (const x of [0.42, 0.86]) shop.add('frame', pipe([[x, y, Z - R - 0.02], [x, y, 1.1]], 0.017))
    }
    shop.add('steel', new TorusGeometry(0.03, 0.007, 6, 18).translate(0.64, Y + 0.225, Z - R - 0.02))
  },
  moving: lids,
}
