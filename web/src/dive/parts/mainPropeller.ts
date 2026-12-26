import { aim, boltCircle, foil, propeller, turned } from '../geometry'
import type { Fitting } from './fitting'

/** A large propeller in a nozzle behind the tail, with two rudders in its stream. */
const X = -3.72
const Y = 0.2
const R = 0.52

export const mainPropeller: Fitting = {
  view: { azimuth: 128, elevation: 14, halfWidth: 2.1, target: [-2.7, 0.2, 0] },
  fixed(shop) {
    shop.add('white', turned([
      [-0.26, R + 0.05], [-0.1, R + 0.1], [0.12, R + 0.115], [0.24, R + 0.085], [0.27, R + 0.045],
      [0.255, R + 0.022], [0.12, R + 0.008], [0, R + 0.005], [-0.16, R + 0.018], [-0.26, R + 0.04], [-0.26, R + 0.05],
    ], 72).translate(X, Y, 0))
    shop.add('accent', turned([[0.0, R + 0.108], [0.002, R + 0.111], [0.1, R + 0.1185], [0.102, R + 0.1155]], 72).translate(X, Y, 0))
    shop.add('steel', boltCircle(16, R + 0.075, 0.245, 0.01).translate(X, Y, 0))
    // Four struts from the tail cone carry the nozzle; the shaft comes out in the middle.
    for (let i = 0; i < 4; i += 1) {
      shop.add('white', foil(0.34, 0.22, R - 0.02, 0.045, 0).translate(0.2, 0.05, 0).rotateX(Math.PI / 4 + (i * Math.PI) / 2).translate(X, Y, 0))
    }
    shop.add('graphite', turned([[0.05, 0.13], [0.22, 0.15], [0.36, 0.16], [0.44, 0.15]], 32).translate(X, Y, 0))
    for (const side of [0.2, -0.2]) {
      shop.add('accent', foil(0.24, 0.24, 0.92, 0.05, 0).translate(X - 0.42, Y - 0.46, side))
    }
    for (const y of [-0.46, 0.46]) shop.add('frame', aim(turned([[-0.26, 0.02], [0.26, 0.02]], 12), [X - 0.34, Y + y, 0], [0, 0, 1]), aim(turned([[-0.16, 0.024], [0.04, 0.024]], 12), [X - 0.24, Y + y, 0]))
  },
  moving: [
    {
      at: [X, Y, 0],
      build(shop) {
        shop.add('bronze', propeller(5, 1, 0.26, 1.8).scale(R * 0.96, R * 0.96, R * 0.96))
      },
      move(piece, { seconds }) {
        piece.rotation.x += seconds * 2.4
      },
    },
  ],
}
