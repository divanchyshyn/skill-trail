import { aim, boltCircle, foil, turned } from '../geometry'
import type { Fitting, MovingPiece } from './fitting'

/** Diving planes on the tower. They tilt to steer the boat down or up, like the wings of an aircraft. */
const X = -0.3
const Y = 0.93

const wing = (side: 1 | -1): MovingPiece => ({
  at: [X, Y, side * 0.33],
  build(shop) {
    shop.add('white', foil(0.52, 0.34, 0.82, 0.07, 0.1).rotateX((side * Math.PI) / 2))
    // The tip in the colour of the boat's stripes, and a small plate at the end.
    shop.add('accent', foil(0.362, 0.342, 0.12, 0.0535, 0.0145).rotateX((side * Math.PI) / 2).translate(-0.085, 0, side * 0.7))
    shop.add('accent', foil(0.36, 0.26, 0.09, 0.02, 0.04).translate(-0.1, 0, side * 0.82), foil(0.36, 0.26, 0.07, 0.02, 0.04).rotateX(Math.PI).translate(-0.1, 0, side * 0.82))
    shop.add('aluminium', aim(turned([[-0.06, 0.075], [0.02, 0.075], [0.03, 0.06]], 24), [0, 0, 0], [0, 0, side]))
  },
  move(piece, { time, sinking }) {
    piece.rotation.z = -0.38 * Math.min(1, Math.abs(sinking) / 2.5) + 0.07 * Math.sin(time * 0.27)
  },
})

export const sailWings: Fitting = {
  view: { azimuth: 40, elevation: 16, halfWidth: 1.8, target: [-0.2, 0.7, 0] },
  fixed(shop) {
    for (const side of [1, -1]) {
      shop.add('aluminium', aim(turned([[-0.05, 0.12], [0, 0.12], [0.012, 0.11], [0.012, 0.07]], 28), [X, Y, side * 0.31], [0, 0, side]))
      shop.add('steel', aim(boltCircle(8, 0.095, 0.014, 0.008), [X, Y, side * 0.31], [0, 0, side]))
    }
  },
  moving: [wing(1), wing(-1)],
}
