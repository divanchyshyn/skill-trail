import { PerspectiveCamera, Vector3 } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createPasser, type Passer, type PasserView } from './passer'
import { createLampUniforms, createWaterUniforms } from './waterShader'

const cod: Passer = {
  id: 'cod',
  outline: 'M0 0L1000 100L0 200Z',
  height: 200,
  length: 1,
  count: 1,
  behind: 3,
  speed: 0.5,
  beat: 'sideways',
}

const camera = new PerspectiveCamera(60, 0.5)
camera.position.set(6, 1, 6)
camera.lookAt(0, 0, 0)
camera.updateMatrixWorld()
const view = (changes: Partial<PasserView> = {}): PasserView => ({
  camera,
  target: new Vector3(),
  depth: 100,
  resting: true,
  still: false,
  ...changes,
})

beforeEach(() => {
  // There is nothing to draw the outline with here.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})

/** Lets this many seconds go by, and says in how many of them the animal could be seen. */
function watch(passer: ReturnType<typeof createPasser>, seconds: number, changes?: Partial<PasserView>) {
  let seen = 0
  for (let tenth = 0; tenth < seconds * 10; tenth += 1) {
    if (passer.update(view(changes), 0.1)) seen += 0.1
  }
  return seen
}

describe('the animal that swims by', () => {
  const start = (passer: Passer | null) => {
    const swimming = createPasser(createWaterUniforms(), createLampUniforms())
    swimming.set(passer)
    return swimming
  }

  it('comes, goes, and comes back after a while', () => {
    const passer = start(cod)
    expect(watch(passer, 2)).toBe(0)
    const first = watch(passer, 28)
    expect(first).toBeGreaterThan(5)
    expect(first).toBeLessThan(28)
    expect(passer.mesh.visible).toBe(false)
    expect(watch(passer, 60)).toBeGreaterThan(5)
  })

  it('does not come while the boat sinks', () => {
    const passer = start(cod)
    expect(watch(passer, 30, { resting: false })).toBe(0)
    expect(watch(passer, 15)).toBeGreaterThan(0)
  })

  it('stays where it is in the water when the boat sinks past it', () => {
    const passer = start(cod)
    watch(passer, 8)
    const height = () => (passer.mesh.material as unknown as { uniforms: { uMiddle: { value: Vector3 } } }).uniforms.uMiddle.value.y
    const before = height()
    expect(passer.update(view(), 0)).toBe('cod')
    expect(passer.update(view({ depth: 110, resting: false }), 0)).toBeNull()
    expect(height() - before).toBeCloseTo(10, 5)
  })

  it('stands still in view when nothing should move', () => {
    const passer = start(cod)
    watch(passer, 3, { still: true })
    expect(watch(passer, 100, { still: true })).toBeCloseTo(100, 0)
  })

  it('makes way for the next one when nothing should move', () => {
    const passer = start(cod)
    watch(passer, 4, { still: true })
    passer.set({ ...cod, id: 'saithe' })
    watch(passer, 1, { still: true })
    expect(passer.update(view({ still: true }), 0.1)).toBe('saithe')
    watch(passer, 1, { still: true, depth: 110 })
    expect(passer.update(view({ still: true, depth: 110 }), 0.1)).toBe('saithe')
  })

  it('finishes its pass before the next one comes', () => {
    const passer = start(cod)
    watch(passer, 8)
    passer.set({ ...cod, id: 'saithe' })
    expect(passer.update(view(), 0.1)).toBe('cod')
  })

  it('is nobody when nobody lives there', () => {
    expect(watch(start(null), 60)).toBe(0)
  })
})
