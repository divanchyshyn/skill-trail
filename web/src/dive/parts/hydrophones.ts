import { SphereGeometry } from 'three'
import { aim, cable, pipe, turned } from '../geometry'
import type { Point } from '../geometry'
import type { Fitting } from './fitting'

/** Four underwater microphones, held far apart: from the small delays between them the crew can tell where a sound comes from. */
const FOOT: Point = [-0.98, 1.42, 0]
const HUB: Point = [-0.98, 1.86, 0]
const ENDS: readonly Point[] = [[-0.98, 2.42, 0], [-0.4, 1.72, 0], [-1.27, 1.72, 0.5], [-1.27, 1.72, -0.5]]

export const hydrophones: Fitting = {
  view: { azimuth: 50, elevation: 8, halfWidth: 1.9, target: [-0.6, 1.0, 0] },
  fixed(shop) {
    shop.add('aluminium', aim(turned([[0, 0.09], [0.02, 0.09], [0.03, 0.045], [0.42, 0.035], [0.44, 0.05]], 24), FOOT, [0, 1, 0]))
    shop.add('white', new SphereGeometry(0.062, 20, 14).translate(...HUB))
    for (const end of ENDS) {
      const along = end.map((value, i) => value - HUB[i]) as unknown as Point
      const length = Math.hypot(...along)
      shop.add('white', aim(turned([[0.04, 0.017], [length - 0.1, 0.012]], 14), HUB, along))
      // Rubber mounts keep the boat's own noise out.
      shop.add('orange', aim(turned([[length - 0.115, 0.013], [length - 0.11, 0.026], [length - 0.09, 0.026], [length - 0.085, 0.013]], 18), HUB, along))
      shop.add('rubber', aim(turned([[length - 0.09, 0.02], [length - 0.02, 0.034], [length + 0.04, 0.034], [length + 0.065, 0.022], [length + 0.072, 0]], 22), HUB, along))
      const near = HUB.map((value, i) => value + along[i] * 0.55 + (i === 1 ? 0.03 : 0)) as unknown as Point
      shop.add('rubber', cable([HUB, near, end], 0.006))
    }
    shop.add('rubber', pipe([[HUB[0] - 0.04, HUB[1] - 0.03, 0.03], [FOOT[0] - 0.05, FOOT[1] + 0.2, 0.04], [FOOT[0] - 0.06, FOOT[1], 0.04]], 0.009))
  },
}
