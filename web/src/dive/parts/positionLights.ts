import { Group } from 'three'
import type { Object3D } from 'three'
import { aim, pipe, turned } from '../geometry'
import type { Point } from '../geometry'
import type { Lamp } from '../lamps'
import type { WaterUniforms } from '../waterShader'
import { box } from '../assembly'
import { colouredGlass } from './coloured'
import type { Extra, Fitting } from './fitting'

/** Green to the right, red to the left, white behind, as on every ship, and a slow flash on top. */
const GREEN: Lamp = { at: [0.06, 1.32, 0.38], towards: [0.7, 0, 1], size: 0.62 }
const RED: Lamp = { at: [0.06, 1.32, -0.38], towards: [0.7, 0, -1], size: 0.62 }
const STERN: Lamp = { at: [-3.42, 1.12, 0], towards: [-1, 0, 0], size: 0.45 }
/** The flash shines all round, so its glass faces four ways. */
const TOP: Point = [-0.72, 1.62, 0]
const FLASH: readonly Lamp[] = ([[1, 0.2, 0], [0, 0.2, 1], [-1, 0.2, 0], [0, 0.2, -1]] as const).map((towards) => ({
  at: [TOP[0] + towards[0] * 0.022, TOP[1], TOP[2] + towards[2] * 0.022],
  towards,
  size: 0.42,
}))

const FLASH_EVERY = 2.4

/** A short double flash, then dark. */
export function flash(time: number): number {
  const at = ((time % FLASH_EVERY) + FLASH_EVERY) % FLASH_EVERY
  const pulse = (from: number): number => (at >= from ? Math.exp(-(at - from) * 16) : 0)
  return Math.min(1, pulse(0) + pulse(0.28))
}

function lights(water: WaterUniforms): Extra {
  const object = new Group()
  const set = [
    { ...colouredGlass(water, [GREEN]), colour: [0.05, 1, 0.3] },
    { ...colouredGlass(water, [RED]), colour: [1, 0.05, 0.03] },
    { ...colouredGlass(water, [STERN, ...FLASH]), colour: [1, 0.95, 0.85] },
  ] as const
  object.add(...set.map(({ mesh }): Object3D => mesh))
  return {
    object,
    update({ time }) {
      set[0].light.setRGB(...set[0].colour).multiplyScalar(9)
      set[1].light.setRGB(...set[1].colour).multiplyScalar(12)
      set[2].light.setRGB(...set[2].colour).multiplyScalar(1 + 26 * flash(time))
    },
    dispose() {
      set.forEach((item) => item.dispose())
    },
  }
}

export const positionLights: Fitting = {
  view: { azimuth: 38, elevation: 12, halfWidth: 1.7, target: [-0.3, 0.9, 0] },
  fixed(shop) {
    for (const { at, towards, size } of [GREEN, RED, STERN]) {
      const r = 0.095 * size
      shop.add('frame', aim(turned([[-0.07, 0], [-0.07, r * 0.8], [-0.05, r], [0.02, r]], 24), at, towards))
      shop.add('aluminium', aim(turned([[0.005, r * 1.02], [0.024, r * 1.1], [0.034, r * 1.04], [0.034, r * 0.9]], 24), at, towards))
    }
    for (const side of [1, -1]) shop.add('frame', box([0.12, 0.16, 0.1], [-0.0, 1.3, side * 0.28], 0.02))
    shop.add('frame', pipe([[-3.36, 1.1, 0], [-3.3, 1.02, 0]], 0.014))
    const up: Point = [0, 1, 0]
    shop.add('aluminium', aim(turned([[-0.2, 0.05], [-0.18, 0.05], [-0.17, 0.02], [-0.05, 0.02], [-0.045, 0.045], [-0.035, 0.045]], 20), TOP, up), aim(turned([[0.04, 0.045], [0.055, 0.045], [0.07, 0.02], [0.07, 0]], 20), TOP, up))
  },
  extra: lights,
}
