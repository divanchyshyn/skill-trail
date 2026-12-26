import {
  BoxGeometry,
  BufferAttribute,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three'
import type { BufferGeometry, IUniform, Object3D, Texture } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Assembly, box, repaint, shadeEvenly } from './assembly'
import type { Breathe } from './breathe'
import { aim, boltCircle, cable, foil, hullForm, pipe, propeller, skin, turned, UP } from './geometry'
import type { Point, Section } from './geometry'
import { buildHullLights, createHullLightUniforms, floodBeams, hullLightGlass, HULL_LIGHT_DECLARATIONS, HULL_LIGHT_GLSL } from './hullLights'
import { hullPaint, hullRelief, liveryOf, sailPaint, sailRelief } from './hullPaint'
import { addThruster } from './thruster'
import { addLampBody, beamOf, lampGlass, lampMaterial, PASS_VERTEX } from './lamps'
import type { Beam, Lamp } from './lamps'
import { createSurroundings } from './occlusion'
import { FITTINGS } from './parts'
import type { PartId } from './parts'
import type { Moment } from './parts/fitting'
import { mountPart } from './parts/mount'
import type { MountedPart } from './parts/mount'
import { GRIME_GLSL, submerge, WATER_GLSL } from './waterShader'
import type { WaterUniforms } from './waterShader'

/**
 * A two-person research submarine, about 6 m long, drawn in metres.
 * x points to the bow, y up, z to starboard.
 *
 * Laid out like real 1000 m boats: a pressure hull with an acrylic dome in
 * front, a free-flooding fairing around it, ballast tanks along the sides,
 * batteries slung low for stability, thrusters clear of the hull and a skid to
 * land on.
 */

const HULL: Section[] = [
  { at: -3.55, centre: 0.2, half: 0.02, up: 0.05, down: 0.02 },
  { at: -3.5, centre: 0.2, half: 0.1, up: 0.16, down: 0.1 },
  { at: -3.2, centre: 0.18, half: 0.24, up: 0.32, down: 0.24 },
  { at: -2.6, centre: 0.1, half: 0.5, up: 0.56, down: 0.5, square: 2.1 },
  { at: -1.8, centre: 0.03, half: 0.78, up: 0.8, down: 0.76, square: 2.3 },
  { at: -0.8, half: 0.9, up: 0.89, down: 0.87, square: 2.45 },
  { at: 0.4, half: 0.91, up: 0.89, down: 0.88, square: 2.35 },
  { at: 1.0, half: 0.885, up: 0.88, down: 0.88, square: 2.1 },
  { at: 1.3, half: 0.86, up: 0.86, down: 0.86, square: 2 },
]

const DOME_X = 1.34
const DOME_RADIUS = 0.8

const TANK: Section[] = [
  { at: -2.0, half: 0.02, up: 0.02, down: 0.02 },
  { at: -1.94, half: 0.12, up: 0.12, down: 0.12 },
  { at: -1.7, half: 0.22, up: 0.23, down: 0.23, square: 2.3 },
  { at: -1.2, half: 0.26, up: 0.29, down: 0.27, square: 2.7 },
  { at: 0.4, half: 0.26, up: 0.29, down: 0.27, square: 2.7 },
  { at: 0.85, half: 0.23, up: 0.25, down: 0.24, square: 2.4 },
  { at: 1.08, half: 0.12, up: 0.13, down: 0.13 },
  { at: 1.13, half: 0.02, up: 0.02, down: 0.02 },
]

const LAMPS: readonly Lamp[] = [
  { at: [1.5, 0.9, 0.62], towards: [1, -0.58, 0.1], size: 1.12 },
  { at: [1.5, 0.9, -0.62], towards: [1, -0.58, -0.1], size: 1.12 },
  { at: [1.44, -0.5, 1.1], towards: [1, -0.12, 0.05], size: 0.85 },
  { at: [1.44, -0.5, -1.1], towards: [1, -0.12, -0.05], size: 0.85 },
]

const THRUSTERS: readonly { at: Point; axis: Point; radius: number; spin: number }[] = [
  { at: [-2.62, 0.12, 0.98], axis: [1, 0, 0], radius: 0.29, spin: 1 },
  { at: [-2.62, 0.12, -0.98], axis: [1, 0, 0], radius: 0.29, spin: -1 },
  { at: [-0.95, 0.36, 1.18], axis: UP, radius: 0.21, spin: -1 },
  { at: [-0.95, 0.36, -1.18], axis: UP, radius: 0.21, spin: 1 },
]

