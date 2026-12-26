import { Group, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Assembly } from '../assembly'
import { createSubmarine } from '../submarine'
import type { Submarine } from '../submarine'
import { createWaterUniforms } from '../waterShader'
import type { Fitting } from './fitting'
import { FITTINGS, isPart } from './index'
import type { PartId } from './index'
import { flash } from './positionLights'
import { carouselAngle } from './suctionSampler'
import { lidAngle } from './waterBottles'

const breathe = async (): Promise<void> => undefined
const PARTS = Object.entries(FITTINGS) as [PartId, Fitting][]

/** Volume as seen from the middle of the shape. It is negative when the shape is inside out, which draws it black. */
function volume(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position')
  const index = geometry.index
  const middle = new Vector3()
  const point = new Vector3()
  for (let i = 0; i < position.count; i += 1) middle.add(point.fromBufferAttribute(position, i))
  middle.divideScalar(position.count)
  const corner = (i: number): Vector3 => new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).sub(middle)
  let sum = 0
  for (let i = 0; i < (index ?? position).count; i += 3) sum += corner(i).dot(corner(i + 1).cross(corner(i + 2))) / 6
  return sum
}

describe('parts from the Workshop', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(PARTS)('models %s right side out', (_, { fixed, moving = [] }) => {
    const shapes: BufferGeometry[] = []
    const add = vi.spyOn(Assembly.prototype, 'add').mockImplementation((_finish, ...geometries) => void shapes.push(...geometries))
    fixed?.(new Assembly())
    moving.forEach(({ build }) => build(new Assembly()))
    add.mockRestore()
    expect(shapes.map(volume).filter((size) => !(size > 0))).toEqual([])
  })

  it('knows its own parts and nothing else', () => {
    expect(isPart('light-bar')).toBe(true)
    expect(isPart('toString')).toBe(false)
    expect(isPart('something-newer')).toBe(false)
  })

  it('keeps the bottles open for a while and then shut', () => {
    expect([0, 1, 5, 9.1, 12].map((time) => Number(lidAngle(time).toFixed(2)))).toEqual([0, 0.5, 1, 0.5, 0])
  })

  it('stops at each jar', () => {
    expect(carouselAngle(4)).toBeCloseTo(Math.PI / 3)
    expect(carouselAngle(2)).toBeCloseTo(carouselAngle(4))
    expect(carouselAngle(9)).toBeCloseTo((2 * Math.PI) / 3)
  })

  it('flashes twice and is dark until the next time', () => {
    expect(flash(0)).toBe(1)
    expect(flash(0.29)).toBeGreaterThan(0.7)
    expect(flash(1.5)).toBeLessThan(0.01)
    expect(flash(2.4)).toBeCloseTo(1)
  })
})

describe('the look of the boat', () => {
  // No canvas here, so the boat stays unpainted.
  beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null))
  afterEach(() => void vi.restoreAllMocks())

  const boat = (): Promise<Submarine> => createSubmarine(createWaterUniforms(), breathe)
  const wear = (submarine: Submarine, ...parts: PartId[]): Promise<void> => submarine.wear({ parts, name: null }, breathe, breathe)

  it('mounts every part, moves it and takes it off again', async () => {
    const submarine = await boat()
    await wear(submarine)
    const bare = submarine.group.children.length
    const parts = PARTS.map(([id]) => id)
    await wear(submarine, ...parts)
    expect(submarine.group.children.length).toBe(bare + parts.length)
    expect(submarine.beams.length).toBeGreaterThan(4)
    submarine.update({ time: 3, seconds: 0.02, sinking: 1, light: 1 })
    submarine.group.updateMatrixWorld(true)
    submarine.group.traverse((object) => expect(object.matrixWorld.elements.every(Number.isFinite), object.type).toBe(true))

    await wear(submarine)
    expect(submarine.group.children.length).toBe(bare)
    expect(submarine.beams).toHaveLength(4)
    submarine.dispose()
  }, 30_000)

  it('builds a part only once, and prepares it before it is seen', async () => {
    const submarine = await boat()
    const prepare = vi.fn(async (part: unknown) => {
      expect(submarine.group.children).not.toContain(part)
      expect(part).toBeInstanceOf(Group)
    })
    await submarine.wear({ parts: ['sonar'], name: null }, prepare, breathe)
    await submarine.wear({ parts: [], name: null }, prepare, breathe)
    await submarine.wear({ parts: ['sonar'], name: null }, prepare, breathe)
    expect(prepare).toHaveBeenCalledTimes(1)
    submarine.dispose()
  }, 30_000)
})
