import { TorusGeometry, Vector3 } from 'three'
import { box } from './assembly'
import { aim, boltCircle, cable, pipe, turned, UP } from './geometry'
import type { Point } from './geometry'
import { bottle, fine, porthole, ring } from './stationDesign'
import type { Design } from './stationDesign'

const HULL_R = 1.5
/** A lying pressure hull, laid out like the habitats that people have lived in on the seabed. */
export const habitat: Design = {
  min: new Vector3(-5.2, -4.2, -2.4),
  max: new Vector3(5.2, 3.6, 2.9),
  place: { behind: 9.5, up: 4.2, aside: 0.5, turn: 0.42 },
  view: { swing: -16, elevation: 5, halfWidth: 3.3, rise: 0 },
  build(shop) {
    const end: [number, number][] = [[4.32, 0], [4.3, 0.34], [4.2, 0.72], [4.02, 1.06], [3.8, 1.3], [3.55, 1.45], [3.3, HULL_R]]
    const profile: [number, number][] = [...end.map(([x, r]): [number, number] => [-x, r]), ...[...end].reverse()]
    shop.add('signal', turned(fine(profile), 72))
    for (const x of [-3.3, -2.12, -0.98, 0.98, 2.12, 3.3]) shop.add(Math.abs(x) > 3 ? 'frame' : 'signal', ring(x - 0.045, x + 0.045, HULL_R - 0.02, HULL_R + 0.085, 72))
    // Welded doubler plates and lifting lugs.
    for (const x of [-2.6, 2.6]) shop.add('steel', new TorusGeometry(0.13, 0.035, 8, 24).translate(x, 1.72, 0), box([0.34, 0.05, 0.2], [x, 1.54, 0], 0.01))
    habitat.portholes.forEach((window) => porthole(shop, window))

    // Buoyancy tanks along the shoulders.
    for (const z of [0.98, -0.98]) {
      shop.add('white', turned(fine([[-2.5, 0], [-2.48, 0.16], [-2.38, 0.29], [-2.2, 0.36], [2.2, 0.36], [2.38, 0.29], [2.48, 0.16], [2.5, 0]]), 32).translate(0, 1.62, z))
      for (const x of [-1.7, 0, 1.7]) {
        shop.add('steel', ring(x - 0.03, x + 0.03, 0.35, 0.375, 32).translate(0, 1.62, z))
        shop.add('frame', box([0.1, 0.4, 0.16], [x, 1.35, z * 0.82], 0.02))
      }
    }

    // Entry trunk with a collar the submarine could dock to.
    shop.add('white', aim(turned(fine([[0, 0.56], [0.62, 0.56]]), 40), [2.55, 1.35, 0], UP))
    shop.add('steel', aim(turned([[0.6, 0.56], [0.6, 0.72], [0.7, 0.74], [0.76, 0.72], [0.76, 0.5]], 40), [2.55, 1.35, 0], UP))
    shop.add('steel', aim(boltCircle(20, 0.65, 0.765, 0.022), [2.55, 1.35, 0], UP))
    shop.add('white', aim(turned([[0.72, 0.5], [0.8, 0.46], [0.9, 0.3], [0.94, 0]], 36), [2.55, 1.35, 0], UP))
    shop.add('steel', new TorusGeometry(0.17, 0.02, 8, 26).rotateX(Math.PI / 2).translate(2.55, 2.4, 0), pipe([[2.55, 2.25, 0], [2.55, 2.4, 0]], 0.022))

    // Mast with strobe, transponder and camera.
    shop.add('frame', pipe([[-2.6, 1.4, -0.2], [-2.6, 3.1, -0.2]], 0.045), pipe([[-2.6, 2.3, -0.2], [-2.1, 1.7, -0.2]], 0.022), pipe([[-3.0, 2.86, -0.2], [-2.2, 2.86, -0.2]], 0.024))
    shop.add('white', aim(turned([[0, 0.07], [0.2, 0.07], [0.26, 0.04], [0.27, 0]], 18), [-2.6, 3.1, -0.2], UP))
    shop.add('rubber', aim(turned([[0, 0.06], [0.24, 0.06], [0.3, 0.03], [0.31, 0]], 18), [-3.0, 2.88, -0.2], UP), pipe([[-2.2, 2.86, -0.2], [-2.2, 3.4, -0.2]], 0.012))

    // Load frame under the hull.
    for (const z of [1.12, -1.12]) {
      shop.add('frame', box([7.4, 0.2, 0.05], [0, -1.62, z], 0.01), box([7.4, 0.04, 0.2], [0, -1.53, z], 0.008), box([7.4, 0.04, 0.2], [0, -1.71, z], 0.008))
      shop.add('frame', box([7.4, 0.04, 0.2], [0, -2.95, z], 0.008), box([7.4, 0.16, 0.05], [0, -2.87, z], 0.008))
      for (const x of [-3.5, -1.2, 1.2, 3.5]) shop.add('frame', pipe([[x, -1.66, z], [x, -2.9, z]], 0.06))
      for (const [a, b] of [[-3.5, -1.2], [1.2, 3.5]]) shop.add('frame', pipe([[a, -1.76, z], [b, -2.86, z]], 0.032), pipe([[a, -2.86, z], [b, -1.76, z]], 0.032))
      for (const x of [-3.0, -1.4, 1.4, 3.0]) shop.add('frame', box([0.12, 0.62, 0.08], [x, -1.32, z * 0.93], 0.01))
    }
    for (const x of [-3.5, -1.2, 1.2, 3.5]) shop.add('frame', pipe([[x, -1.62, -1.12], [x, -1.62, 1.12]], 0.05), pipe([[x, -2.9, -1.12], [x, -2.9, 1.12]], 0.05))
    // Ballast.
    for (const z of [0.66, -0.66]) {
      shop.add('graphite', turned(fine([[-0.95, 0], [-0.93, 0.2], [-0.85, 0.32], [-0.72, 0.38], [2.9, 0.38], [3.03, 0.32], [3.11, 0.2], [3.13, 0]]), 32).translate(0, -2.42, z))
      for (const x of [0.1, 1.2, 2.3]) shop.add('steel', ring(x - 0.03, x + 0.03, 0.37, 0.395, 32).translate(0, -2.42, z))
    }
    // Wet porch: divers come in from below.
    shop.add('white', aim(turned(fine([[0, 0.98], [1.75, 0.98]]), 48), [-2.35, -3.0, 0], UP))
    for (const y of [-2.98, -2.2]) shop.add('steel', aim(ring(0, 0.09, 0.97, 1.05, 48), [-2.35, y, 0], UP))
    for (const side of [0.3, -0.3]) shop.add('aluminium', pipe([[-2.35 + side, -2.4, 0.55], [-2.35 + side, -4.0, 0.75]], 0.026))
    for (let i = 0; i < 6; i += 1) shop.add('aluminium', pipe([[-2.65, -2.95 - i * 0.2, 0.62 + i * 0.024], [-2.05, -2.95 - i * 0.2, 0.62 + i * 0.024]], 0.018))

    // Breathing gas on a rack.
    for (let i = 0; i < 6; i += 1) shop.add(i % 3 === 1 ? 'white' : 'graphite', bottle([1.55 + i * 0.29, -2.86, 1.32], 1.0, 0.125))
    shop.add('steel', pipe([[1.4, -2.5, 1.47], [3.2, -2.5, 1.47]], 0.014), pipe([[1.4, -2.05, 1.47], [3.2, -2.05, 1.47]], 0.014), pipe([[1.5, -1.64, 1.32], [3.1, -1.64, 1.32]], 0.018))
    shop.add('hose', cable([[3.1, -1.64, 1.32], [3.45, -1.5, 1.4], [3.55, -1.1, 1.2], [3.4, -0.7, 1.28]], 0.02))
    shop.add('rubber',
      cable([[-3.3, -1.5, 1.2], [-3.55, -1.0, 1.15], [-3.42, -0.2, 1.42], [-3.42, 0.8, 1.2], [-3.1, 1.4, 0.7], [-2.7, 1.62, 0]], 0.024),
      cable([[-1.0, -1.5, 1.2], [-0.95, -1.34, 1.0], [-0.92, -1.15, 1.16]], 0.022),
      cable([[1.0, -1.5, 1.2], [1.1, -1.25, 1.1], [0.95, -1.12, 1.18]], 0.022),
    )
    shop.add('zinc', box([0.5, 0.09, 0.1], [0.4, -1.66, 1.2], 0.02), box([0.5, 0.09, 0.1], [-0.5, -1.66, 1.2], 0.02))
    // Hand rails for divers.
    for (const x of [-2.55, 2.55]) shop.add('steel', pipe([[x - 0.75, -0.62, 1.42], [x - 0.75, -0.66, 1.58], [x + 0.75, -0.66, 1.58], [x + 0.75, -0.62, 1.42]], 0.02, 0.06, 8))
    // Carrier of the sign and the lamps over it.
    for (const x of [-0.5, 0.5]) shop.add('frame', box([0.07, 2.1, 0.08], [x, 0.02, 1.6], 0.01))
    for (const x of [-0.62, 0.62]) shop.add('frame', pipe([[x, 1.38, 0.7], [x, 1.72, 1.55], [x, 1.66, 2.12]], 0.028, 0.16, 8))
    shop.add('frame', pipe([[-0.85, 1.66, 2.12], [0.85, 1.66, 2.12]], 0.026))
    for (const x of [-3.6, 3.6]) shop.add('frame', pipe([[x * 0.95, -1.55, 1.12], [x, -1.4, 1.75]], 0.03))
  },
  sign: { at: [0, 0.06, 1.72], width: 1.62, height: 2.06 },
  portholes: [-2.68, -1.56, 1.56, 2.68].map((x) => ({ at: [x, 0.3, 1.46], towards: [0, 0.2, 1], radius: 0.34 })),
  lamps: [
    { at: [-0.55, 1.58, 2.14], towards: [0.12, -1, -0.32], size: 0.95 },
    { at: [0.55, 1.58, 2.14], towards: [-0.12, -1, -0.32], size: 0.95 },
    { at: [-3.6, -1.42, 1.8], towards: [-0.25, -1, 0.35], size: 1.25 },
    { at: [3.6, -1.42, 1.8], towards: [0.25, -1, 0.35], size: 1.25 },
  ],
  cones: [
    { at: [-3.6, -1.42, 1.8], towards: [-0.25, -1, 0.35], length: 5, spread: 0.4 },
    { at: [3.6, -1.42, 1.8], towards: [0.25, -1, 0.35], length: 5, spread: 0.4 },
    { at: [-2.35, -2.3, 0], towards: [0, -1, 0], length: 4.6, spread: 0.36 },
  ],
  wash: [
    { at: [-0.55, 1.6, 2.3], power: 1 },
    { at: [0.55, 1.6, 2.3], power: 1 },
    { at: [-3.6, -1.5, 2.0], power: 0.55 },
    { at: [3.6, -1.5, 2.0], power: 0.55 },
    { at: [-2.6, 2.4, 1.6], power: 0.6 },
    { at: [2.6, 2.6, 1.6], power: 0.6 },
  ],
  tethers: [[-3.5, 1.12], [3.5, 1.12], [-3.5, -1.12], [3.5, -1.12]].map(([x, z]) => ({ from: [x, -2.95, z] as Point, to: [x * 1.1, -22, z * 1.2] as Point, radius: 0.03 })),
}