function buildBow(shop: Assembly): void {
  // Forged ring that clamps the acrylic to the pressure hull.
  shop.add(
    'aluminium',
    turned([
      [1.22, 0.85], [1.22, 0.93], [1.235, 0.945], [1.33, 0.945], [1.345, 0.93], [1.345, 0.875], [1.36, 0.862],
      [1.395, 0.835], [1.4, 0.82], [1.4, 0.795], [1.36, 0.785],
    ], 72),
  )
  shop.add('steel', boltCircle(36, 0.905, 1.352, 0.017))
  shop.add('rubber', new TorusGeometry(0.802, 0.012, 8, 72).rotateY(Math.PI / 2).translate(1.405, 0, 0))

  // Cabin seen through the dome: lining, bulkhead, floor, two seats, console.
  shop.add('lining', turned([[1.36, 0.775], [0.25, 0.755], [0.12, 0.6], [0.1, 0]], 40))
  shop.add('aluminium', turned([[0.3, 0.5], [0.33, 0.5], [0.33, 0.44], [0.3, 0.44]], 32))
  shop.add('lining', box([1.0, 0.04, 1.1], [0.85, -0.46, 0], 0.01))
  for (const side of [-0.31, 0.31]) {
    shop.add(
      'seat',
      box([0.42, 0.11, 0.42], [0.78, -0.27, side], 0.05),
      box([0.11, 0.62, 0.42], [0.52, 0.02, side], 0.05),
      box([0.09, 0.17, 0.27], [0.5, 0.42, side], 0.04),
    )
    shop.add('steel', pipe([[0.78, -0.44, side], [0.78, -0.3, side]], 0.04))
  }
  shop.add('frame', box([0.16, 0.2, 0.72], [1.42, -0.42, 0], 0.03), box([0.1, 0.12, 0.2], [1.36, -0.24, 0], 0.02))
  shop.add('rubber', pipe([[1.3, -0.24, 0.24], [1.28, -0.1, 0.24]], 0.014), pipe([[1.3, -0.24, -0.24], [1.28, -0.1, -0.24]], 0.014))
  shop.add('frame', box([0.12, 0.09, 0.62], [1.12, 0.6, 0], 0.02))
  // Switch panels and grab handles along the cabin sides.
  for (const side of [1, -1]) {
    shop.add('frame', box([0.7, 0.26, 0.05], [0.9, 0.18, side * 0.69], 0.015))
    shop.add('steel', pipe([[0.75, 0.4, side * 0.62], [0.75, 0.44, side * 0.56], [1.1, 0.44, side * 0.56], [1.1, 0.4, side * 0.62]], 0.011, 0.03, 8))
  }
}

/** Streamlined fairing around the hatch: blunt in front, drawn out aft, rolled over at the top. */
function fairwater(): BufferGeometry {
  const rings = [
    { y: 0.7, half: 0.42, fore: 0.8, aft: 1.3 },
    { y: 0.86, half: 0.35, fore: 0.68, aft: 1.12 },
    { y: 1.12, half: 0.315, fore: 0.6, aft: 1.0 },
    { y: 1.3, half: 0.3, fore: 0.565, aft: 0.95 },
    { y: 1.375, half: 0.28, fore: 0.54, aft: 0.915 },
    { y: 1.41, half: 0.245, fore: 0.5, aft: 0.86 },
    { y: 1.42, half: 0.2, fore: 0.45, aft: 0.8 },
    { y: 1.422, half: 0.0005, fore: 0.001, aft: 0.001 },
  ]
  const geometry = skin((u, v, out) => {
    const at = Math.min(u, 0.9999) * (rings.length - 1)
    const i = Math.max(0, Math.floor(at))
    const t = at - i
    const read = (key: 'y' | 'half' | 'fore' | 'aft'): number => rings[i][key] + (rings[i + 1][key] - rings[i][key]) * t
    const c = Math.cos(v * Math.PI * 2)
    const s = Math.sin(v * Math.PI * 2)
    out.set(-0.35 + c * (c > 0 ? read('fore') : read('aft')), read('y'), s * read('half') * (c < 0 ? 1 - 0.42 * c * c : 1))
  }, 42, 64)
  // Turn the skin's own coordinates into those of the unrolled paint sheet.
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, 1 - uv.getY(i), (geometry.getAttribute('position').getY(i) - 0.69) / 0.74)
  return geometry
}

