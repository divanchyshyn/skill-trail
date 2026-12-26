import { BufferAttribute, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import type { Breathe } from './breathe'

/**
 * Soft contact shadows, worked out once at start-up. The boat is filled into a
 * coarse block grid; every point on its skin then looks around and notes how
 * much open water it can see. Costs nothing per frame.
 */

const STEPS = 11

function directions(count: number): Vector3[] {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count
    const r = Math.sqrt(1 - y * y)
    const angle = i * Math.PI * (3 - Math.sqrt(5))
    return new Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r)
  })
}

/** Room for the boat and everything that can be mounted on it, in metres. */
const BOAT = { min: new Vector3(-4.8, -1.7, -2.5), max: new Vector3(3.4, 2.4, 2.5), cell: 0.07 }

export interface Surroundings {
  /**
   * Notes on each of these shapes how much open water it can see, past the
   * others and past everything that stays.
   */
  bake(geometries: readonly BufferGeometry[], breathe: Breathe, stays: boolean): Promise<void>
}

export function createSurroundings({ min, max, cell }: { min: Vector3; max: Vector3; cell: number } = BOAT): Surroundings {
  const nx = Math.ceil((max.x - min.x) / cell)
  const ny = Math.ceil((max.y - min.y) / cell)
  const nz = Math.ceil((max.z - min.z) / cell)
  const standing = new Uint8Array(nx * ny * nz)
  const cellOf = (x: number, y: number, z: number): number => {
    const ix = Math.floor((x - min.x) / cell)
    const iy = Math.floor((y - min.y) / cell)
    const iz = Math.floor((z - min.z) / cell)
    if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) return -1
    return (iz * ny + iy) * nx + ix
  }

  return {
    async bake(geometries, breathe, stays) {
      const filled = stays ? standing : standing.slice()
      const a = new Vector3()
      const b = new Vector3()
      const c = new Vector3()
      for (const geometry of geometries) {
        const position = geometry.getAttribute('position')
        const index = geometry.index
        if (!index) continue
        for (let i = 0; i < index.count; i += 3) {
          a.fromBufferAttribute(position, index.getX(i))
          b.fromBufferAttribute(position, index.getX(i + 1))
          c.fromBufferAttribute(position, index.getX(i + 2))
          const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
          const divisions = Math.min(60, Math.max(1, Math.ceil(longest / (cell * 0.8))))
          for (let s = 0; s <= divisions; s += 1) {
            for (let t = 0; t <= divisions - s; t += 1) {
              const u = s / divisions
              const v = t / divisions
              const w = 1 - u - v
              const block = cellOf(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v)
              if (block >= 0) filled[block] = 1
            }
          }
          if (i % 600 === 0) await breathe()
        }
      }

      // Every place a ray looks at, as an offset in blocks, so the loop below only has to add.
      const rays = directions(26)
      const offsets = new Float32Array(rays.length * STEPS * 3)
      rays.forEach((ray, r) => {
        for (let step = 1; step <= STEPS; step += 1) {
          const reach = step + 0.35 * step * (step / STEPS)
          ray.toArray(offsets, (r * STEPS + step - 1) * 3)
          for (let axis = 0; axis < 3; axis += 1) offsets[(r * STEPS + step - 1) * 3 + axis] *= reach
        }
      })
      for (const geometry of geometries) {
        const position = geometry.getAttribute('position').array
        const normal = geometry.getAttribute('normal').array
        const count = geometry.getAttribute('position').count
        const ao = new Float32Array(count)
        for (let i = 0; i < count; i += 1) {
          const mx = normal[i * 3]
          const my = normal[i * 3 + 1]
          const mz = normal[i * 3 + 2]
          const px = (position[i * 3] - min.x) / cell + mx * 1.5
          const py = (position[i * 3 + 1] - min.y) / cell + my * 1.5
          const pz = (position[i * 3 + 2] - min.z) / cell + mz * 1.5
          let open = 0
          let total = 0
          for (let r = 0; r < rays.length; r += 1) {
            const ray = rays[r]
            const facing = ray.x * mx + ray.y * my + ray.z * mz
            if (facing < 0.08) continue
            // Most light comes from above, so what blocks the view upwards counts more.
            const weight = facing * (1 + 0.6 * ray.y)
            total += weight
            let visible = 1
            for (let step = 0; step < STEPS; step += 1) {
              const at = (r * STEPS + step) * 3
              const ix = Math.floor(px + offsets[at])
              const iy = Math.floor(py + offsets[at + 1])
              const iz = Math.floor(pz + offsets[at + 2])
              // Once outside the grid there is only open water ahead.
              if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) break
              if (filled[(iz * ny + iy) * nx + ix]) {
                visible = (0.75 * step) / STEPS
                break
              }
            }
            open += weight * visible
          }
          ao[i] = total > 0 ? Math.pow(open / total, 0.85) : 1
          if (i % 200 === 0) await breathe()
        }
        geometry.setAttribute('ao', new BufferAttribute(ao, 1))
      }
    },
  }
}
