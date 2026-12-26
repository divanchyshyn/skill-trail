import { BufferAttribute, CatmullRomCurve3, Color, DataTexture, LinearFilter, SRGBColorSpace, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { hullForm, skin, vec } from '../geometry'
import type { Point, Section } from '../geometry'

/**
 * Animals built from cross-sections, fins and arms. Everything is measured in
 * lengths of the animal: the nose is at x = 0.5, the end of the tail at -0.5,
 * y points up and z to its right.
 */
export interface Creature {
  body: readonly Section[]
  /** Colour of the skin. `high` runs from -1 under the belly to 1 along the back. */
  paint: (x: number, high: number) => string | Color
  /** How much it shines, 0 to 1. */
  shine: number
  /** How blotchy the skin is, 0 to 1. */
  rough: number
  fins: readonly Fin[]
  /** Arms, feelers and lower jaws: round, and thinner towards the end. */
  arms?: readonly Arm[]
  /** With a coloured ring around the pupil, or all black. */
  eye: { at: Point; radius: number; ring?: string }
  /** Knobs on the skin, in its own colour. */
  knobs?: readonly { at: Point; radius: number }[]
  swims: {
    way: 'up-down' | 'sideways'
    /** How far the end of the tail swings to each side. */
    reach: number
    /** How much of the body stays still: 1 bends all of it, 3 only the tail. */
    stiff: number
    /** Waves along the body at one time. */
    waves: number
  }
}

export interface Fin {
  /** The front and the back edge, from the root to the tip. */
  lead: readonly Point[]
  trail: readonly Point[]
  /** At the root. */
  thick?: number
  /** There is one on each side. */
  pair?: boolean
  colour: string
  /** Colour of the underside, when it is another. */
  under?: string
  /** How far the tip moves in a stroke. */
  stroke?: Point
}

export interface Arm {
  path: readonly Point[]
  /** At the root, in the middle and at the end. */
  radius: readonly [number, number, number]
  pair?: boolean
  colour: string
}

export const section = (at: number, centre: number, half: number, up: number, down = up, square = 2): Section => ({ at, centre, half, up, down, square })

const known = new Map<string, Color>()
const colourOf = (colour: string | Color): Color => {
  if (typeof colour !== 'string') return colour
  const found = known.get(colour) ?? new Color(colour)
  known.set(colour, found)
  return found
}
export const mix = (a: string | Color, b: string | Color, share: number): Color =>
  colourOf(a).clone().lerp(colourOf(b), Math.min(1, Math.max(0, share)))
export const step = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

const chance = (x: number, y: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
/** Soft blotches, 0 to 1, about one for every unit. */
export function blotches(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)]
  const [s, t] = [step(0, 1, x - i), step(0, 1, y - j)]
  const row = (k: number): number => chance(i, k) * (1 - s) + chance(i + 1, k) * s
  return row(j) * (1 - t) + row(j + 1) * t
}

/** Round dots, 0 to 1: one in every unit square of the skin that has one. */
export function dots(x: number, y: number, share: number, size = 0.3): number {
  const [i, j] = [Math.floor(x), Math.floor(y)]
  if (chance(i, j) > share) return 0
  const r = size * (0.6 + 0.4 * chance(j, i + 9))
  const away = Math.hypot(x - i - 0.35 - 0.3 * chance(i + 5, j), y - j - 0.35 - 0.3 * chance(i, j + 5))
  return 1 - step(r * 0.7, r * 1.15, away)
}

/** A thin line on the skin, 0 to 1: at this height, and between these two places along the body. */
export const line = (high: number, at: number, wide: number, x = 0, from = -1, to = 1): number =>
  (1 - step(wide * 0.4, wide, Math.abs(high - at))) * step(from - 0.004, from + 0.004, x) * (1 - step(to - 0.004, to + 0.004, x))
/** The edge of a gill cover, bent backwards in the middle. */
export const gill = (x: number, high: number, at: number, tall = 0.62): number =>
  (1 - step(0.003, 0.009, Math.abs(x - at - 0.05 * (high + 0.1) * (high + 0.1)))) * (1 - step(tall - 0.15, tall, Math.abs(high + 0.1)))

/** An upright fin in the middle. `at` is where it starts and ends, `root` how high the back is there. */
export function sail(at: readonly [number, number], root: readonly [number, number], tip: readonly [x: number, y: number], colour: string, more: Partial<Fin> = {}): Fin {
  const between = (a: number, b: number, t: number): number => a + (b - a) * t
  return {
    lead: [[at[0], root[0], 0], [between(at[0], tip[0], 0.42), between(root[0], tip[1], 0.62), 0], [tip[0], tip[1], 0]],
    trail: [[at[1], root[1], 0], [between(at[1], tip[0], 0.55), between(root[1], tip[1], 0.42), 0], [tip[0], tip[1], 0]],
    thick: 0.008,
    colour,
    ...more,
  }
}

