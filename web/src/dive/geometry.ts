import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CurvePath,
  CylinderGeometry,
  LatheGeometry,
  LineCurve3,
  Matrix4,
  QuadraticBezierCurve3,
  Quaternion,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Small modelling toolbox: the shapes a workshop would turn, bend, roll or mould. */

export type Point = readonly [x: number, y: number, z: number]

export const UP: Point = [0, 1, 0]

const FORWARD = new Vector3(1, 0, 0)

export const vec = (p: Point): Vector3 => new Vector3(p[0], p[1], p[2])

/** A closed or open skin from a formula. u runs 0..1 lengthwise, v runs 0..1 around. */
export function skin(
  shape: (u: number, v: number, out: Vector3) => void,
  lengthwise: number,
  around: number,
): BufferGeometry {
  const positions = new Float32Array((lengthwise + 1) * (around + 1) * 3)
  const normals = new Float32Array(positions.length)
  const uvs = new Float32Array((lengthwise + 1) * (around + 1) * 2)
  const here = new Vector3()
  const a = new Vector3()
  const b = new Vector3()
  const alongU = new Vector3()
  const alongV = new Vector3()
  const step = 1e-3
  let at = 0
  for (let i = 0; i <= lengthwise; i += 1) {
    for (let j = 0; j <= around; j += 1) {
      const u = i / lengthwise
      const v = j / around
      shape(u, v, here)
      // At a point or an edge the skin has no direction of its own; look a little to the side.
      for (const inset of [step, 0.012, 0.04, 0.1]) {
        const u0 = Math.max(inset, Math.min(1 - inset, u))
        const v0 = v + inset - step
        shape(u0 + step, v0, a)
        shape(u0 - step, v0, b)
        alongU.subVectors(a, b)
        shape(u0, v0 + step, a)
        shape(u0, v0 - step, b)
        alongV.subVectors(a, b)
        alongU.cross(alongV)
        if (alongU.lengthSq() > 1e-16) break
      }
      alongU.normalize()
      here.toArray(positions, at * 3)
      alongU.toArray(normals, at * 3)
      uvs[at * 2] = u
      uvs[at * 2 + 1] = v
      at += 1
    }
  }
  const indices: number[] = []
  const row = around + 1
  for (let i = 0; i < lengthwise; i += 1) {
    for (let j = 0; j < around; j += 1) {
      const p = i * row + j
      indices.push(p, p + row, p + 1, p + 1, p + row, p + row + 1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

/** One cross-section of a moulded body. Heights are measured from `centre`. */
export interface Section {
  at: number
  centre?: number
  half: number
  up: number
  down: number
  /** 2 is an ellipse, higher is squarer. */
  square?: number
}

function interpolate(sections: readonly Section[], at: number, read: (section: Section) => number): number {
  let i = 0
  while (i < sections.length - 2 && at > sections[i + 1].at) i += 1
  const p1 = sections[i]
  const p2 = sections[i + 1]
  const p0 = sections[Math.max(0, i - 1)]
  const p3 = sections[Math.min(sections.length - 1, i + 2)]
  const span = p2.at - p1.at
  const t = Math.min(1, Math.max(0, (at - p1.at) / span))
  const y1 = read(p1)
  const y2 = read(p2)
  const slope = (y2 - y1) / span
  // Monotone cubic: smooth like a batten, but it never bulges past the sections given.
  const tangent = (before: Section, middle: Section, after: Section): number => {
    if (before === middle || middle === after) return slope
    const left = (read(middle) - read(before)) / (middle.at - before.at)
    const right = (read(after) - read(middle)) / (after.at - middle.at)
    return left * right <= 0 ? 0 : (2 * left * right) / (left + right)
  }
  const m1 = tangent(p0, p1, p2) * span
  const m2 = tangent(p1, p2, p3) * span
  const t2 = t * t
  const t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * y1 + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * y2 + (t3 - t2) * m2
}

/** A moulded body along the x axis through the given cross-sections. v starts at the keel and goes up the starboard side. */
export function hullForm(sections: readonly Section[], lengthwise: number, around: number): BufferGeometry {
  const first = sections[0].at
  const last = sections[sections.length - 1].at
  // Every point around the girth shares its cross-section, so each one is worked out once.
  const known = new Map<number, Required<Section>>()
  const sectionAt = (x: number): Required<Section> => {
    let section = known.get(x)
    if (!section) {
      section = {
        at: x,
        centre: interpolate(sections, x, (s) => s.centre ?? 0),
        half: interpolate(sections, x, (s) => s.half),
        up: interpolate(sections, x, (s) => s.up),
        down: interpolate(sections, x, (s) => s.down),
        square: interpolate(sections, x, (s) => s.square ?? 2),
      }
      known.set(x, section)
    }
    return section
  }
  return skin(
    (u, v, out) => {
      const x = first + (last - first) * u
      const { centre, half, up, down, square } = sectionAt(x)
      const angle = v * Math.PI * 2
      const power = 2 / square
      const side = Math.sin(angle)
      const height = -Math.cos(angle)
      out.set(
        x,
        centre + Math.sign(height) * Math.pow(Math.abs(height), power) * (height > 0 ? up : down),
        Math.sign(side) * Math.pow(Math.abs(side), power) * half,
      )
    },
    lengthwise,
    around,
  )
}

/** Turned on a lathe around the x axis. Corners sharper than about 30 degrees stay crisp. */
export function turned(profile: readonly (readonly [x: number, radius: number])[], segments = 32): BufferGeometry {
  const pieces: Vector2[][] = [[]]
  profile.forEach(([x, radius], index) => {
    const point = new Vector2(radius, x)
    pieces[pieces.length - 1].push(point)
    if (index > 0 && index < profile.length - 1) {
      const [px, pr] = profile[index - 1]
      const [nx, nr] = profile[index + 1]
      const before = Math.atan2(radius - pr, x - px)
      const after = Math.atan2(nr - radius, nx - x)
      const bend = Math.abs(Math.atan2(Math.sin(after - before), Math.cos(after - before)))
      if (bend > 0.55) pieces.push([point.clone()])
    }
  })
  const lathes = pieces.filter((piece) => piece.length > 1).map((piece) => new LatheGeometry(piece, segments))
  const merged = mergeGeometries(lathes)
  lathes.forEach((lathe) => lathe.dispose())
  return merged.rotateZ(-Math.PI / 2)
}

/** Points a shape modelled along +x in another direction and moves it there. */
export function aim(geometry: BufferGeometry, position: Point, direction: Point = [1, 0, 0]): BufferGeometry {
  const turn = new Quaternion().setFromUnitVectors(FORWARD, vec(direction).normalize())
  return geometry.applyMatrix4(new Matrix4().compose(vec(position), turn, new Vector3(1, 1, 1)))
}

/** Bent tube with proper corner radii, as made on a pipe bender. */
export function pipe(points: readonly Point[], radius: number, bend = 0.12, sides = 10): BufferGeometry {
  const path = new CurvePath<Vector3>()
  let from = vec(points[0])
  for (let i = 1; i < points.length; i += 1) {
    const corner = vec(points[i])
    if (i === points.length - 1) {
      path.add(new LineCurve3(from, corner))
      break
    }
    const next = vec(points[i + 1])
    const incoming = corner.clone().sub(from)
    const outgoing = next.clone().sub(corner)
    const cut = Math.min(bend, incoming.length() * 0.45, outgoing.length() * 0.45)
    const start = corner.clone().addScaledVector(incoming.normalize(), -cut)
    const end = corner.clone().addScaledVector(outgoing.normalize(), cut)
    path.add(new LineCurve3(from, start))
    path.add(new QuadraticBezierCurve3(start, corner, end))
    from = end
  }
  const steps = points.length === 2 ? 1 : Math.max(8, Math.ceil(path.getLength() / 0.055))
  return new TubeGeometry(path as unknown as LineCurve3, steps, radius, sides, false)
}

/** Loose cable or hose through the given points. */
export function cable(points: readonly Point[], radius: number): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map(vec), false, 'centripetal')
  return new TubeGeometry(curve, Math.max(10, Math.ceil(curve.getLength() / 0.05)), radius, 6, false)
}

/** Hexagon bolt heads evenly spaced on a circle around the x axis. */
export function boltCircle(count: number, circle: number, x: number, size: number): BufferGeometry {
  const bolts = Array.from({ length: count }, (_, i) => {
    const angle = ((i + 0.5) / count) * Math.PI * 2
    return new CylinderGeometry(size, size, size * 1.1, 6)
      .rotateZ(-Math.PI / 2)
      .translate(x, Math.cos(angle) * circle, Math.sin(angle) * circle)
  })
  return mergeGeometries(bolts)
}

/** Flat plate with a wing profile: fins, struts, stator vanes. Chord along x, span along y. */
export function foil(rootChord: number, tipChord: number, span: number, thickness: number, sweep: number): BufferGeometry {
  const outline = (v: number): [number, number] => {
    const angle = v * Math.PI * 2
    const chord = (1 + Math.cos(angle)) / 2
    // Blunt nose, thin trailing edge.
    const half = 1.35 * Math.sqrt(Math.max(0, 1 - chord)) * Math.pow(chord, 0.75) + 0.05 * (1 - Math.abs(2 * chord - 1))
    return [chord, Math.sign(Math.sin(angle)) * half]
  }
  const body = skin(
    (u, v, out) => {
      const chord = rootChord + (tipChord - rootChord) * u
      const [x, z] = outline(v)
      out.set((x - 0.5) * chord - sweep * u, span * u, z * thickness * (chord / rootChord))
    },
    6,
    28,
  )
  const cap = skin(
    (u, v, out) => {
      const [x, z] = outline(v)
      out.set((x - 0.5) * tipChord - sweep, span, z * thickness * (tipChord / rootChord) * (1 - u))
    },
    1,
    28,
  )
  return mergeGeometries([body, cap])
}

/** Twisted propeller blades around the x axis: coarse pitch at the hub, fine at the tip, like a real one. */
export function propeller(blades: number, radius: number, hub: number, pitch: number): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (let blade = 0; blade < blades; blade += 1) {
    const start = (blade / blades) * Math.PI * 2
    parts.push(
      skin(
        (u, v, out) => {
          const r = hub * 0.8 + (radius - hub * 0.8) * u
          const twist = Math.atan(pitch / (2 * Math.PI * r))
          const chord = radius * (0.5 + 0.35 * Math.sin(u * Math.PI * 0.8)) * Math.sqrt(1 - Math.pow(u, 6) * 0.75)
          const angle = -v * Math.PI * 2
          const c = (Math.cos(angle) * chord) / 2
          const t = Math.sin(angle) * radius * 0.03 * (1.3 - u)
          const x = c * Math.sin(twist) + t * Math.cos(twist)
          const arc = (c * Math.cos(twist) - t * Math.sin(twist)) / r + start + u * 0.35
          out.set(x, Math.cos(arc) * r, Math.sin(arc) * r)
        },
        8,
        14,
      ),
    )
  }
  parts.push(
    turned([[-0.42 * hub * 4, hub * 0.9], [0, hub], [hub * 1.1, hub * 0.82], [hub * 1.8, hub * 0.45], [hub * 2.05, 0]], 20),
  )
  return mergeGeometries(parts)
}
