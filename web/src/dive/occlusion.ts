import { BufferAttribute, Vector3 } from 'three'
import type { BufferGeometry } from 'three'

/**
 * Soft contact shadows, worked out once at start-up. The boat is filled into a
 * coarse block grid; every point on its skin then looks around and notes how
 * much open water it can see. Costs nothing per frame.
 */

const CELL = 0.07
const STEPS = 11

function directions(count: number): Vector3[] {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count
    const r = Math.sqrt(1 - y * y)
    const angle = i * Math.PI * (3 - Math.sqrt(5))
    return new Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r)
  })
}

export function bakeOcclusion(geometries: readonly BufferGeometry[]): void {
  const min = new Vector3(Infinity, Infinity, Infinity)
  const max = new Vector3(-Infinity, -Infinity, -Infinity)
  for (const geometry of geometries) {
    geometry.computeBoundingBox()
    if (geometry.boundingBox) {
      min.min(geometry.boundingBox.min)
      max.max(geometry.boundingBox.max)
    }
  }
  min.subScalar(CELL * 2)
  max.addScalar(CELL * 2)
  const nx = Math.ceil((max.x - min.x) / CELL)
  const ny = Math.ceil((max.y - min.y) / CELL)
  const nz = Math.ceil((max.z - min.z) / CELL)
  const filled = new Uint8Array(nx * ny * nz)
  const cellOf = (x: number, y: number, z: number): number => {
    const ix = Math.floor((x - min.x) / CELL)
    const iy = Math.floor((y - min.y) / CELL)
    const iz = Math.floor((z - min.z) / CELL)
    if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) return -1
    return (iz * ny + iy) * nx + ix
  }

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
      const divisions = Math.min(60, Math.max(1, Math.ceil(longest / (CELL * 0.8))))
      for (let s = 0; s <= divisions; s += 1) {
        for (let t = 0; t <= divisions - s; t += 1) {
          const u = s / divisions
          const v = t / divisions
          const w = 1 - u - v
          const cell = cellOf(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v)
          if (cell >= 0) filled[cell] = 1
        }
      }
    }
  }

  const rays = directions(26)
  for (const geometry of geometries) {
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    const ao = new Float32Array(position.count)
    for (let i = 0; i < position.count; i += 1) {
      const mx = normal.getX(i)
      const my = normal.getY(i)
      const mz = normal.getZ(i)
      const px = position.getX(i) + mx * CELL * 1.5
      const py = position.getY(i) + my * CELL * 1.5
      const pz = position.getZ(i) + mz * CELL * 1.5
      let open = 0
      let total = 0
      for (const ray of rays) {
        const facing = ray.x * mx + ray.y * my + ray.z * mz
        if (facing < 0.08) continue
        // Most light comes from above, so what blocks the view upwards counts more.
        const weight = facing * (1 + 0.6 * ray.y)
        total += weight
        let visible = 1
        for (let step = 1; step <= STEPS; step += 1) {
          const reach = CELL * (step + 0.35 * step * (step / STEPS))
          const cell = cellOf(px + ray.x * reach, py + ray.y * reach, pz + ray.z * reach)
          if (cell >= 0 && filled[cell]) {
            visible = (0.75 * (step - 1)) / STEPS
            break
          }
        }
        open += weight * visible
      }
      ao[i] = total > 0 ? Math.pow(open / total, 0.85) : 1
    }
    geometry.setAttribute('ao', new BufferAttribute(ao, 1))
  }
}
