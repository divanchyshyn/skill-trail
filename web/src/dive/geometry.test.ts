import type { BufferGeometry } from 'three'
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { createSurroundings } from './occlusion'
import { aim, boltCircle, cable, foil, hullForm, pipe, propeller, turned } from './geometry'

const body = () =>
  hullForm(
    [
      { at: -1, half: 0.02, up: 0.02, down: 0.02 },
      { at: 0, half: 0.5, up: 0.6, down: 0.4, square: 2.4 },
      { at: 1, half: 0.3, up: 0.3, down: 0.3 },
    ],
    24,
    32,
  )

/** A missing or zero normal turns into a black dot on screen. */
function badNormals(geometry: BufferGeometry): number {
  const normal = geometry.getAttribute('normal')
  let bad = 0
  for (let i = 0; i < normal.count; i += 1) {
    const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))
    if (!(Math.abs(length - 1) < 0.01)) bad += 1
  }
  return bad
}

/** Share of the surface whose normal points the same way as its triangle faces. */
function outward(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const index = geometry.index
  if (!index) throw new Error('expected an indexed shape')
  const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  let total = 0
  let agreeing = 0
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i))
    b.fromBufferAttribute(position, index.getX(i + 1))
    c.fromBufferAttribute(position, index.getX(i + 2))
    n.fromBufferAttribute(normal, index.getX(i + 1))
    const face = b.sub(a).cross(c.sub(a))
    const area = face.length()
    total += area
    if (face.dot(n) > 0) agreeing += area
  }
  return agreeing / total
}

describe('modelled shapes', () => {
  const shapes: Record<string, () => BufferGeometry> = {
    hull: body,
    'turned part with a closed end': () => turned([[-0.4, 0], [-0.38, 0.1], [0, 0.12], [0.1, 0.05], [0.12, 0]]),
    propeller: () => propeller(5, 1, 0.24, 1.9),
    fin: () => foil(0.7, 0.4, 0.7, 0.08, 0.2),
    pipe: () => pipe([[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, 1]], 0.05),
    cable: () => cable([[0, 0, 0], [0.5, 0.2, 0], [1, 0, 0.4]], 0.01),
    bolts: () => boltCircle(8, 0.5, 0, 0.02),
  }

  for (const [name, make] of Object.entries(shapes)) {
    it(`gives the ${name} usable normals that point outwards`, () => {
      const geometry = make()
      expect(badNormals(geometry)).toBe(0)
      expect(outward(geometry)).toBeGreaterThan(0.97)
    })
  }

  it('keeps a moulded body inside the given cross-sections', () => {
    const geometry = body()
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox ?? { min: new Vector3(), max: new Vector3() }
    expect(max.y).toBeLessThanOrEqual(0.6001)
    expect(min.y).toBeGreaterThanOrEqual(-0.4001)
    expect(max.z).toBeCloseTo(0.5, 2)
    expect([min.x, max.x]).toEqual([-1, 1])
  })

  it('aims a part along any axis, also straight backwards', () => {
    const part = aim(turned([[0, 0], [0, 0.1], [1, 0.1], [1, 0]]), [2, 0, 0], [-1, 0, 0])
    part.computeBoundingBox()
    expect(part.boundingBox?.min.x).toBeCloseTo(1)
    expect(part.boundingBox?.max.x).toBeCloseTo(2)
  })
})

describe('baked contact shadows', () => {
  it('leaves open skin light and hidden skin dark', async () => {
    const inner = turned([[-0.2, 0.05], [0.2, 0.05]], 12)
    const outer = turned([[-0.6, 0.4], [0.6, 0.4]], 24)
    await createSurroundings().bake([inner, outer], async () => undefined, true)
    const mean = (geometry: BufferGeometry): number => {
      const ao = Array.from(geometry.getAttribute('ao').array)
      return ao.reduce((sum, value) => sum + value, 0) / ao.length
    }
    expect(mean(outer)).toBeGreaterThan(0.85)
    expect(mean(inner)).toBeLessThan(mean(outer) - 0.2)
  })
})
