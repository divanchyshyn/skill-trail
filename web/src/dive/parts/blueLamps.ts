import { box } from '../assembly'
import { cable, pipe } from '../geometry'
import { addLampBody } from '../lamps'
import { colouredGlass } from './coloured'
import type { Fitting, PartLamp } from './fitting'

/** Blue light makes some corals, shrimps and fish glow in other colours. */
const COLOUR = [0.05, 0.22, 1] as const
const LAMPS: readonly PartLamp[] = [1, -1].map((side) => ({ at: [1.44, 0.62, side * 1.3], towards: [1, -0.3, side * -0.12], size: 1.0 }))

export const blueLamps: Fitting = {
  view: { azimuth: 30, elevation: 8, halfWidth: 2.1, target: [1.0, 0.2, 0.2] },
  beams: LAMPS.slice(0, 1).map((lamp) => ({ ...lamp, power: 0.75, spread: 0.42, colour: COLOUR })),
  fixed(shop) {
    for (const lamp of LAMPS) {
      const side = Math.sign(lamp.at[2])
      addLampBody(shop, lamp)
      shop.add('frame', pipe([[1.36, 0.5, side * 1.0], [1.36, 0.5, side * 1.36]], 0.024), pipe([[1.4, 0.82, side * 0.74], [1.36, 0.52, side * 1.26]], 0.014))
      shop.add('steel', box([0.07, 0.07, 0.06], [1.36, 0.5, side * 1.03], 0.012), box([0.05, 0.025, 0.22], [1.38, 0.51, side * 1.3], 0.006))
      shop.add('rubber', cable([[1.28, 0.66, side * 1.3], [1.18, 0.58, side * 1.22], [1.2, 0.36, side * 1.06], [1.2, 0.14, side * 1.0]], 0.01))
    }
  },
  extra(water) {
    const { mesh, light, dispose } = colouredGlass(water, LAMPS)
    return {
      object: mesh,
      update({ light: burning }) {
        light.setRGB(...COLOUR).multiplyScalar(26 * burning)
      },
      dispose,
    }
  },
}
