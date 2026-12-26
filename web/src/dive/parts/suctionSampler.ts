import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { aim, boltCircle, cable, pipe, turned } from '../geometry'
import { box } from '../assembly'
import type { Point } from '../geometry'
import type { Fitting } from './fitting'

/** Works like a gentle vacuum cleaner: small animals go through the hose into one of six jars. */
const UP: Point = [0, 1, 0]
const AT: Point = [0.3, -1.24, 1.4]
const JARS = 6

/** Stands still at a jar, then turns to the next one. */
export function carouselAngle(time: number): number {
  const step = Math.floor(time / 5)
  const t = Math.min(1, (time / 5 - step) * 4)
  return ((step + t * t * (3 - 2 * t)) * Math.PI * 2) / JARS
}

export const suctionSampler: Fitting = {
  view: { azimuth: 60, elevation: 12, halfWidth: 1.5, target: [0.3, -0.7, 1.0] },
  fixed(shop) {
    const [x, y, z] = AT
    // A shelf outside the skid, with the pump behind the jars.
    shop.add('frame', box([0.9, 0.025, 0.5], [x - 0.14, y - 0.07, z - 0.02], 0.01), aim(turned([[-0.06, 0.09], [-0.03, 0.09], [-0.02, 0.05], [0, 0.05]], 24), AT, UP))
    for (const at of [x - 0.5, x + 0.2]) shop.add('frame', pipe([[at, y - 0.09, z + 0.2], [at, y - 0.1, 0.8]], 0.022), pipe([[at, y - 0.09, z + 0.05], [at, -0.72, 0.98]], 0.014))
    shop.add('white', turned([[-0.16, 0], [-0.16, 0.08], [-0.14, 0.095], [0.1, 0.095], [0.12, 0.08], [0.12, 0]], 28).translate(x - 0.42, y + 0.05, z))
    shop.add('steel', boltCircle(8, 0.08, 0.122, 0.006).translate(x - 0.42, y + 0.05, z))
    // A ribbed hose with a wide mouth, held out in front.
    const line: Point[] = [[x + 0.15, y + 0.3, z], [x + 0.26, y + 0.42, z + 0.02], [x + 0.46, y + 0.36, z + 0.05], [x + 0.56, y + 0.12, z + 0.07], [x + 0.6, y - 0.1, z + 0.08]]
    shop.add('hose', cable(line, 0.032))
    shop.add('frame', aim(turned([[-0.05, 0.036], [0.03, 0.04], [0.12, 0.07], [0.12, 0.062], [0.03, 0.032]], 24), line[line.length - 1], [0.15, -1, 0]))
    shop.add('frame', pipe([[x + 0.25, y - 0.07, z + 0.1], [x + 0.52, y + 0.02, z + 0.1]], 0.012), box([0.06, 0.05, 0.05], [x + 0.55, y + 0.03, z + 0.08], 0.01))
    shop.add('rubber', cable([[x - 0.42, y + 0.14, z], [x - 0.34, y + 0.32, z + 0.02], [x - 0.12, y + 0.38, z + 0.02], [x - 0.02, y + 0.29, z]], 0.02))
  },
  moving: [
    {
      at: AT,
      build(shop) {
        const jars = (make: (at: Point) => ReturnType<typeof aim>) =>
          mergeGeometries(Array.from({ length: JARS }, (_, i) => {
            const a = (i / JARS) * Math.PI * 2 + Math.PI / 2
            return make([Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15])
          }))
        shop.add('acrylic', jars((at) => aim(turned([[0.02, 0], [0.02, 0.055], [0.04, 0.062], [0.22, 0.062]], 22), at, UP)))
        shop.add('orange', jars((at) => aim(turned([[0.215, 0.064], [0.215, 0.068], [0.25, 0.068], [0.255, 0.06], [0.255, 0]], 22), at, UP)))
        shop.add('frame', aim(turned([[0, 0], [0, 0.225], [0.015, 0.225], [0.015, 0]], 40), [0, 0, 0], UP))
        shop.add('aluminium', aim(turned([[0.26, 0], [0.26, 0.225], [0.275, 0.225], [0.275, 0]], 40), [0, 0, 0], UP), pipe([[0, 0, 0], [0, 0.3, 0]], 0.022))
        shop.add('steel', aim(boltCircle(6, 0.05, 0.277, 0.008), [0, 0, 0], UP), box([0.05, 0.02, 0.05], [0, 0.3, 0], 0.005))
      },
      move(piece, { time }) {
        piece.rotation.y = carouselAngle(time)
      },
    },
  ],
}
