import type { IUniform, Object3D, PerspectiveCamera, Vector3 } from 'three'
import { createJellies } from './jellies'
import type { Jelly } from './jellies'
import { bearingTo, createShoal } from './shoal'
import type { Shoal } from './shoal'
import { smoothstep } from './water'
import type { LampUniforms, WaterUniforms } from './waterShader'

/** Who keeps the boat company: a school that circles it, and up to two kinds of jellies. */
export interface Company {
  shoal: Shoal | null
  jellies: readonly Jelly[]
}

export interface CompanyView {
  camera: PerspectiveCamera
  /** What the camera looks at. */
  target: Vector3
  depth: number
  /** The boat is not on its way anywhere. */
  resting: boolean
  /** Metres that the water has moved up past the boat since the last picture. */
  rise: number
  /** Nothing should move. */
  still: boolean
}

export interface CompanyInWater {
  objects: readonly Object3D[]
  set(company: Company): void
  /** Returns the ids of those that can be seen now. */
  update(view: CompanyView, seconds: number): string[]
  setVisible(visible: boolean): void
  dispose(): void
}

export function createCompany(water: WaterUniforms, lamps: LampUniforms): CompanyInWater {
  /** The filming vehicle's wide light, which reaches everything in the picture a little. */
  const flood: IUniform<number> = { value: 0 }
  const shoal = createShoal(water, lamps, flood)
  const jellies = [createJellies(water, lamps, flood, 31), createJellies(water, lamps, flood, 57)]
  const all = [shoal, ...jellies]
  return {
    objects: all.map(({ mesh }) => mesh),
    set(company) {
      shoal.set(company.shoal)
      jellies.forEach((kind, i) => kind.set(company.jellies.at(i) ?? null))
    },
    update({ camera, target, depth, resting, rise, still }, seconds) {
      flood.value = 0.2 + 0.2 * smoothstep(40, 130, depth)
      return [
        shoal.update({ camera, bearing: bearingTo(camera, target), away: camera.position.distanceTo(target), depth, resting, still }, seconds),
        ...jellies.map((kind) => kind.update({ camera, target, rise, still }, seconds)),
      ].filter((id) => id !== null)
    },
    setVisible(visible) {
      if (!visible) all.forEach(({ mesh }) => (mesh.visible = false))
    },
    dispose() {
      all.forEach((kind) => kind.dispose())
    },
  }
}