function buildSail(shop: Assembly): void {
  // Hatch with coaming, dogs and handwheel.
  shop.add('aluminium', aim(turned([[0, 0.31], [0.05, 0.31], [0.06, 0.3], [0.06, 0.27]], 40), [-0.25, 1.43, 0], UP))
  shop.add('white', aim(turned([[0.05, 0.285], [0.085, 0.285], [0.1, 0.27], [0.135, 0.16], [0.15, 0]], 40), [-0.25, 1.43, 0], UP))
  shop.add('steel', new TorusGeometry(0.1, 0.011, 8, 28).rotateX(Math.PI / 2).translate(-0.25, 1.65, 0))
  shop.add('steel', pipe([[-0.25, 1.56, 0], [-0.25, 1.65, 0]], 0.014), pipe([[-0.35, 1.65, 0], [-0.15, 1.65, 0]], 0.008), pipe([[-0.25, 1.65, -0.1], [-0.25, 1.65, 0.1]], 0.008))
  shop.add('aluminium', aim(boltCircle(10, 0.293, 0.062, 0.012), [-0.25, 1.43, 0], UP))
  shop.add('steel', box([0.09, 0.05, 0.13], [-0.57, 1.5, 0], 0.012))

  // Grab rails, antenna, strobe and acoustic transponder.
  for (const side of [0.36, -0.36]) {
    shop.add('steel', pipe([[0.1, 1.0, side], [0.1, 1.2, side * 1.06], [-0.95, 1.2, side * 1.0], [-1.0, 0.96, side * 0.9]], 0.014, 0.07, 8))
    shop.add('steel', pipe([[-0.4, 1.2, side * 1.03], [-0.4, 1.12, side * 0.9]], 0.012, 0.05, 8))
  }
  shop.add('rubber', pipe([[-0.86, 1.42, 0.12], [-0.86, 2.02, 0.12]], 0.009, 0.05, 6))
  shop.add('white', aim(turned([[0, 0.035], [0.1, 0.035], [0.13, 0.025], [0.14, 0]], 16), [-0.88, 1.42, -0.12], UP))
  shop.add('rubber', aim(turned([[0, 0.05], [0.18, 0.05], [0.19, 0.042], [0.22, 0.042], [0.25, 0.02], [0.255, 0]], 20), [-1.32, 0.86, 0], UP))
  // Lifting eyes on deck.
  for (const x of [-1.75, 0.55]) {
    shop.add('steel', new TorusGeometry(0.06, 0.018, 8, 24).translate(x, x < 0 ? 0.87 : 0.95, 0))
    shop.add('steel', box([0.16, 0.025, 0.1], [x, x < 0 ? 0.815 : 0.89, 0], 0.006))
  }
}

function buildTail(shop: Assembly): void {
  shop.add('accent', foil(0.72, 0.42, 0.72, 0.085, 0.22).translate(-3.05, 0.42, 0))
  shop.add('accent', foil(0.5, 0.36, 0.42, 0.07, 0.14).rotateX(Math.PI).translate(-3.05, 0.0, 0))
  for (const side of [1, -1]) {
    shop.add('white', foil(0.62, 0.4, 0.62, 0.075, 0.12).rotateX((side * Math.PI) / 2).translate(-3.05, 0.16, side * 0.2))
  }
  shop.add('frame', box([0.012, 0.6, 0.075], [-3.35, 0.78, 0], 0.003))
}

