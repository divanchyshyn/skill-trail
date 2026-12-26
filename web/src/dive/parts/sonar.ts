import { box } from '../assembly'
import { aim, boltCircle, cable, pipe, turned } from '../geometry'
import type { Point } from '../geometry'
import type { Fitting } from './fitting'

/** Finds its way with sound: a head that turns on a post, and a long listening strip along each tank. */
const UP: Point = [0, 1, 0]
const POST: Point = [1.62, -0.76, 0.84]

export const sonar: Fitting = {
  view: { azimuth: 58, elevation: 8, halfWidth: 1.8, target: [0.9, -0.3, 0.6] },
  fixed(shop) {
    const [x, y, z] = POST
    shop.add('frame', box([0.24, 0.03, 0.22], [x, y - 0.02, z], 0.008), pipe([[1.5, y - 0.03, 0.74], [1.12, -0.78, 0.62]], 0.024))
    shop.add('aluminium', aim(turned([[0, 0.07], [0.02, 0.07], [0.03, 0.05], [0.34, 0.045], [0.35, 0.06], [0.38, 0.06], [0.39, 0.045]], 24), POST, UP))
    shop.add('steel', aim(boltCircle(6, 0.085, 0, 0.011), [x, y, z], UP))
    shop.add('rubber', cable([[x - 0.05, y + 0.3, z], [x - 0.14, y + 0.2, z - 0.02], [x - 0.12, y + 0.03, z - 0.06], [x - 0.35, y, z - 0.18], [1.0, -0.84, 0.6]], 0.011))
    for (const side of [1, -1]) {
      shop.add('white', box([1.5, 0.13, 0.05], [-0.42, -0.66, side * 1.27], 0.02))
      shop.add('rubber', box([1.4, 0.07, 0.03], [-0.42, -0.665, side * 1.295], 0.012))
      for (const at of [-1.0, -0.42, 0.16]) shop.add('steel', box([0.05, 0.16, 0.03], [at, -0.655, side * 1.262], 0.006))
      shop.add('rubber', cable([[0.34, -0.66, side * 1.27], [0.5, -0.7, side * 1.2], [0.62, -0.78, side * 1.02], [0.7, -0.84, side * 0.8]], 0.011))
    }
  },
  moving: [
    {
      at: [POST[0], POST[1] + 0.4, POST[2]],
      build(shop) {
        shop.add('frame', aim(turned([[0, 0], [0, 0.075], [0.05, 0.08], [0.06, 0.07], [0.06, 0]], 28), [0, 0, 0], UP))
        // The face it sends and hears with is flat; the back is rounded for the water to slip past.
        shop.add('accent', box([0.09, 0.16, 0.3], [-0.01, 0.15, 0], 0.035))
        shop.add('rubber', box([0.02, 0.12, 0.26], [0.04, 0.15, 0], 0.008))
        shop.add('steel', aim(boltCircle(4, 0.05, 0, 0.007), [-0.01, 0.232, 0], UP))
      },
      move(piece, { time }) {
        piece.rotation.y = -time * 1.5
      },
    },
  ],
}
