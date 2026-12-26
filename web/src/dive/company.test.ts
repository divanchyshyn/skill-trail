import { PerspectiveCamera, Vector3 } from 'three'
import type { InstancedBufferGeometry, Mesh } from 'three'
import { describe, expect, it } from 'vitest'

import { JELLIES, SHOALS } from '../discoveries/companions'
import { createCompany } from './company'
import type { Company, CompanyView } from './company'
import { jellyShape } from './jellies'
import { bodyOf, wayOf } from './shoal'
import { createLampUniforms, createWaterUniforms } from './waterShader'

const [herring, krill] = SHOALS.map(({ id, looks }) => ({ id, ...looks }))
const [mane, moon] = JELLIES.map(({ id, looks }) => ({ id, ...looks }))

const camera = new PerspectiveCamera(60, 0.46)
camera.position.set(6, 1, 6)
camera.lookAt(0, 0, 0)
camera.updateMatrixWorld()

const view = (changes: Partial<CompanyView> = {}): CompanyView => ({
  camera,
  target: new Vector3(),
  depth: 100,
  resting: true,
  rise: 0,
  still: false,
  ...changes,
})

const start = (company: Company) => {
  const around = createCompany(createWaterUniforms(), createLampUniforms())
  around.set(company)
  return around
}

/** Lets this many seconds go by, and returns everybody who could be seen in them. */
function watch(around: ReturnType<typeof start>, seconds: number, changes?: Partial<CompanyView>) {
  const seen = new Set<string>()
  for (let tenth = 0; tenth < seconds * 10; tenth += 1) around.update(view(changes), 0.1).forEach((id) => seen.add(id))
  return [...seen].sort()
}

describe('the company of the boat', () => {
  it('comes into the picture by itself and stays there', () => {
    const around = start({ shoal: herring, jellies: [moon] })
    expect(watch(around, 40)).toEqual([moon.id, herring.id].sort())
    // A school goes round the boat, so it can be behind the camera for a while.
    expect(watch(around, 60)).toEqual([moon.id, herring.id].sort())
  })

  it('makes way for others at another depth', () => {
    const around = start({ shoal: herring, jellies: [moon] })
    watch(around, 30)
    around.set({ shoal: krill, jellies: [mane, moon] })
    watch(around, 6)
    expect(watch(around, 60)).toEqual([krill.id, mane.id, moon.id].sort())
    around.set({ shoal: null, jellies: [] })
    watch(around, 6)
    expect(watch(around, 10)).toEqual([])
    around.objects.forEach(({ visible }) => expect(visible).toBe(false))
  })

  it('is there at once, and does not move, when nothing should move', () => {
    const around = start({ shoal: herring, jellies: [moon] })
    watch(around, 1, { still: true })
    const places = () =>
      around.objects.map((mesh) => {
        const { attributes } = (mesh as Mesh<InstancedBufferGeometry>).geometry
        return Array.from(attributes.spot?.array ?? [])
      })
    const before = places()
    expect(before.flat().length).toBeGreaterThan(0)
    watch(around, 5, { still: true })
    expect(places()).toEqual(before)
  })

  it('keeps jellies in the picture while the boat sinks past them', () => {
    const around = start({ shoal: null, jellies: [moon] })
    watch(around, 5)
    for (let metre = 0; metre < 20; metre += 1) watch(around, 0.5, { rise: 0.2, resting: false })
    expect(watch(around, 5)).toEqual([moon.id])
  })
})

describe('the shapes', () => {
  it.each([...SHOALS])('$id is made of numbers, on a way that goes round the boat', ({ looks }) => {
    const body = bodyOf(looks)
    for (const name of ['position', 'normal', 'tone']) {
      expect(body.getAttribute(name).array.every(Number.isFinite), name).toBe(true)
    }
    // There can be 130 of them.
    expect(body.index!.count / 3).toBeLessThan(500)
    for (const away of [5.9, 8.8]) {
      expect(Object.values(wayOf(looks, away)).every(Number.isFinite)).toBe(true)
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