function buildSides(shop: Assembly): void {
  for (const side of [1, -1]) {
    const z = side * 1.02
    shop.add('tanks', hullForm(TANK, 56, 32).translate(0, -0.5, z))
    // Straps and vents.
    for (const x of [-1.35, -0.4, 0.5]) {
      shop.add('steel', hullForm([
        { at: x - 0.025, half: 0.268, up: 0.298, down: 0.278, square: 2.7 },
        { at: x + 0.025, half: 0.268, up: 0.298, down: 0.278, square: 2.7 },
      ], 1, 40).translate(0, -0.5, z))
      shop.add('frame', box([0.09, 0.09, 0.26], [x, -0.36, side * 0.84], 0.015))
    }
    shop.add('steel', aim(turned([[0, 0.05], [0.03, 0.05], [0.04, 0.03], [0.07, 0.03], [0.075, 0]], 18), [0.1, -0.215, z], UP))
    shop.add('steel', aim(turned([[0, 0.05], [0.03, 0.05], [0.04, 0.03], [0.07, 0.03], [0.075, 0]], 18), [-0.9, -0.215, z], UP))

    // Landing skid.
    const skid = side * 0.8
    shop.add('frame', pipe([[-1.95, -1.12, skid], [-1.75, -1.36, skid], [1.25, -1.36, skid], [1.62, -1.1, skid], [1.62, -0.78, skid]], 0.046, 0.2, 12))
    for (const x of [-1.45, -0.55, 0.35, 1.1]) {
      shop.add('frame', pipe([[x, -0.62, side * 0.95], [x, -1.36, skid]], 0.032))
    }
    shop.add('frame', pipe([[-1.45, -0.66, side * 0.95], [-0.55, -1.34, skid]], 0.02), pipe([[0.35, -1.34, skid], [1.1, -0.66, side * 0.95]], 0.02))
    shop.add('rubber', box([2.7, 0.03, 0.09], [-0.25, -1.415, skid], 0.01))

    // Battery pods.
    const pod = side * 0.34
    shop.add('aluminium', turned([
      [-1.3, 0], [-1.3, 0.12], [-1.28, 0.185], [-1.27, 0.2], [-1.23, 0.2], [-1.22, 0.18], [0.72, 0.18], [0.73, 0.2],
      [0.77, 0.2], [0.78, 0.185], [0.83, 0.12], [0.84, 0],
    ], 36).translate(0, -1.05, pod))
    shop.add('steel', boltCircle(14, 0.19, 0.775, 0.009).translate(0, -1.05, pod))
    shop.add('frame', box([0.06, 0.05, 0.46], [-0.8, -0.86, pod], 0.01), box([0.06, 0.05, 0.46], [0.35, -0.86, pod], 0.01))

    // Electronics housings on the frame, with wet connectors.
    shop.add('aluminium', turned([[-0.3, 0], [-0.3, 0.075], [-0.29, 0.085], [-0.25, 0.085], [-0.245, 0.07], [0.2, 0.07], [0.205, 0.085], [0.24, 0.085], [0.25, 0.075], [0.25, 0]], 24).translate(-1.1, -0.98, side * 0.72))
    shop.add('rubber', pipe([[-0.85, -0.98, side * 0.72], [-0.74, -0.98, side * 0.72]], 0.02))
    shop.add('zinc', box([0.24, 0.05, 0.06], [-0.1, -1.26, side * 0.76], 0.012), box([0.2, 0.05, 0.05], [-1.68, -0.98, side * 0.86], 0.012))

    // Cables and hydraulic hoses.
    shop.add('rubber',
      cable([[-0.74, -0.98, side * 0.72], [-0.5, -0.92, side * 0.7], [-0.1, -0.84, side * 0.78], [0.6, -0.82, side * 0.74], [1.05, -0.72, side * 0.82], [1.3, -0.56, side * 1.08]], 0.013),
      cable([[-1.6, 0.1, side * 0.82], [-2.0, 0.24, side * 0.86], [-2.3, 0.2, side * 0.92], [-2.5, 0.14, side * 0.98]], 0.014),
      cable([[0.9, 0.72, side * 0.52], [1.12, 0.92, side * 0.58], [1.28, 0.98, side * 0.61], [1.36, 0.94, side * 0.62]], 0.011),
    )
    shop.add('hose', cable([[-0.5, -0.8, side * 0.6], [0.2, -0.8, side * 0.66], [0.85, -0.86, side * 0.6], [1.15, -0.78, side * 0.55], [1.3, -0.72, side * 0.5]], 0.012))
  }
  // Cross members.
  for (const x of [-1.45, -0.55, 0.35, 1.1]) shop.add('frame', pipe([[x, -1.3, -0.8], [x, -1.3, 0.8]], 0.03))
  // Sample tray between the skids.
  shop.add('aluminium', box([0.72, 0.02, 1.0], [1.5, -1.12, 0], 0.005))
  shop.add('steel', pipe([[1.15, -1.0, -0.5], [1.86, -1.0, -0.5], [1.86, -1.0, 0.5], [1.15, -1.0, 0.5]], 0.014, 0.05, 8))
  for (const z of [-0.5, -0.25, 0, 0.25, 0.5]) shop.add('steel', pipe([[1.86, -1.0, z], [1.86, -1.12, z]], 0.009, 0.05, 6))
  shop.add('frame', pipe([[1.1, -1.3, 0.35], [1.45, -1.14, 0.35]], 0.025), pipe([[1.1, -1.3, -0.35], [1.45, -1.14, -0.35]], 0.025))
}

/** The two big ones push the boat ahead. */
function buildAftThrusters(shop: Assembly): void {
  for (const { at, axis, radius } of THRUSTERS.slice(0, 2)) addThruster(shop, radius, at, axis, false)
  for (const side of [1, -1]) {
    shop.add('white', foil(0.42, 0.34, 0.42, 0.075, 0).rotateX((side * Math.PI) / 2).translate(-2.58, 0.12, side * 0.36))
  }
}

/** The small pair amidships takes the boat up and down. Larger ones from the Workshop take its place. */
function buildSideThrusters(shop: Assembly): void {
  for (const { at, axis, radius } of THRUSTERS.slice(2)) {
    const side = Math.sign(at[2])
    addThruster(shop, radius, at, axis, true)
    shop.add('white', foil(0.44, 0.36, 0.2, 0.09, 0).rotateX((side * Math.PI) / 2).translate(at[0], at[1] + 0.02, side * 0.74))
    shop.add('aluminium', box([0.4, 0.17, 0.05], [at[0], at[1] + 0.02, side * 0.865], 0.03))
    shop.add('rubber', cable([[-0.6, 0.18, side * 0.88], [-0.7, 0.14, side * 0.95], [-0.84, 0.12, side * 1.08], [-0.95, 0.14, side * 1.16]], 0.013))
  }
}

