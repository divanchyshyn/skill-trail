import { box } from '../assembly'
import { cable, pipe } from '../geometry'
import type { PartLamp, Fitting } from './fitting'

/** Four LED floodlights on a rack over the dome, like those on work-class research boats. */
const PANELS: readonly PartLamp[] = [-0.75, -0.26, 0.26, 0.75].map((z) => ({
  at: [1.56, 1.36, z],
  towards: [1, -0.4, z * 0.35],
  size: 0.78,
  panel: true,
}))

export const lightBar: Fitting = {
  view: { azimuth: 38, elevation: 12, halfWidth: 1.9, target: [0.9, 0.7, 0] },
  lamps: PANELS,
  // One wide field of light instead of four that nobody can tell apart.
  beams: [{ at: [1.56, 1.36, 0], towards: [1, -0.4, 0], size: 1, power: 1.5, spread: 0.95 }],
  fixed(shop) {
    // Two rails with feet clamped to the arch.
    shop.add('frame', pipe([[1.46, 1.44, -0.98], [1.46, 1.44, 0.98]], 0.022), pipe([[1.46, 1.28, -0.98], [1.46, 1.28, 0.98]], 0.022))
    for (const side of [1, -1]) {
      shop.add('frame', pipe([[1.46, 1.44, side * 0.98], [1.46, 1.28, side * 0.98]], 0.022))
      shop.add('frame', pipe([[1.42, 1.05, side * 0.42], [1.46, 1.44, side * 0.48]], 0.02))
      shop.add('frame', pipe([[1.41, 0.93, side * 0.62], [1.46, 1.28, side * 0.86]], 0.016))
      shop.add('frame', pipe([[1.0, 0.83, side * 0.3], [1.46, 1.28, side * 0.48]], 0.016))
      shop.add('steel', box([0.07, 0.05, 0.05], [1.42, 1.06, side * 0.42], 0.01), box([0.07, 0.05, 0.05], [1.41, 0.93, side * 0.63], 0.01))
    }
    for (const { at } of PANELS) {
      const z = at[2]
      // Yoke, junction box and lead.
      shop.add('steel', box([0.1, 0.012, 0.08], [1.5, 1.492, z], 0.004), box([0.1, 0.012, 0.08], [1.5, 1.228, z], 0.004))
      shop.add('aluminium', box([0.05, 0.05, 0.09], [1.43, 1.36, z], 0.01))
      shop.add('rubber', cable([[1.41, 1.36, z], [1.36, 1.3, z * 0.97], [1.42, 1.26, z * 0.9], [1.44, 1.25, z * 0.8]], 0.008))
    }
    shop.add('rubber', cable([[1.44, 1.25, 0.6], [1.36, 1.1, 0.44], [1.15, 0.98, 0.36], [0.95, 0.86, 0.3]], 0.011))
  },
}
