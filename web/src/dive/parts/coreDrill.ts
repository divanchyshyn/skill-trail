import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TorusGeometry } from 'three'
import { box } from '../assembly'
import { aim, boltCircle, cable, pipe, turned } from '../geometry'
import type { Point } from '../geometry'
import type { Fitting } from './fitting'

/** A hollow drill on a rail. It cuts long, thin samples out of the seabed. */
const X = 1.14
const Z = 1.46
const UP: Point = [0, 1, 0]
const TOP = 0.42
const LOW = -1.34

export const coreDrill: Fitting = {
  view: { azimuth: 55, elevation: 4, halfWidth: 1.9, target: [0.8, -0.4, 0.8] },
  fixed(shop) {
    // Two rails with rungs, held out from the skid and the hull.
    for (const x of [X - 0.13, X + 0.13]) shop.add('aluminium', pipe([[x, LOW, Z - 0.1], [x, TOP, Z - 0.1]], 0.02))
    for (let i = 0; i < 8; i += 1) shop.add('aluminium', pipe([[X - 0.13, LOW + 0.05 + i * 0.24, Z - 0.1], [X + 0.13, LOW + 0.05 + i * 0.24, Z - 0.1]], 0.011, 0.05, 6))
    shop.add('frame', box([0.36, 0.06, 0.09], [X, TOP, Z - 0.1], 0.015), box([0.36, 0.05, 0.16], [X, LOW, Z - 0.06], 0.015))
    shop.add('frame', pipe([[X, LOW + 0.02, Z - 0.12], [X, -1.3, 0.8]], 0.026), pipe([[X - 0.13, 0.2, Z - 0.12], [X - 0.13, 0.16, 0.86]], 0.024), pipe([[X + 0.13, 0.2, Z - 0.12], [X + 0.1, 0.16, 0.94]], 0.024))
    shop.add('orange', aim(turned([[-0.025, 0.05], [-0.025, 0.075], [0.025, 0.075], [0.025, 0.05]], 28), [X, LOW + 0.02, Z + 0.02], UP))
    shop.add('hose', cable([[X - 0.02, TOP + 0.02, Z - 0.12], [X - 0.2, TOP + 0.1, Z - 0.2], [X - 0.3, 0.42, Z - 0.42], [X - 0.34, 0.2, 0.9]], 0.014))
  },
  moving: [
    {
      at: [X, 0, Z],
      build(shop) {
        // The motor slides on the rails.
        shop.add('white', aim(turned([[-0.02, 0], [-0.02, 0.08], [0, 0.092], [0.2, 0.092], [0.22, 0.08], [0.28, 0.05], [0.28, 0]], 28), [0, 0, 0.02], UP))
        shop.add('frame', box([0.34, 0.14, 0.05], [0, 0.09, -0.08], 0.015))
        shop.add('orange', aim(turned([[0.05, 0.0925], [0.052, 0.0955], [0.09, 0.0955], [0.092, 0.0925]], 28), [0, 0, 0.02], UP))
        shop.add('hose', cable([[0.05, 0.27, 0.02], [0.08, 0.4, 0], [0.02, 0.5, -0.05], [-0.06, 0.4, -0.1]], 0.012))
      },
      move(piece, { time }) {
        piece.position.y = -0.24 + 0.24 * Math.sin(time * 0.22)
      },
    },
    {
      on: 0,
      at: [0, 0, 0.02],
      build(shop) {
        shop.add('steel', aim(turned([[-1.02, 0.036], [-1.0, 0.042], [-0.1, 0.042], [-0.08, 0.06], [-0.02, 0.06]], 24), [0, 0, 0], UP))
        // A raised spiral brings the cuttings up; the crown has teeth.
        shop.add('steel', cable(Array.from({ length: 73 }, (_, i): Point => {
          const angle = (i / 8) * Math.PI * 2
          return [Math.cos(angle) * 0.044, -0.98 + (i / 72) * 0.84, Math.sin(angle) * 0.044]
        }), 0.008))
        shop.add('bronze', aim(turned([[-1.08, 0.03], [-1.08, 0.05], [-1.0, 0.052], [-0.99, 0.042]], 24), [0, 0, 0], UP), mergeGeometries(Array.from({ length: 8 }, (_, i) => box([0.02, 0.03, 0.014], [0.042, -1.09, 0], 0.003).rotateY((i / 8) * Math.PI * 2))))
        shop.add('steel', new TorusGeometry(0.058, 0.007, 6, 24).rotateX(Math.PI / 2).translate(0, -0.05, 0), aim(boltCircle(6, 0.05, -0.075, 0.007), [0, 0, 0], UP))
      },
      move(piece, { seconds }) {
        piece.rotation.y += seconds * 3.4
      },
    },
  ],
}
