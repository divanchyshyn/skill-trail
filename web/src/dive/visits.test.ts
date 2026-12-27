import type { InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three'
import { describe, expect, it } from 'vitest'

import { JELLIES, SHOALS } from '../discoveries/companions'
import { PASSING_ANIMALS } from '../discoveries/passers'
import { visitorsOn } from '../discoveries/visitors'
import { CameraRig } from './cameraRig'
import { jellyShape } from './jellies'
import { bodyOf, wayOf } from './shoal'
import { createVisits, QUIET } from './visits'
import type { Visitor, WaterAround } from './visits'
import { createLampUniforms, createWaterUniforms } from './waterShader'

const cod: Visitor = { kind: 'passer', ...PASSING_ANIMALS.find(({ id }) => id === 'torsk')! }
const [herring, krill] = SHOALS.map(({ id, looks }): Visitor => ({ kind: 'shoal', id, ...looks }))
const [mane, moon] = JELLIES.map(({ id, looks }): Visitor => ({ kind: 'jellies', id, ...looks }))

/** The water as it is seen on a screen of this shape. */
function around(depth = 100, aspect = 0.46): WaterAround {
  const rig = new CameraRig(document.createElement('div'))
  rig.resize(aspect)
  rig.update(depth, 0, 0, 0)
  return { camera: rig.camera, target: rig.target, depth, open: true, busy: false, still: false }
}

const start = (...visitors: Visitor[]) => {
  const visits = createVisits(createWaterUniforms(), createLampUniforms())
  visits.set(visitors)
  return visits
}

/** Lets this many seconds go by. Returns who was seen, null for nobody, and for how long. */
function watch(visits: ReturnType<typeof start>, seconds: number, water = around()) {
  const story: { id: string | null; seconds: number }[] = []
  for (let tenth = 0; tenth < seconds * 10; tenth += 1) {
    const id = visits.update(water, 0.1)
    expect(visits.objects.filter(({ visible }) => visible).length).toBeLessThanOrEqual(1)
    if (story.at(-1)?.id !== id) story.push({ id, seconds: 0 })
    story.at(-1)!.seconds += 0.1
  }
  return story
}
const names = (story: ReturnType<typeof watch>) => story.flatMap(({ id }) => id ?? [])
const inTheWater = (visits: ReturnType<typeof start>) => visits.objects.filter(({ visible }) => visible).length

describe('the visits to the boat', () => {
  it.each([
    ['phone', 0.46],
    ['wide screen', 1.6],
  ])('come one at a time on a %s, with empty water in between', (_, aspect) => {
    for (const depth of [10, 60, 410, 1500, 5000, 9000]) {
      const visitors = visitorsOn('2026-12-21', depth)
      const story = watch(start(...visitors), 400, around(depth, aspect))
      const first = `${depth} m`
      expect(story[0].id, first).toBeNull()
      expect(story[0].seconds, first).toBeLessThan(16)
      expect(names(story).length, first).toBeGreaterThan(6)
      // The last one may be cut off.
      story.slice(1, -1).forEach(({ id, seconds }) => {
        const what = `${id ?? 'nobody'} at ${depth} m`
        expect(seconds, what).toBeGreaterThan(id ? 5 : QUIET.least)
        expect(seconds, what).toBeLessThan(id ? 50 : 32)
      })
    }
  })

  it('follow the list and start over', () => {
    const visits = start(cod, herring, moon)
    expect(names(watch(visits, 200)).slice(0, 5)).toEqual([cod.id, herring.id, moon.id, cod.id, herring.id])
  })

  it('do not bring the same animal twice in a row when the list is another one', () => {
    const visits = start(cod, moon)
    expect(names(watch(visits, 25))).toEqual([cod.id])
    visits.set([herring, cod])
    expect(names(watch(visits, 40))[0]).toBe(herring.id)
  })

  it('begin only when the boat lies still', () => {
    const visits = start(cod)
    expect(names(watch(visits, 40, { ...around(), open: false }))).toEqual([])
    expect(names(watch(visits, 15))).toEqual([cod.id])
  })

  it.each([cod, herring, krill, mane, moon])('end when the boat sinks away from them: $id', (visitor) => {
    const visits = start(visitor, visitor === cod ? herring : cod)
    watch(visits, 9)
    expect(inTheWater(visits)).toBe(1)
    expect(names(watch(visits, 3, { ...around(110), open: false }))).toEqual([])
    expect(inTheWater(visits)).toBe(0)
    // The next one does not wait as long as it would after a whole visit.
    expect(names(watch(visits, 12, around(110)))).toHaveLength(1)
  })

  it('make room when the camera turns to a part of the boat', () => {
    const visits = start(moon, cod)
    watch(visits, 9)
    watch(visits, 2, { ...around(), open: false, busy: true })
    expect(inTheWater(visits)).toBe(0)
  })

  it('are only a fade when nothing should move', () => {
    const visits = start(herring, moon, cod)
    const still = { ...around(), still: true }
    const places = () =>
      visits.objects.map((object) => {
        const { geometry, material } = object as Mesh<InstancedBufferGeometry, ShaderMaterial>
        const { uSwum, uMiddle } = material.uniforms
        return [uSwum?.value, uMiddle?.value.toArray(), Array.from(geometry.attributes.spot?.array ?? [])]
      })
    for (const { id } of [herring, moon, cod]) {
      for (let tenth = 0; visits.update(still, 0.1) !== id; tenth += 1) expect(tenth).toBeLessThan(400)
      const before = places()
      watch(visits, 4, still)
      expect(places()).toEqual(before)
    }
  })

  it('are none where nobody lives', () => {
    expect(names(watch(start(), 60))).toEqual([])
  })
})

describe('the shapes', () => {
  it.each([...SHOALS])('$id is made of numbers, and crosses the picture in front of the camera', ({ looks }) => {
    const body = bodyOf(looks)
    for (const name of ['position', 'normal', 'tone']) {
      expect(body.getAttribute(name).array.every(Number.isFinite), name).toBe(true)
    }
    // There can be 130 of them.
    expect(body.index!.count / 3).toBeLessThan(500)
    for (const aspect of [0.46, 0.75, 1.6]) {
      const { camera, target } = around(1000, aspect)
      const way = wayOf(looks, camera, target)
      expect(Object.values(way).every(Number.isFinite)).toBe(true)
      const crossing = camera.position.distanceTo(target) - (way.middle - way.towards)
      expect(crossing).toBeGreaterThan(2)
      // Not through the hull.
      if (!looks.tiny) expect(Math.abs(way.middle - way.towards)).toBeGreaterThan(3)
    }
  })

  it.each([...JELLIES])('$id is made of numbers', ({ looks }) => {
    const shape = jellyShape(looks.form)
    for (const name of ['position', 'normal', 'limb']) {
      expect(shape.getAttribute(name).array.every(Number.isFinite), name).toBe(true)
    }
    expect(shape.index!.count / 3).toBeLessThan(6_000)
  })
})
