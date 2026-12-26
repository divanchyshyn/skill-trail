import { TorusGeometry, Vector3 } from 'three'
import { box } from './assembly'
import { aim, boltCircle, cable, pipe, skin, turned } from './geometry'
import type { Point } from './geometry'
import { bottle, fine, porthole, ring, UP } from './stationDesign'
import type { Design } from './stationDesign'

const BALL: Point = [0, 1.35, 0]
const BALL_R = 1.72
/** An upright observatory on one mooring line, laid out like deep instrument platforms. */
export const observatory: Design = {
  min: new Vector3(-3.2, -5.4, -2.8),
  max: new Vector3(3.2, 5.2, 3.0),
  place: { behind: 13, up: 7.7, aside: 1.9, turn: 0.2 },
  view: { swing: -6, elevation: 4, halfWidth: 3.6, rise: -0.15 },
  build(shop) {
    const ball = (from: number, to: number, r: number): [number, number][] =>
      Array.from({ length: 21 }, (_, i) => {
        const a = from + ((to - from) * i) / 20
        return [Math.sin(a) * r, Math.cos(a) * r]
      })
    const at = BALL
    shop.add('orange', aim(turned(ball(-Math.PI / 2, 0, BALL_R), 80), at, UP), aim(turned(ball(0, Math.PI / 2, BALL_R), 80), at, UP))
    // The two halves are bolted together at the equator.
    shop.add('steel', aim(ring(-0.05, 0.05, BALL_R - 0.02, BALL_R + 0.11, 80), at, UP), aim(boltCircle(44, BALL_R + 0.065, 0.06, 0.026), at, UP))
    observatory.portholes.forEach((window) => porthole(shop, window))
    shop.add('orange', aim(turned(fine([[-0.75, 0.95], [-0.06, 0.95]]), 56), observatory.portholes[0].at, [0, 0, 1]))

    // Buoyancy: blocks of syntactic foam in a collar around the entry trunk.
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2 + 0.31
      const block = skin((u, v, out) => {
        const angle = (u - 0.5) * 0.56
        const s = v * Math.PI * 2
        const p = 2 / 6
        const rr = 1.02 + 0.36 * Math.sign(Math.cos(s)) * Math.pow(Math.abs(Math.cos(s)), p)
        const y = 0.46 * Math.sign(Math.sin(s)) * Math.pow(Math.abs(Math.sin(s)), p)
        out.set(Math.sin(angle) * rr, y, Math.cos(angle) * rr)
      }, 8, 40)
      shop.add('signal', block.rotateY(a).translate(0, 3.42, 0))
    }
    for (const y of [3.05, 3.78]) shop.add('steel', aim(ring(-0.025, 0.025, 1.36, 1.4, 64), [0, y, 0], UP))
    shop.add('white', aim(turned(fine([[0, 0.56], [1.3, 0.56]]), 40), [0, 2.85, 0], UP))
    shop.add('steel', aim(turned([[1.28, 0.56], [1.28, 0.7], [1.38, 0.72], [1.42, 0.7], [1.42, 0.4]], 40), [0, 2.85, 0], UP))
    shop.add('white', aim(turned([[1.4, 0.5], [1.48, 0.44], [1.58, 0.26], [1.61, 0]], 32), [0, 2.85, 0], UP))
    shop.add('steel', new TorusGeometry(0.16, 0.035, 8, 26).translate(0, 4.6, 0))
    shop.add('frame', pipe([[0.75, 3.6, -0.5], [0.95, 5.0, -0.6]], 0.03))
    shop.add('white', aim(turned([[0, 0.06], [0.18, 0.06], [0.24, 0.03], [0.25, 0]], 18), [0.95, 5.0, -0.6], UP))

    // Walkway for divers around the ball.
    const deck = 1.98
    shop.add('frame', new TorusGeometry(deck, 0.045, 10, 72).rotateX(Math.PI / 2).translate(0, -0.42, 0), new TorusGeometry(deck - 0.42, 0.03, 8, 72).rotateX(Math.PI / 2).translate(0, -0.42, 0))
    shop.add('steel', new TorusGeometry(deck, 0.022, 8, 72).rotateX(Math.PI / 2).translate(0, 0.3, 0), new TorusGeometry(deck, 0.016, 8, 72).rotateX(Math.PI / 2).translate(0, -0.06, 0))
    for (let i = 0; i < 20; i += 1) {
      const a = (i / 20) * Math.PI * 2
      const [c, s] = [Math.sin(a), Math.cos(a)]
      shop.add('steel', pipe([[c * deck, -0.42, s * deck], [c * deck, 0.3, s * deck]], 0.016, 0.05, 6))
      shop.add('frame', pipe([[c * 1.2, -0.42, s * 1.2], [c * deck, -0.42, s * deck]], 0.02, 0.05, 6))
    }
    shop.add('aluminium', aim(ring(-0.012, 0.012, 1.16, deck - 0.05, 64), [0, -0.4, 0], UP))

    // Column.
    const h = 0.74
    const corners: [number, number][] = [[h, h], [-h, h], [-h, -h], [h, -h]]
    for (const [x, z] of corners) {
      shop.add('frame', pipe([[x, -0.3, z], [x, -4.5, z]], 0.06, 0.1, 12))
      shop.add('frame', pipe([[x, -0.38, z], [x * 1.1, 0.12, z * 1.1]], 0.05))
    }
    const decks = [-0.55, -1.85, -3.15, -4.4]
    decks.forEach((y, level) => {
      corners.forEach(([x, z], i) => {
        const [nx, nz] = corners[(i + 1) % 4]
        shop.add('frame', pipe([[x, y, z], [nx, y, nz]], 0.038, 0.1, 8))
        // The sign hangs in front, so that side has no diagonals.
        if (level > 0 && i !== 0) shop.add('frame', pipe([[x, y, z], [nx, decks[level - 1], nz]], 0.026, 0.1, 8))
      })
    })
    // Batteries and electronics inside it.
    for (const [x, z] of [[-0.34, -0.3], [0.34, -0.3]] as const) {
      shop.add('aluminium', aim(turned(fine([[0, 0], [0, 0.22], [0.04, 0.25], [0.1, 0.25], [0.12, 0.23], [2.0, 0.23], [2.02, 0.25], [2.08, 0.25], [2.12, 0.22], [2.12, 0]]), 28), [x, -3.0, z], UP))
    }
    for (let i = 0; i < 4; i += 1) shop.add(i % 2 ? 'white' : 'graphite', bottle([-0.48 + i * 0.32, -4.36, 0.3], 0.95, 0.13))
    // Ballast drum and the end of the mooring line.
    shop.add('white', aim(turned(fine([[0, 0], [0, 0.95], [0.08, 1.02], [0.34, 1.02], [0.42, 0.95], [0.42, 0]]), 56), [0, -4.9, 0], UP))
    shop.add('steel', aim(boltCircle(18, 0.88, 0.43, 0.03), [0, -4.9, 0], UP), aim(turned([[0, 0.05], [0.1, 0.16], [0.34, 0.24], [0.4, 0.24]], 28), [0, -5.28, 0], UP))
    // Instrument arms to both sides.
    for (const side of [1, -1]) {
      shop.add('frame', pipe([[side * h, -3.15, 0], [side * 2.5, -3.15, 0]], 0.04), pipe([[side * h, -4.2, 0], [side * 2.0, -3.17, 0]], 0.026), pipe([[side * h, -2.1, 0], [side * 2.0, -3.13, 0]], 0.022))
      shop.add('orange', aim(turned([[-0.34, 0], [-0.34, 0.08], [-0.28, 0.13], [0.28, 0.13], [0.34, 0.08], [0.34, 0]], 24), [side * 2.45, -2.82, 0], UP))
      shop.add('steel', pipe([[side * 2.45, -3.15, 0], [side * 2.45, -2.48, 0]], 0.02))
      shop.add('frame', pipe([[side * 2.02, -0.42, 0.4], [side * 2.3, -0.35, 0.9]], 0.028))
    }
    // Rosette of water samplers to port.
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 9) * Math.PI * 2
      shop.add('graphite', aim(turned([[0, 0], [0, 0.05], [0.03, 0.06], [0.6, 0.06], [0.63, 0.05], [0.63, 0]], 12), [-1.65 + Math.cos(a) * 0.25, -3.95, Math.sin(a) * 0.25], UP))
    }
    shop.add('steel', new TorusGeometry(0.33, 0.016, 8, 32).rotateX(Math.PI / 2).translate(-1.65, -3.35, 0), new TorusGeometry(0.33, 0.016, 8, 32).rotateX(Math.PI / 2).translate(-1.65, -3.95, 0), pipe([[-1.65, -3.15, 0], [-1.65, -3.95, 0]], 0.03))
    shop.add('rubber',
      cable([[0.9, 0.2, 1.4], [1.1, -0.2, 1.3], [0.86, -0.8, 0.9], [0.82, -2.0, 0.84], [0.8, -3.1, 0.8]], 0.024),
      cable([[-0.9, 0.2, 1.4], [-1.05, -0.3, 1.3], [-0.84, -1.0, 0.88], [-0.84, -2.4, 0.84], [-0.9, -3.0, 0.5], [-1.5, -3.1, 0.1]], 0.02),
      cable([[2.4, -2.5, 0], [2.2, -2.3, 0.1], [1.5, -2.5, 0.3], [0.8, -2.2, 0.74]], 0.016),
    )
    shop.add('hose', cable([[0.74, -0.7, 0.8], [0.7, -1.4, 0.9], [0.74, -2.6, 0.86], [0.5, -3.3, 0.5]], 0.02))
    // Carrier of the sign and the lamps over it.
    for (const x of [-0.45, 0.45]) shop.add('frame', box([0.07, 2.3, 0.07], [x, -2.2, h + 0.08], 0.01))
    shop.add('frame', pipe([[-0.62, -0.42, 1.9], [-0.62, -0.72, 1.72]], 0.026), pipe([[0.62, -0.42, 1.9], [0.62, -0.72, 1.72]], 0.026))
  },
  sign: { at: [0, -2.28, 0.98], width: 1.7, height: 2.2 },
  portholes: [
    { at: [0, 1.42, BALL_R + 0.17], towards: [0, 0, 1], radius: 0.66 },
    { at: [Math.sin(0.98) * (BALL_R - 0.03), 1.62, Math.cos(0.98) * (BALL_R - 0.03)], towards: [Math.sin(0.98), 0.15, Math.cos(0.98)], radius: 0.3 },
    { at: [-Math.sin(0.98) * (BALL_R - 0.03), 1.62, Math.cos(0.98) * (BALL_R - 0.03)], towards: [-Math.sin(0.98), 0.15, Math.cos(0.98)], radius: 0.3 },
  ],
  lamps: [
    { at: [-0.62, -0.8, 1.72], towards: [0.15, -1, -0.42], size: 0.95 },
    { at: [0.62, -0.8, 1.72], towards: [-0.15, -1, -0.42], size: 0.95 },
    { at: [-2.32, -0.4, 0.96], towards: [-0.35, -1, 0.3], size: 1.2 },
    { at: [2.32, -0.4, 0.96], towards: [0.35, -1, 0.3], size: 1.2 },
  ],
  cones: [
    { at: [-2.32, -0.4, 0.96], towards: [-0.35, -1, 0.3], length: 5.4, spread: 0.38 },
    { at: [2.32, -0.4, 0.96], towards: [0.35, -1, 0.3], length: 5.4, spread: 0.38 },
  ],
  wash: [
    { at: [-0.62, -0.9, 1.95], power: 0.8 },
    { at: [0.62, -0.9, 1.95], power: 0.8 },
    { at: [-2.4, -0.5, 1.4], power: 0.5 },
    { at: [2.4, -0.5, 1.4], power: 0.5 },
    { at: [-1.7, 3.2, 2.7], power: 1.7 },
    { at: [1.7, 3.2, 2.7], power: 1.7 },
  ],
  tethers: [{ from: [0, -5.25, 0], to: [0, -26, 0], radius: 0.045 }],
}
