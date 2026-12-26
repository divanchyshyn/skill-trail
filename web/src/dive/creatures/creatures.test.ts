import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { buildCreature, CREATURES } from '.'
import type { Creature } from '.'

const animals = Object.entries<Creature>(CREATURES)

describe.each(animals)('the body of %s', (_, creature) => {
  const { geometry, skin } = buildCreature(creature)
  const position = geometry.getAttribute('position')
  const index = geometry.index!

  it('is made of numbers, and measured in its own length', () => {
    for (const name of ['position', 'normal', 'uv', 'stroke']) {
      expect(geometry.getAttribute(name).array.every(Number.isFinite), name).toBe(true)
    }
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox!
    expect(max.x).toBeLessThan(0.52)
    expect(max.x).toBeGreaterThan(0.45)
    expect(min.x).toBeGreaterThan(-0.54)
    expect(min.x).toBeLessThan(-0.4)
    // As far to the left as to the right.
    expect(min.z + max.z).toBeCloseTo(0, 2)
  })

  it('has its outside out', () => {
    // The volume of what a closed skin holds, which is negative for one that is inside out.
    const corners = [new Vector3(), new Vector3(), new Vector3()]
    let volume = 0
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = corners.map((corner, k) => corner.fromBufferAttribute(position, index.getX(i + k)))
      volume += a.dot(b.clone().cross(c)) / 6
    }
    expect(volume).toBeGreaterThan(0)
  })

  it('is light enough for a phone', () => {
    expect(index.count / 3).toBeLessThan(13_000)
    expect(buildCreature(creature, 56).geometry.index!.count).toBeLessThan(index.count)
  })

  it('has a skin with more than one shade, that covers every point', () => {
    const { data } = skin.image as { data: Uint8Array }
    expect(new Set(Array.from({ length: 500 }, (__, i) => data[i * 148])).size).toBeGreaterThan(4)
    const uv = geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i += 1) {
      const [u, v] = [uv.getX(i), uv.getY(i)]
      expect(u >= 0 && u <= 1 && v >= 0 && v <= 1).toBe(true)
    }
  })
})
