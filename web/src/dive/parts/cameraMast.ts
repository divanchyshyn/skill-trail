import { CatmullRomCurve3, SphereGeometry, TubeGeometry, Vector3 } from 'three'
import { box } from '../assembly'
import { aim, boltCircle, pipe, turned } from '../geometry'
import type { Point } from '../geometry'
import type { Fitting, PartLamp } from './fitting'

const X = 0.72
const UP: Point = [0, 1, 0]

/** Coiled cable, as on a telephone: it stretches when the mast goes up. */
function coil(from: number, to: number, radius: number, turns: number): TubeGeometry {
  const points = Array.from({ length: turns * 10 + 1 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 2
    return new Vector3(X + Math.cos(angle) * radius, from + ((to - from) * i) / (turns * 10), Math.sin(angle) * radius)
  })
  return new TubeGeometry(new CatmullRomCurve3(points), turns * 14, 0.007, 5)
}

const RING: readonly PartLamp[] = [-1, 1].map((side) => ({ at: [0.1, 0.0, side * 0.17], towards: [1, 0, 0], size: 0.45 }))

/** A mast in three stages with a camera that looks around on top. */
export const cameraMast: Fitting = {
  view: { azimuth: 40, elevation: 6, halfWidth: 1.7, target: [0.5, 1.1, 0] },
  fixed(shop) {
    const post = (profile: [number, number][]) => aim(turned(profile, 28), [X, 0, 0], UP)
    shop.add('aluminium', post([[0.84, 0], [0.84, 0.13], [0.885, 0.13], [0.895, 0.12], [0.9, 0.075]]))
    shop.add('steel', aim(boltCircle(8, 0.108, 0.893, 0.011), [X, 0, 0], UP))
    shop.add('white', post([[0.88, 0.062], [1.3, 0.062]]))
    shop.add('aluminium', post([[1.27, 0.062], [1.27, 0.076], [1.34, 0.076], [1.35, 0.068], [1.35, 0.045]]))
    shop.add('aluminium', post([[1.34, 0.046], [1.68, 0.046]]))
    shop.add('frame', post([[1.65, 0.046], [1.65, 0.06], [1.71, 0.06], [1.72, 0.05], [1.72, 0.032]]))
    shop.add('steel', post([[1.71, 0.032], [2.0, 0.032]]))
    // Stays down to the deck, and the clamps on the collar.
    for (const [x, z] of [[-0.2, 0.26], [-0.2, -0.26], [0.26, 0.2], [0.26, -0.2]]) {
      shop.add('steel', pipe([[X, 1.28, 0], [X + x, 0.84, z]], 0.01, 0.05, 6))
    }
    shop.add('steel', box([0.03, 0.03, 0.18], [X + 0.02, 1.305, 0], 0.006))
    shop.add('rubber', coil(1.36, 1.98, 0.062, 11))
    shop.add('rubber', pipe([[X - 0.062, 1.36, 0], [X - 0.075, 1.1, 0.02], [X - 0.075, 0.88, 0.03]], 0.008, 0.05, 6))
  },
  moving: [
    {
      at: [X, 2.0, 0],
      build(shop) {
        // Pan head and fork.
        shop.add('frame', aim(turned([[-0.02, 0], [-0.02, 0.06], [0.06, 0.066], [0.07, 0.055], [0.07, 0]], 24), [0, 0, 0], UP))
        shop.add('white', box([0.07, 0.035, 0.29], [0, 0.085, 0], 0.012))
        for (const side of [1, -1]) shop.add('white', box([0.075, 0.2, 0.022], [0, 0.165, side * 0.134], 0.01))
      },
      move(piece, { time }) {
        piece.rotation.y = -0.35 + 0.75 * Math.sin(time * 0.23)
      },
    },
    {
      on: 0,
      at: [0, 0.21, 0],
      build(shop) {
        shop.add('white', aim(turned([[-0.17, 0], [-0.17, 0.05], [-0.15, 0.085], [-0.12, 0.1], [0.1, 0.1], [0.115, 0.094]], 32), [0, 0, 0]))
        shop.add('aluminium', aim(turned([[0.1, 0.1], [0.1, 0.112], [0.14, 0.112], [0.148, 0.104], [0.148, 0.084], [0.13, 0.08]], 32), [0, 0, 0]))
        shop.add('rubber', new SphereGeometry(0.083, 24, 12).scale(0.55, 1, 1).translate(0.13, 0, 0))
        shop.add('steel', aim(boltCircle(10, 0.098, 0.146, 0.006), [0, 0, 0]))
        shop.add('steel', pipe([[0, 0, -0.15], [0, 0, 0.15]], 0.02))
        shop.add('orange', aim(turned([[-0.06, 0.101], [-0.055, 0.104], [-0.02, 0.104], [-0.015, 0.101]], 32), [0, 0, 0]))
        shop.add('rubber', pipe([[-0.17, 0, 0], [-0.24, -0.02, 0], [-0.22, -0.16, 0], [-0.05, -0.17, 0]], 0.008, 0.05, 6))
        for (const { at } of RING) shop.add('frame', box([0.05, 0.03, 0.09], [0.02, 0, at[2] * 0.82], 0.008))
      },
      lamps: RING,
      move(piece, { time }) {
        piece.rotation.z = -0.12 + 0.16 * Math.sin(time * 0.31 + 1)
      },
    },
  ],
}