function buildLampBodies(shop: Assembly): void {
  // Tube arch that carries the upper lamps.
  shop.add('frame', pipe([
    [1.2, 0.1, 1.0], [1.36, 0.5, 1.0], [1.4, 0.86, 0.72], [1.42, 1.06, 0.34], [1.42, 1.06, -0.34], [1.4, 0.86, -0.72], [1.36, 0.5, -1.0], [1.2, 0.1, -1.0],
  ], 0.026, 0.22, 10))
  for (const side of [1, -1]) {
    shop.add('frame', pipe([[1.2, 0.1, side * 1.0], [0.9, -0.1, side * 0.9]], 0.026))
    shop.add('frame', pipe([[1.05, 0.8, side * 0.34], [1.41, 1.05, side * 0.34]], 0.018))
    shop.add('frame', pipe([[1.05, -0.45, side * 1.05], [1.36, -0.5, side * 1.1]], 0.024))
  }
  // Navigation camera and obstacle sonar in the middle of the arch.
  shop.add('aluminium', aim(turned([[-0.12, 0], [-0.12, 0.04], [-0.11, 0.05], [0.07, 0.05], [0.08, 0.056], [0.1, 0.056], [0.1, 0.042]], 24), [1.47, 1.13, 0.09], [1, -0.2, 0]))
  shop.add('rubber', aim(turned([[0.085, 0.044], [0.094, 0.025], [0.096, 0]], 20), [1.47, 1.13, 0.09], [1, -0.2, 0]))
  shop.add('frame', box([0.12, 0.09, 0.13], [1.46, 1.125, -0.1], 0.02), box([0.05, 0.05, 0.3], [1.42, 1.075, 0], 0.01))
  for (const lamp of LAMPS) {
    const { at, size } = lamp
    addLampBody(shop, lamp)
    shop.add('frame', box([0.05, 0.03, 0.2375 * size], [at[0] - 0.05, at[1] - 0.114 * size, at[2]], 0.006))
  }
}

function buildManipulator(shop: Assembly): void {
  const shoulder: Point = [1.18, -0.78, 0.55]
  const elbow: Point = [1.86, -0.62, 0.78]
  const wrist: Point = [2.28, -0.96, 0.6]
  const joint = (at: Point, radius: number): void => {
    shop.add('steel', aim(turned([[-radius * 1.1, 0], [-radius * 1.1, radius * 0.9], [-radius, radius], [radius, radius], [radius * 1.1, radius * 0.9], [radius * 1.1, 0]], 22), at, [0, 0.15, 1]))
  }
  shop.add('frame', box([0.22, 0.2, 0.22], [1.08, -0.8, 0.55], 0.025))
  joint(shoulder, 0.072)
  joint(elbow, 0.06)
  joint(wrist, 0.045)
  shop.add('aluminium', pipe([shoulder, elbow], 0.042), pipe([elbow, wrist], 0.034))
  // Hydraulic rams: dark cylinder, polished rod.
  shop.add('frame', pipe([[1.2, -0.7, 0.55], [1.52, -0.6, 0.66]], 0.028))
  shop.add('steel', pipe([[1.52, -0.6, 0.66], [1.8, -0.53, 0.76]], 0.012))
  shop.add('frame', pipe([[1.9, -0.56, 0.76], [2.08, -0.7, 0.68]], 0.022))
  shop.add('steel', pipe([[2.08, -0.7, 0.68], [2.24, -0.86, 0.61]], 0.01))
  shop.add('hose', cable([[1.18, -0.68, 0.62], [1.45, -0.44, 0.76], [1.8, -0.42, 0.84], [2.05, -0.64, 0.78], [2.24, -0.86, 0.66]], 0.009))
  shop.add('rubber', cable([[1.18, -0.7, 0.64], [1.5, -0.5, 0.8], [1.86, -0.48, 0.87], [2.1, -0.7, 0.8], [2.26, -0.9, 0.67]], 0.008))
  // Gripper.
  shop.add('frame', pipe([wrist, [2.38, -1.02, 0.56]], 0.036))
  shop.add('steel', pipe([[2.36, -0.99, 0.58], [2.47, -0.98, 0.58], [2.56, -1.06, 0.54]], 0.014, 0.05, 8))
  shop.add('steel', pipe([[2.36, -1.05, 0.55], [2.42, -1.14, 0.53], [2.54, -1.12, 0.52]], 0.014, 0.05, 8))

  // Camera on a pan and tilt head to port, and a scanning sonar.
  shop.add('frame', box([0.14, 0.05, 0.14], [1.3, -0.76, -0.55], 0.012), box([0.05, 0.16, 0.05], [1.32, -0.68, -0.55], 0.01))
  shop.add('aluminium', aim(turned([[-0.13, 0], [-0.13, 0.05], [-0.12, 0.06], [0.1, 0.06], [0.12, 0.066], [0.14, 0.066], [0.14, 0.05]], 26), [1.4, -0.58, -0.55], [1, -0.12, 0.08]))
  shop.add('rubber', aim(turned([[0.12, 0.052], [0.128, 0.03], [0.13, 0]], 22), [1.4, -0.58, -0.55], [1, -0.12, 0.08]))
  shop.add('rubber', aim(turned([[0, 0.045], [0.12, 0.045], [0.13, 0.038], [0.19, 0.038], [0.2, 0]], 20), [0.86, 0.86, 0], UP))
}