/** One half of an upright tail fin: up or, with a negative height, down. */
export const tailHalf = (root: number, notch: number, tip: readonly [x: number, y: number], colour: string, stock = 0.018): Fin => ({
  lead: [[root, Math.sign(tip[1]) * stock, 0], [root + (tip[0] - root) * 0.5, tip[1] * 0.6, 0], [tip[0], tip[1], 0]],
  trail: [[notch, 0, 0], [notch + (tip[0] - notch) * 0.35, tip[1] * 0.5, 0], [tip[0], tip[1], 0]],
  thick: 0.01,
  colour,
})

/** The level tail of a whale: where it starts, how far it reaches to each side. */
export const flukes = (root: number, wide: number, colour: string, under = colour): Fin => ({
  lead: [[root + 0.02, 0, 0.002], [root - 0.02, 0, wide * 0.5], [root - 0.07, 0, wide]],
  trail: [[root - 0.055, 0, 0], [root - 0.07, 0, wide * 0.42], [root - 0.07, 0, wide]],
  thick: 0.012,
  pair: true,
  colour,
  under,
})

const [WIDE, HIGH, PLAIN] = [256, 72, 4]
/** Light to what a picture stores, worked out beforehand: every skin asks for it 50,000 times. */
const STORED = Uint8Array.from({ length: 4096 }, (_, i) => {
  const light = i / 4095
  return 255 * (light < 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055) + 0.5
})
const stored = (light: number): number => STORED[Math.round(Math.min(1, Math.max(0, light)) * 4095)] ?? 0

/** The colours of one animal as a picture: the plain ones of fins and eyes in the first rows, the skin of the body above them. */
function createSkin({ paint, shine }: Creature): { texture: DataTexture; plain: (colour: string, shine: number) => Place; body: (x: number, high: number) => Place } {
  const data = new Uint8Array(WIDE * HIGH * 4)
  const put = (column: number, row: number, colour: Color, gloss: number): void => {
    const at = (row * WIDE + column) * 4
    data[at] = stored(colour.r)
    data[at + 1] = stored(colour.g)
    data[at + 2] = stored(colour.b)
    data[at + 3] = gloss * 255
  }
  const plains = new Map<string, number>()
  const rows = HIGH - PLAIN
  for (let j = 0; j < rows; j += 1) {
    const high = -Math.cos((j / (rows - 1)) * Math.PI)
    for (let i = 0; i < WIDE; i += 1) put(i, PLAIN + j, colourOf(paint(i / (WIDE - 1) - 0.5, high)), shine)
  }
  const texture = new DataTexture(data, WIDE, HIGH)
  texture.colorSpace = SRGBColorSpace
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return {
    texture,
    plain(colour, gloss) {
      const key = `${colour} ${gloss}`
      const at = plains.get(key) ?? plains.size
      if (!plains.has(key)) {
        plains.set(key, at)
        for (let k = 0; k < 12; k += 1) put(at * 4 + (k % 4), Math.floor(k / 4), colourOf(colour), gloss)
      }
      return [(at * 4 + 2) / WIDE, 1.5 / HIGH]
    },
    body: (x, high) => [((x + 0.5) * (WIDE - 1) + 0.5) / WIDE, (PLAIN + 0.5 + (Math.acos(-high) / Math.PI) * (rows - 1)) / HIGH],
  }
}

/** Where on that picture. */
type Place = readonly [number, number]
type Skin = ReturnType<typeof createSkin>

const STILL: Point = [0, 0, 0]
const SIDES = [1, -1] as const

const finish = (geometry: BufferGeometry, read: (index: number) => { at: Place; stroke?: Point; late?: number }): BufferGeometry => {
  const { count } = geometry.getAttribute('position')
  const places = new Float32Array(count * 2)
  const strokes = new Float32Array(count * 4)
  for (let i = 0; i < count; i += 1) {
    const { at, stroke = STILL, late = 0 } = read(i)
    places.set(at, i * 2)
    strokes.set([...stroke, late], i * 4)
  }
  geometry.setAttribute('uv', new BufferAttribute(places, 2))
  geometry.setAttribute('stroke', new BufferAttribute(strokes, 4))
  return geometry
}

/** Every point around a ring asks for the same ring. */
function once<Ring>(work: (u: number) => Ring): (u: number) => Ring {
  const known = new Map<number, Ring>()
  return (u) => {
    const ring = known.get(u) ?? work(u)
    known.set(u, ring)
    return ring
  }
}

