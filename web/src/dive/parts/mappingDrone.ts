import { box } from '../assembly'
import { aim, foil, pipe, propeller, turned } from '../geometry'
import type { Point } from '../geometry'
import type { Fitting, PartLamp } from './fitting'

/** A free-swimming robot shaped like a torpedo. It keeps its own course below the boat and maps the seabed. */
const HOME: Point = [0.1, -1.7, 1.95]
const R = 0.115

const LAMP: PartLamp = { at: [0.72, 0.125, 0], towards: [1, 0.6, 0], size: 0.22 }

export const mappingDrone: Fitting = {
  view: { azimuth: 48, elevation: 4, halfWidth: 1.9, target: [0.1, -1.1, 1.2] },
  fixed(shop) {
    // The cradle it comes home to, between the skids.
    for (const x of [-1.0, 0.1]) {
      shop.add('frame', pipe([[x, -1.3, -0.2], [x, -1.42, -0.14], [x, -1.42, 0.14], [x, -1.3, 0.2]], 0.018, 0.06, 8))
      shop.add('orange', box([0.09, 0.02, 0.2], [x, -1.4, 0], 0.008))
    }
  },
  moving: [
    {
      at: HOME,
      build(shop) {
        shop.add('signal', turned([[-0.86, R * 0.34], [-0.8, R * 0.5], [-0.62, R * 0.86], [-0.45, R], [0.74, R]], 32))
        shop.add('frame', turned([[0.735, R + 0.001], [0.77, R], [0.84, 0.1], [0.89, 0.074], [0.915, 0.04], [0.92, 0]], 32))
        for (const x of [0.5, 0.02, -0.42]) shop.add('aluminium', turned([[x - 0.02, R + 0.0005], [x - 0.018, R + 0.003], [x + 0.018, R + 0.003], [x + 0.02, R + 0.0005]], 32))
        // Sonar strips along the flanks, four fins, aerial and a lifting handle.
        for (const side of [1, -1]) shop.add('rubber', box([0.44, 0.05, 0.016], [0.24, -0.035, side * 0.108], 0.006))
        for (let i = 0; i < 4; i += 1) shop.add('frame', foil(0.13, 0.09, 0.13, 0.02, 0.04).translate(-0.68, 0.06, 0).rotateX(Math.PI / 4 + (i * Math.PI) / 2))
        shop.add('frame', foil(0.1, 0.06, 0.16, 0.02, 0.05).translate(-0.2, 0.1, 0))
        shop.add('steel', pipe([[0.24, 0.1, 0], [0.26, 0.17, 0], [0.38, 0.17, 0], [0.4, 0.1, 0]], 0.008, 0.02, 6))
        shop.add('graphite', turned([[-0.94, 0.066], [-0.87, 0.074], [-0.87, 0.068], [-0.94, 0.06]], 28))
      },
      lamps: [LAMP],
      move(piece, { time }) {
        piece.position.set(HOME[0] + 0.55 * Math.sin(time * 0.12), HOME[1] + 0.1 * Math.sin(time * 0.23), HOME[2] + 0.3 * Math.sin(time * 0.09 + 1))
        piece.rotation.set(0.05 * Math.sin(time * 0.3), 0.08 * Math.sin(time * 0.12 + 1.6), 0.03 * Math.sin(time * 0.23 + 1.6))
      },
    },
    {
      on: 0,
      at: [-0.9, 0, 0],
      build(shop) {
        shop.add('bronze', aim(propeller(3, 0.058, 0.014, 0.1), [0, 0, 0]))
      },
      move(piece, { seconds }) {
        piece.rotation.x += seconds * 9
      },
    },
  ],
}