/** A small warm light under the cabin roof, felt only by what is inside the pressure hull. */
const CABIN_GLSL = /* glsl */ `
  vec3 fromDome = vLocal - vec3(1.34, 0.0, 0.0);
  if (dot(vLocal.yz, vLocal.yz) < 0.611 && vLocal.x > 0.09 && (vLocal.x < 1.34 || dot(fromDome, fromDome) < 0.62)) {
    vec3 toLight = vec3(1.0, 0.62, 0.0) - vLocal;
    float away = dot(toLight, toLight);
    indoors = uCabin * (0.12 + max(dot(normalize(vLocalNormal), toLight * inversesqrt(away)), 0.0) / (0.3 + away));
  }
`

/**
 * Acrylic dome full of air. Seen from the water, light reaches the cabin only
 * within about 49 degrees of straight on; outside that the inner surface is a
 * mirror. That silvery rim is what makes real domes look the way they do.
 */
const DOME_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormalWorld;
uniform vec3 uKeyDirection;
uniform vec3 uKeyColour;
uniform vec3 uBeamGlow;
uniform vec3 uBeamCentre;
${WATER_GLSL}
void main() {
  vec3 line = vWorld - cameraPosition;
  float dist = length(line);
  vec3 view = line / dist;
  vec3 n = normalize(vNormalWorld);
  float facing = clamp(-dot(view, n), 0.0, 1.0);
  float sine = sqrt(1.0 - facing * facing);
  float mirror = smoothstep(0.735, 0.80, sine);
  float glancing = 0.035 + 0.30 * smoothstep(0.45, 0.76, sine) * (1.0 - mirror);
  vec3 bounce = reflect(view, n);
  vec3 seen = waterRadiance(bounce) * 1.15;
  vec3 toBeam = normalize(uBeamCentre - vWorld);
  seen += uBeamGlow * 0.05 * pow(max(dot(bounce, toBeam), 0.0), 3.0);
  float spark = pow(max(dot(bounce, uKeyDirection), 0.0), 1400.0) * 5.0 + pow(max(dot(bounce, uKeyDirection), 0.0), 60.0) * 0.10;
  float cover = mix(glancing, 0.93, mirror);
  // The acrylic itself is thick and faintly green.
  vec3 tint = vec3(0.010, 0.022, 0.018) * uAmbient;
  vec3 colour = seen * cover + tint + uKeyColour * spark;
  vec3 kept = exp(-uExtinction * dist);
  colour = colour * kept + waterRadiance(view) * (1.0 - kept) * cover;
  gl_FragColor = vec4(colour, cover);
}
`

const SCREEN_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
uniform float uScreen;
${WATER_GLSL}
void main() {
  vec2 cell = vUv * vec2(3.0, 1.0);
  float panel = floor(cell.x);
  vec2 p = fract(cell);
  float frame = step(0.05, p.x) * step(p.x, 0.95) * step(0.08, p.y) * step(p.y, 0.92);
  float rows = step(0.45, fract(p.y * 7.0)) * step(p.x, 0.25 + 0.6 * fract(sin(floor(p.y * 7.0) * 12.9 + panel * 78.2) * 43758.5));
  float sweep = smoothstep(0.02, 0.0, abs(length(p - 0.5) - 0.32)) + smoothstep(0.015, 0.0, abs(length(p - 0.5) - 0.18));
  float ink = panel == 1.0 ? sweep : rows * 0.8;
  vec3 colour = (vec3(0.05, 0.10, 0.12) + ink * vec3(0.55, 0.85, 0.80)) * frame * uScreen;
  vec3 line = vWorld - cameraPosition;
  float dist = length(line);
  gl_FragColor = vec4(throughWater(colour, line / dist, dist), 1.0);
}
`

/** What the reader has made of the boat. */
export interface Look {
  /** Everything from the Workshop that is on it. */
  parts: readonly PartId[]
  /** What it is called, or null for its call sign. */
  name: string | null
}

