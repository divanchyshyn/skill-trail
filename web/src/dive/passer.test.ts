import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { createPasser, type Passer } from './passer'
import type { VisitView } from './visitor'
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
const view = (changes: Partial<VisitView> = {}): VisitView => ({
  camera,
  target: new Vector3(),
  depth: 100,
  lift: 0,
  shown: 1,
  still: false,
  ...changes,
})

const uniformsOf = (passer: ReturnType<typeof createPasser>) =>
  (passer.mesh.material as unknown as { uniforms: Record<'uMiddle' | 'uAlong' | 'uAbove', { value: Vector3 }> }).uniforms

/** Lets this many seconds go by, and says in how many of them the animal could be seen. */
function watch(passer: ReturnType<typeof createPasser>, seconds: number, changes?: Partial<VisitView>) {
  let seen = 0
  for (let tenth = 0; tenth < seconds * 10; tenth += 1) {
    if (passer.update(view(changes), 0.1) === 'seen') seen += 0.1
  }
  return seen
}

describe('the animal that swims by', () => {
  const start = (passer: Passer, changes?: Partial<VisitView>) => {
    const swimming = createPasser(createWaterUniforms(), createLampUniforms())
    swimming.begin(passer, view(changes))
    return swimming
  }

  it('crosses the picture once and is gone', () => {
    const passer = start(cod)
    const seen = watch(passer, 30)
    expect(seen).toBeGreaterThan(5)
    expect(seen).toBeLessThan(20)
    expect(passer.update(view(), 0.1)).toBe('gone')
  })

  it('comes from the other side the next time', () => {
    const passer = start(cod)
    const { uAlong } = uniformsOf(passer)
    watch(passer, 1)
    const first = uAlong.value.clone()
    passer.begin(cod, view())
    watch(passer, 1)
    expect(first.dot(uAlong.value)).toBeLessThan(0)
  })

  it('can be seen until the last one of a group has passed', () => {
    expect(watch(start({ ...cod, count: 9 }), 60)).toBeGreaterThan(watch(start(cod), 60) + 3)
  })

  it('does not take for ever on a wide screen', () => {
    const wide = new PerspectiveCamera(44, 1.9)
    wide.position.set(6, 1, 6)
    wide.lookAt(0, 0, 0)
    wide.updateMatrixWorld()
    const passer = start({ ...cod, speed: 0.1 }, { camera: wide })
    expect(watch(passer, 46, { camera: wide })).toBeGreaterThan(20)
    expect(passer.update(view({ camera: wide }), 0.1)).toBe('gone')
  })

  it('stays where it is in the water when the boat sinks past it', () => {
    const passer = start(cod)
    watch(passer, 8)
    const height = () => uniformsOf(passer).uMiddle.value.y
    const before = height()
    expect(passer.update(view(), 0)).toBe('seen')
    expect(passer.update(view({ depth: 110, lift: 10 }), 0)).toBe('near')
    expect(height() - before).toBeCloseTo(10, 5)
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
        const passer = start({ ...cod, behind }, { camera: wide })
        for (let tenth = 0; tenth < 400; tenth += 1) {
          if (passer.update(view({ camera: wide }), 0.1) !== 'seen') continue
          const { x, y, z } = uniformsOf(passer).uMiddle.value
          expect(y > 2 || Math.hypot(x, z) > 3.9, `${aspect} ${behind}: ${x} ${y} ${z}`).toBe(true)
        }
      }
    }
  })
})
