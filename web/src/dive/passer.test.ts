import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { createPasser, type Passer, type PasserView } from './passer'
import { createLampUniforms, createWaterUniforms } from './waterShader'

const cod: Passer = {
  id: 'torsk',
  length: 1,
  count: 1,
  behind: 4,
  speed: 0.5,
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

const uniformsOf = (passer: ReturnType<typeof createPasser>) =>
  (passer.mesh.material as unknown as { uniforms: Record<'uMiddle' | 'uAlong' | 'uAbove', { value: Vector3 }> }).uniforms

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
    const first = watch(passer, 22)
    expect(first).toBeGreaterThan(5)
    expect(first).toBeLessThan(20)
    expect(passer.mesh.visible).toBe(false)
    expect(watch(passer, 30)).toBeGreaterThan(5)
  })

  it('does not come while the boat sinks', () => {
    const passer = start(cod)
    expect(watch(passer, 30, { resting: false })).toBe(0)
    expect(watch(passer, 15)).toBeGreaterThan(0)
  })

  it('stays where it is in the water when the boat sinks past it', () => {
    const passer = start(cod)
    watch(passer, 8)
    const height = () => uniformsOf(passer).uMiddle.value.y
    const before = height()
    expect(passer.update(view(), 0)).toBe('torsk')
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
    passer.set({ ...cod, id: 'sei' })
    watch(passer, 1, { still: true })
    expect(passer.update(view({ still: true }), 0.1)).toBe('sei')
    watch(passer, 1, { still: true, depth: 110 })
    expect(passer.update(view({ still: true, depth: 110 }), 0.1)).toBe('sei')
  })

  it('finishes its pass before the next one comes', () => {
    const passer = start(cod)
    watch(passer, 8)
    passer.set({ ...cod, id: 'sei' })
    expect(passer.update(view(), 0.1)).toBe('torsk')
  })

  it('turns on its way, so that it can be seen from more than one side', () => {
    const passer = start(cod)
    const { uAlong, uAbove } = uniformsOf(passer)
    watch(passer, 4)
    const first = uAlong.value.clone()
    watch(passer, 8)
    const turned = first.angleTo(uAlong.value)
    expect(turned).toBeGreaterThan(0.3)
    expect(turned).toBeLessThan(1.2)
    expect(uAlong.value.dot(uAbove.value)).toBeCloseTo(0, 5)
  })

  it('stays clear of the boat, also on a wide screen where there is little room above it', () => {
    for (const aspect of [0.46, 0.75, 1.6]) {
      const wide = new PerspectiveCamera(aspect < 1 ? 60 : 44, aspect)
      wide.position.set(4.2, 0.9, 4.2)
      wide.lookAt(0, 0, 0)
      wide.updateMatrixWorld()
      for (const behind of [-2.5, -1, 4]) {
        const passer = start({ ...cod, behind })
        for (let tenth = 0; tenth < 400; tenth += 1) {
          if (!passer.update(view({ camera: wide }), 0.1)) continue
          const { x, y, z } = uniformsOf(passer).uMiddle.value
          expect(y > 2 || Math.hypot(x, z) > 3.9, `${aspect} ${behind}: ${x} ${y} ${z}`).toBe(true)
        }
      }
    }
  })

  it('is nobody when nobody lives there', () => {
    expect(watch(start(null), 60)).toBe(0)
  })
})
