import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Assembly } from './assembly'
import { aim, foil, pipe, turned } from './geometry'
import type { Point } from './geometry'

/**
 * A thruster without its propeller, along `axis`: a nozzle with a wing section,
 * which adds thrust and protects the blades, and a motor held in the middle.
 */
export function addThruster(shop: Assembly, r: number, at: Point, axis: Point, guard: boolean): void {
  const s = r / 0.33
  const place = (geometry: Parameters<typeof aim>[0]) => aim(geometry, at, axis)
  shop.add('white', place(turned([
    [-0.2 * s, r + 0.045 * s], [-0.08 * s, r + 0.082 * s], [0.09 * s, r + 0.09 * s], [0.17 * s, r + 0.07 * s], [0.195 * s, r + 0.04 * s],
    [0.185 * s, r + 0.02 * s], [0.1 * s, r + 0.008 * s], [0, r + 0.004], [-0.12 * s, r + 0.012 * s], [-0.2 * s, r + 0.035 * s], [-0.2 * s, r + 0.045 * s],
  ], 48)))
  shop.add('accent', place(turned([[-0.02 * s, r + 0.0885 * s], [-0.018 * s, r + 0.0915 * s], [0.07 * s, r + 0.0935 * s], [0.072 * s, r + 0.0895 * s]], 48)))
  shop.add('graphite', place(turned([[-0.4 * s, 0], [-0.395 * s, 0.05 * s], [-0.36 * s, 0.082 * s], [-0.3 * s, 0.094 * s], [-0.08 * s, 0.094 * s], [-0.06 * s, 0.08 * s]], 24)))
  shop.add('aluminium', place(turned([[-0.31 * s, 0.096 * s], [-0.3 * s, 0.1 * s], [-0.28 * s, 0.1 * s], [-0.27 * s, 0.096 * s]], 24)))
  shop.add('graphite', place(mergeGeometries(Array.from({ length: 5 }, (_, i) =>
    foil(0.16 * s, 0.14 * s, r + 0.02 * s, 0.018 * s, 0).translate(-0.15 * s, 0, 0).rotateX((i / 5) * Math.PI * 2 + 0.3)))))
  if (!guard) return
  const x = 0.2 * s
  for (const ring of [0.4, 0.64, 0.88]) {
    const q = ring * r
    shop.add('steel', place(turned([[x - 0.004, q], [x, q + 0.005], [x + 0.004, q], [x, q - 0.005], [x - 0.004, q]], 32)))
  }
  shop.add('steel', place(mergeGeometries(Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2
    return pipe([[x, Math.cos(a) * 0.18 * r, Math.sin(a) * 0.18 * r], [x, Math.cos(a) * (r + 0.03 * s), Math.sin(a) * (r + 0.03 * s)]], 0.005, 0.05, 6)
  }))))
}
