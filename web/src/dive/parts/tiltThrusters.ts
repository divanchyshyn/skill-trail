import { box } from '../assembly'
import { aim, boltCircle, foil, pipe, propeller, turned } from '../geometry'
import { addThruster } from '../thruster'
import type { Fitting, MovingPiece } from './fitting'

/** Two large thrusters on turning mounts: straight down for a dive, level for a run ahead. */
const X = -0.85
const Y = 0.3
const Z = 1.5
const R = 0.33

function pod(side: 1 | -1): MovingPiece[] {
  return [
    {
      at: [X, Y, side * Z],
      build(shop) {
        addThruster(shop, R, [0, 0, 0], [1, 0, 0], true)
        // The shaft it turns on.
        shop.add('steel', aim(turned([[R + 0.06, 0.06], [R + 0.14, 0.06]], 24), [0, 0, 0], [0, 0, -side]))
      },
      move(piece, { sinking }) {
        piece.rotation.z = 0.5 + (Math.PI / 2 - 0.5) * Math.min(1, Math.abs(sinking) / 2)
      },
    },
    {
      on: side === 1 ? 0 : 2,
      at: [0, 0, 0],
      build(shop) {
        shop.add('bronze', propeller(5, 1, 0.24, 1.9).scale(R * 0.955, R * 0.955, R * 0.955))
      },
      move(piece, { seconds, sinking }) {
        piece.rotation.x += seconds * (2.6 + 14 * Math.min(1, Math.abs(sinking) / 3))
      },
    },
  ]
}

export const tiltThrusters: Fitting = {
  view: { azimuth: 68, elevation: 10, halfWidth: 1.9, target: [-0.5, 0.1, 0.6] },
  fixed(shop) {
    for (const side of [1, -1]) {
      // Streamlined arm with the turning motor at its end.
      shop.add('white', foil(0.5, 0.3, 0.3, 0.085, 0).rotateX((side * Math.PI) / 2).translate(X, Y, side * 0.8))
      shop.add('aluminium', aim(turned([[0, 0.09], [0.01, 0.1], [0.07, 0.1], [0.08, 0.085], [0.08, 0]], 28), [X, Y, side * 0.98], [0, 0, side]))
      shop.add('steel', aim(boltCircle(10, 0.085, 0.082, 0.008), [X, Y, side * 0.98], [0, 0, side]))
      shop.add('frame', box([0.2, 0.09, 0.1], [X - 0.03, Y - 0.13, side * 0.98], 0.02))
      shop.add('rubber', pipe([[X - 0.1, Y - 0.14, side * 0.98], [X - 0.3, Y - 0.16, side * 0.96], [X - 0.42, Y - 0.1, side * 0.88]], 0.014))
    }
  },
  moving: [...pod(1), ...pod(-1)],
}