export interface Submarine {
  group: Group
  /** Light in the water. The first four belong to the boat; the first two of those also light up surfaces. */
  beams: readonly Beam[]
  /** The wide lights to both sides and astern. */
  floods: readonly Beam[]
  textures(): readonly Texture[]
  setLamps(colour: Color): void
  /** The lamps that light up the boat itself. */
  setHullLight(colour: Color): void
  setKeyLight(direction: Vector3, colour: Color): void
  turnPropellers(main: number, vertical: number): void
  /**
   * Gives the boat this look. New parts are built first, and shown to `prepare`,
   * so everything appears in one go. Parts that were built once are kept.
   */
  wear(look: Look, prepare: (part: Object3D) => Promise<unknown>, breathe: Breathe): Promise<void>
  /** Moves the parts that move. */
  update(moment: Moment): void
  dispose(): void
}

/** A paint job is needed again only when one of these changes. */
function coatOf({ parts, name }: Look): string {
  return JSON.stringify([parts.includes('yellow-paint'), parts.includes('bow-stripes'), name])
}

export async function createSubmarine(water: WaterUniforms, breathe: Breathe): Promise<Submarine> {
  const group = new Group()
  const shop = new Assembly()
  for (const build of [buildBow, buildSail, buildTail, buildSides, buildAftThrusters, buildLampBodies, buildHullLights, buildManipulator]) {
    build(shop)
    await breathe()
  }

  const parts = shop.weld()
  await breathe()
  const hull = hullForm(HULL, 110, 88)
  await breathe()
  const hullCount = hull.getAttribute('position').count
  hull.setAttribute('surf', new BufferAttribute(new Float32Array(hullCount * 2).fill(1), 2))
  const sail = fairwater()
  sail.setAttribute('surf', new BufferAttribute(new Float32Array(sail.getAttribute('position').count * 2).fill(1), 2))
  const sideShop = new Assembly()
  buildSideThrusters(sideShop)
  const sideThrusters = sideShop.weld()
  const surroundings = createSurroundings()
  await surroundings.bake([hull, sail, parts, sideThrusters], breathe, true)

  // The colours follow from the look, so `wear` puts them on.
  const hullLight = createHullLightUniforms()
  const lit = { uniforms: hullLight, declarations: HULL_LIGHT_DECLARATIONS, light: HULL_LIGHT_GLSL }
  const hullMaterial = new MeshStandardMaterial({ normalMap: await hullRelief(breathe), roughness: 0.4, metalness: 0 })
  submerge(hullMaterial, water, { ...lit, key: 'hull', baked: true, colour: GRIME_GLSL })
  const sailMaterial = new MeshStandardMaterial({ normalMap: await sailRelief(breathe), roughness: 0.42, metalness: 0 })
  submerge(sailMaterial, water, { ...lit, key: 'hull', baked: true, colour: GRIME_GLSL })

  const cabin = { value: new Color(1, 0.8, 0.56).multiplyScalar(1.5) }
  const partsMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
  submerge(partsMaterial, water, {
    ...lit,
    key: 'parts',
    baked: true,
    uniforms: { ...hullLight, uCabin: cabin },
    declarations: `${HULL_LIGHT_DECLARATIONS}uniform vec3 uCabin;`,
    colour: GRIME_GLSL + CABIN_GLSL,
  })
  const bladeMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
  submerge(bladeMaterial, water, { ...lit, key: 'blades', baked: true, colour: GRIME_GLSL })

  const hullMesh = new Mesh(hull, hullMaterial)
  const partsMesh = new Mesh(parts, partsMaterial)
  const sailMesh = new Mesh(sail, sailMaterial)
  const sideMesh = new Mesh(sideThrusters, bladeMaterial)
  for (const mesh of [hullMesh, sailMesh, partsMesh, sideMesh]) {
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }

  const bronze = new Assembly()
  bronze.add('bronze', propeller(5, 1, 0.24, 1.9))
  const blades = bronze.weld()
  shadeEvenly(blades, 0.62)
  const propellers = THRUSTERS.map(({ at, axis, radius, spin }) => {
    const holder = new Group()
    holder.position.set(...at)
    holder.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), new Vector3(...axis).normalize())
    const mesh = new Mesh(blades, bladeMaterial)
    mesh.scale.set(radius * spin, radius, radius).multiplyScalar(0.955)
    mesh.castShadow = true
    mesh.receiveShadow = true
    holder.add(mesh)
    group.add(holder)
    return { mesh, spin }
  })

  const lampLight = { value: new Color(0, 0, 0) }
  const glassMaterial = lampMaterial(water, lampLight)
  group.add(new Mesh(mergeGeometries([...LAMPS.map(lampGlass), hullLightGlass()]), glassMaterial))

  const domeUniforms: Record<string, IUniform> = {
    ...water,
    uKeyDirection: { value: new Vector3(0, 1, 0) },
    uKeyColour: { value: new Color(1, 1, 1) },
  }
  const domeMaterial = new ShaderMaterial({
    uniforms: domeUniforms,
    vertexShader: PASS_VERTEX,
    fragmentShader: DOME_FRAGMENT,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  })
  const dome = new Mesh(
    skin((u, v, out) => {
      const polar = (1 - u) * Math.PI * 0.5
      const angle = v * Math.PI * 2
      out.set(
        DOME_X + Math.cos(polar) * DOME_RADIUS,
        -Math.cos(angle) * Math.sin(polar) * DOME_RADIUS,
        Math.sin(angle) * Math.sin(polar) * DOME_RADIUS,
      )
    }, 32, 64),
    domeMaterial,
  )
  dome.renderOrder = 5
  group.add(dome)

  const screenMaterial = new ShaderMaterial({
    uniforms: { ...water, uScreen: { value: 0.5 } },
    vertexShader: PASS_VERTEX,
    fragmentShader: SCREEN_FRAGMENT,
  })
  const screens = new Mesh(new BoxGeometry(0.005, 0.2, 0.66).rotateZ(0.5), screenMaterial)
  screens.position.set(1.36, -0.3, 0)
  group.add(screens)

  const ownBeams = LAMPS.map((lamp, i) => beamOf(lamp, group, i < 2 ? 1 : 0.54, i < 2 ? 0.6 : 0.5))
  let beams: readonly Beam[] = ownBeams
  const floods = floodBeams(group)
  const built = new Map<PartId, MountedPart>()
  const kit = { water, solid: bladeMaterial, glass: glassMaterial, surroundings }
  let worn: readonly PartId[] = []
  let coat = ''

  const textures = () =>
    [hullMaterial.map, hullMaterial.normalMap, sailMaterial.map, sailMaterial.normalMap].filter((texture) => texture !== null)

  return {
    group,
    get beams() {
      return beams
    },
    floods,
    textures,
    setHullLight(colour) {
      hullLight.uHullLight.value.copy(colour)
      hullLight.uToBoat.value.copy(group.matrixWorld).invert()
    },
    setLamps(colour) {
      lampLight.value.copy(colour)
    },
    setKeyLight(direction, colour) {
      ;(domeUniforms.uKeyDirection.value as Vector3).copy(direction)
      ;(domeUniforms.uKeyColour.value as Color).copy(colour)
    },
    turnPropellers(main, vertical) {
      propellers.forEach(({ mesh, spin }, index) => {
        mesh.rotation.x += (index < 2 ? main : vertical) * spin
      })
    },
    async wear(look, prepare, breathe) {
      for (const part of look.parts) {
        if (built.has(part)) continue
        const fitted = await mountPart(FITTINGS[part], kit, breathe)
        built.set(part, fitted)
        await prepare(fitted.group)
      }
      const livery = liveryOf({ yellow: look.parts.includes('yellow-paint'), striped: look.parts.includes('bow-stripes') })
      if (coatOf(look) !== coat) {
        const [onHull, onSail] = [await hullPaint(breathe, livery, look.name), sailPaint(livery)]
        for (const [material, map] of [[hullMaterial, onHull], [sailMaterial, onSail]] as const) {
          material.map?.dispose()
          // Without a map there would be another shader to compile, but then there was no canvas to paint on either.
          material.map = map
        }
        coat = coatOf(look)
      }
      // Nothing waits from here on, so no picture shows a boat that is half changed.
      ;[parts, sideThrusters, ...[...built.values()].flatMap((part) => part.solids)].forEach((solid) => repaint(solid, livery))
      worn.forEach((part) => built.get(part)?.group.removeFromParent())
      worn = look.parts
      const on = worn.flatMap((part) => built.get(part) ?? [])
      on.forEach((part) => group.add(part.group))
      beams = [...ownBeams, ...on.flatMap((part) => part.beams)]
      const larger = worn.includes('tilt-thrusters')
      sideMesh.visible = !larger
      propellers.slice(2).forEach(({ mesh }) => (mesh.visible = !larger))
    },
    update(moment) {
      worn.forEach((part) => built.get(part)?.update(moment))
    },
    dispose() {
      built.forEach((part) => part.dispose())
      group.traverse((object) => {
        if (object instanceof Mesh) (object.geometry as BufferGeometry).dispose()
      })
      textures().forEach((texture) => texture.dispose())
      ;[hullMaterial, sailMaterial, partsMaterial, bladeMaterial, glassMaterial, domeMaterial, screenMaterial].forEach((material) => material.dispose())
    },
  }
}
