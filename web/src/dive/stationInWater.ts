import { MathUtils } from 'three'
import type { Object3D } from 'three'
import type { Breathe } from './breathe'
import { shotAt } from './cameraRig'
import type { Focus } from './cameraRig'
import { createStation, printOf } from './station'
import type { Print, Station } from './station'
import type { Design } from './stationDesign'
import { clamp, smoothstep } from './water'
import type { WaterUniforms } from './waterShader'

/** The research station of a finished book. */
export interface BookStation {
  /** Where the boat was when the book was finished, in metres. */
  depth: number
  title: string
  /** The address of the cover, or null for a sign with the title. */
  cover: string | null
}

export interface StationInWater {
  /** The station to see from here on, or null. One that is there already goes dark first. */
  set(next: BookStation | null): void
  /** How the camera looks at the station that was asked for. */
  view(): Focus['view']
  /** `drawn` is where the boat is, `resting` that it is not on its way anywhere, `still` that nothing should move. */
  update(drawn: number, seconds: number, resting: boolean, still: boolean): void
  dispose(): void
}

/** How long a station takes to come out of the dark, with all its lights, and to go dark again. */
const COMES_S = 4.2
const GOES_S = 1.6
/** Two pages apart is ten metres, so none can be seen from the page before or after. */
const CLEAR_WITHIN = 4
const LOST_BEYOND = 9.5
/** Water that stays above the highest point of a station. */
const COVERED_BY = 1.5

export interface Surroundings {
  water: WaterUniforms
  breathe: Breathe
  /** Keeps a depth off the surface and the bottom, like the boat. */
  keepOff: (depth: number) => number
  /** Makes something ready to be drawn, and puts it in the picture. */
  add: (what: Object3D) => Promise<void>
}

/** Where a station stands in the scene when the boat is at its depth. */
export function placeOf(design: Design, drawn: number): { position: [x: number, y: number, z: number]; facing: number } {
  const { behind, up, aside, turn } = design.place
  const shot = shotAt(drawn)
  const azimuth = MathUtils.degToRad(shot.azimuth)
  const [x, z] = [Math.cos(azimuth), Math.sin(azimuth)]
  // Seen from below, as in shallow water, it has to be higher to stay clear of the boat.
  const height = up - behind * Math.tan(MathUtils.degToRad(shot.elevation))
  return {
    position: [aside * z - behind * x, Math.min(height, drawn - design.max.y - COVERED_BY), -aside * x - behind * z],
    facing: Math.atan2(x, z) + turn,
  }
}

/**
 * The one station that can be seen. It is built when the first book needs one,
 * and from then on it only changes its place and its picture.
 */
export function createStationInWater(design: Design, { water, breathe, keepOff, add }: Surroundings): StationInWater {
  let station: Promise<Station> | null = null
  let built: Station | null = null
  let wanted: BookStation | null = null
  let ready: { at: BookStation; print: Print } | null = null
  let here: BookStation | null = null
  let awake = 0
  let disposed = false

  const build = async (): Promise<Station> => {
    const next = await createStation(design, water, breathe)
    next.group.visible = false
    await add(next.group)
    built = next
    return next
  }

  const fetch = async (at: BookStation): Promise<void> => {
    const [print] = await Promise.all([printOf(at.title, at.cover), (station ??= build())])
    if (disposed || wanted !== at) {
      print.texture.dispose()
      return
    }
    ready = { at, print }
  }

  return {
    set(next) {
      if (JSON.stringify(next) === JSON.stringify(wanted)) return
      wanted = next
      ready?.print.texture.dispose()
      ready = null
      if (!next) return
      fetch(next).catch((error: unknown) => {
        if (!disposed) console.warn('The station could not be built.', error)
      })
    },
    view() {
      if (!wanted) return null
      const drawn = keepOff(wanted.depth)
      const { position: [x, y, z] } = placeOf(design, drawn)
      const { swing, elevation, halfWidth, rise } = design.view
      return { azimuth: shotAt(drawn).azimuth + swing, elevation, halfWidth, target: [x, y + rise, z] }
    },
    update(drawn, seconds, resting, still) {
      if (!built) return
      if (!here && ready) {
        here = ready.at
        built.setPrint(ready.print)
        ready = null
        awake = 0
      }
      if (!here) return
      const at = keepOff(here.depth)
      const near = 1 - smoothstep(CLEAR_WITHIN, LOST_BEYOND, Math.abs(drawn - at))
      if (here === wanted) awake = still ? 1 : clamp(awake + seconds / COMES_S, 0, 1)
      // A boat on its way leaves the station behind with its lights on.
      else if (resting || near === 0) awake = still || near === 0 ? 0 : clamp(awake - seconds / GOES_S, 0, 1)
      const { position: [x, y, z], facing } = placeOf(design, at)
      built.group.position.set(x, y + drawn - at, z)
      built.group.rotation.y = facing
      built.group.visible = near > 0 && awake > 0
      built.setShown(near, awake)
      if (here !== wanted && awake === 0) here = null
    },
    dispose() {
      disposed = true
      ready?.print.texture.dispose()
      built?.dispose()
    },
  }
}