function buildFin({ lead, trail, thick = 0.012, colour, under = colour, stroke = STILL }: Fin, side: 1 | -1, shine: number, skinOf: Skin): BufferGeometry {
  const front = new CatmullRomCurve3(lead.map(vec))
  const back = new CatmullRomCurve3(trail.map(vec))
  const ringAt = once((u) => {
    // The very tip has no width, and so no direction.
    const at = Math.min(u, 0.985)
    const [a, b] = [front.getPoint(at), back.getPoint(at)]
    const inner = Math.max(0, at - 0.02)
    const span = a.clone().add(b).sub(front.getPoint(inner)).sub(back.getPoint(inner))
    const chord = a.sub(b)
    return { b, chord, flat: span.cross(chord).normalize() }
  })
  const shape = skin((u, v, out) => {
    const { b, chord, flat } = ringAt(u)
    const angle = -v * Math.PI * 2 * side
    const along = (1 + Math.cos(angle)) / 2
    const half = thick * 0.5 * (1 - 0.8 * u) * 1.9 * Math.sqrt(Math.max(0, 1 - along)) * Math.pow(along, 0.6)
    out.copy(b).addScaledVector(chord, along).addScaledVector(flat, Math.sign(Math.sin(angle)) * half)
    out.z *= side
  }, 10, 12)
  const uv = shape.getAttribute('uv')
  const normal = shape.getAttribute('normal')
  const reached = Array.from({ length: uv.count }, (_, i) => uv.getX(i))
  const [above, below] = [skinOf.plain(colour, shine * 0.6), skinOf.plain(under, shine * 0.6)]
  return finish(shape, (i) => {
    const out = reached[i] ?? 0
    return { at: normal.getY(i) < -0.3 ? below : above, stroke: [stroke[0] * out, stroke[1] * out, stroke[2] * out * side], late: out * 1.1 }
  })
}

function buildArm({ path, radius: [root, middle, end], colour }: Arm, side: 1 | -1, shine: number, skinOf: Skin): BufferGeometry {
  const curve = new CatmullRomCurve3(path.map(vec))
  const ringAt = once((u) => {
    const ahead = curve.getTangent(Math.min(1, u))
    const across = new Vector3(0.01, 1, 0.02).cross(ahead).negate().normalize()
    const r = u >= 1 ? 0.0002 : u < 0.5 ? root + (middle - root) * u * 2 : middle + (end - middle) * (u * 2 - 1)
    return { here: curve.getPoint(Math.min(1, u)), across, up: across.clone().cross(ahead), r }
  })
  const shape = skin((u, v, out) => {
    const { here, across, up, r } = ringAt(u)
    const angle = -v * Math.PI * 2 * side
    out.copy(here).addScaledVector(up, Math.cos(angle) * r).addScaledVector(across, Math.sin(angle) * r)
    out.z *= side
  }, Math.max(8, path.length * 6), 8)
  const at = skinOf.plain(colour, shine)
  return finish(shape, () => ({ at }))
}

const ball = ([x, y, z]: Point, radius: number, at: Place): BufferGeometry =>
  finish(skin((u, v, out) => {
    const [polar, angle] = [u * Math.PI, v * Math.PI * 2]
    out.set(x - Math.cos(polar) * radius, y - Math.cos(angle) * Math.sin(polar) * radius, z + Math.sin(angle) * Math.sin(polar) * radius)
  }, 8, 10), () => ({ at }))

/** `fine` is how many rings the body has; the ones in a school can do with fewer. */
export function buildCreature(creature: Creature, fine = 80): { geometry: BufferGeometry; skin: DataTexture } {
  const { body, shine, fins, arms = [], eye, knobs = [] } = creature
  const skinOf = createSkin(creature)
  const trunk = hullForm(body, fine, Math.round(fine / 2))
  const position = trunk.getAttribute('position')
  const uv = trunk.getAttribute('uv')
  const heights = Array.from({ length: uv.count }, (_, i) => -Math.cos(uv.getY(i) * Math.PI * 2))
  const sides = (pair: boolean | undefined): readonly (1 | -1)[] => (pair ? SIDES : [1])
  const geometry = mergeGeometries([
    finish(trunk, (i) => ({ at: skinOf.body(position.getX(i), heights[i] ?? 0) })),
    ...fins.flatMap((fin) => sides(fin.pair).map((side) => buildFin(fin, side, shine, skinOf))),
    ...arms.flatMap((arm) => sides(arm.pair).map((side) => buildArm(arm, side, shine, skinOf))),
    ...knobs.flatMap(({ at: [x, y, z], radius }) => sides(z !== 0).map((side) => ball([x, y, z * side], radius, skinOf.body(x, 0.8)))),
    ...SIDES.flatMap((side) => {
      const { at: [x, y, z], radius, ring } = eye
      const black = skinOf.plain('#050506', 1)
      if (!ring) return [ball([x, y, z * side], radius, black)]
      return [ball([x, y, z * side], radius, skinOf.plain(ring, 0.8)), ball([x + radius * 0.06, y, (z + radius * 0.32) * side], radius * 0.78, black)]
    }),
  ])
  return { geometry, skin: skinOf.texture }
}
