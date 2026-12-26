import { BoxGeometry, BufferAttribute, Color } from 'three'
import type { BufferGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Point } from './geometry'

interface Finish {
  colour: string
  roughness: number
  metalness: number
}

const FINISH = {
  white: { colour: '#dedbd2', roughness: 0.4, metalness: 0 },
  orange: { colour: '#c4511c', roughness: 0.42, metalness: 0 },
  graphite: { colour: '#33393d', roughness: 0.5, metalness: 0 },
  duct: { colour: '#868d8f', roughness: 0.46, metalness: 0 },
  frame: { colour: '#1b1e20', roughness: 0.46, metalness: 0.1 },
  aluminium: { colour: '#a7abae', roughness: 0.4, metalness: 1 },
  steel: { colour: '#8f8e89', roughness: 0.28, metalness: 1 },
  bronze: { colour: '#a87d48', roughness: 0.34, metalness: 1 },
  rubber: { colour: '#0e0f10', roughness: 0.72, metalness: 0 },
  zinc: { colour: '#8d9191', roughness: 0.8, metalness: 0.5 },
  hose: { colour: '#8a6a1f', roughness: 0.6, metalness: 0 },
  acrylic: { colour: '#7f9a94', roughness: 0.12, metalness: 0 },
  lining: { colour: '#a9aaa4', roughness: 0.7, metalness: 0 },
  signal: { colour: '#d79a10', roughness: 0.44, metalness: 0 },
  /** Painted with the hull, so another coat of paint changes them too. */
  accent: { colour: '#c4511c', roughness: 0.42, metalness: 0 },
  tanks: { colour: '#dedbd2', roughness: 0.4, metalness: 0 },
  seat: { colour: '#4c5358', roughness: 0.85, metalness: 0 },
} satisfies Record<string, Finish>

export type FinishName = keyof typeof FINISH

/** A stretch of points that changes colour with the paint of the boat. */
interface Painted {
  finish: 'accent' | 'tanks'
  from: number
  count: number
}

/** Gives everything that follows the boat's paint its new colours. */
export function repaint(geometry: BufferGeometry, paint: Record<Painted['finish'], string>): void {
  const colours = geometry.getAttribute('color') as BufferAttribute
  const linear = new Color()
  for (const { finish, from, count } of (geometry.userData.painted ?? []) as Painted[]) {
    linear.set(paint[finish])
    for (let i = from; i < from + count; i += 1) colours.setXYZ(i, linear.r, linear.g, linear.b)
    colours.needsUpdate = true
  }
}

/** Collects parts by finish and welds them into one mesh, so the whole boat is a few draw calls. */
export class Assembly {
  private readonly parts: BufferGeometry[] = []
  private readonly painted: Painted[] = []
  private points = 0

  add(finish: FinishName, ...geometries: BufferGeometry[]): void {
    const { colour, roughness, metalness } = FINISH[finish]
    const linear = new Color(colour)
    for (const source of geometries) {
      const geometry = source.index ? source : withIndex(source)
      const count = geometry.getAttribute('position').count
      const colours = new Float32Array(count * 3)
      const surfaces = new Float32Array(count * 2)
      for (let i = 0; i < count; i += 1) {
        linear.toArray(colours, i * 3)
        surfaces[i * 2] = roughness
        surfaces[i * 2 + 1] = metalness
      }
      geometry.setAttribute('color', new BufferAttribute(colours, 3))
      geometry.setAttribute('surf', new BufferAttribute(surfaces, 2))
      if (finish === 'accent' || finish === 'tanks') this.painted.push({ finish, from: this.points, count })
      this.points += count
      this.parts.push(geometry)
    }
  }

  get empty(): boolean {
    return this.parts.length === 0
  }

  weld(): BufferGeometry {
    const welded = mergeGeometries(this.parts)
    welded.userData.painted = this.painted
    this.parts.forEach((part) => part.dispose())
    return welded
  }
}

function withIndex(geometry: BufferGeometry): BufferGeometry {
  geometry.setIndex(Array.from({ length: geometry.getAttribute('position').count }, (_, i) => i))
  return geometry
}

/** Even, slightly shaded: for pieces that move, because what stands around them changes. */
export function shadeEvenly(geometry: BufferGeometry, open = 0.8): void {
  geometry.setAttribute('ao', new BufferAttribute(new Float32Array(geometry.getAttribute('position').count).fill(open), 1))
}

export const box = (size: Point, at: Point, radius = 0.015): BufferGeometry =>
  new RoundedBoxGeometry(size[0], size[1], size[2], 2, Math.min(radius, Math.min(...size) * 0.45)).translate(...at)

/** With sharp corners and far fewer triangles, for small pieces that nobody sees from close by. */
export const block = (size: Point, at: Point): BufferGeometry => new BoxGeometry(...size).translate(...at)
