import './dive.css'
import type { Company } from './company'
import { createDive } from './scene'
import { isPart } from './parts'
import type { Passer } from './passer'
import type { Dive } from './scene'
import type { BookStation } from './stationInWater'

export type { BookStation, Company, Passer }

export interface DiveEvents {
  /** The first picture is on the screen. */
  onReady?(): void
  onDepth?(depth: number): void
  onArrive?(depth: number): void
  /** The animal with this id comes into the picture, or null when it has left. */
  onPass?(id: string | null): void
  /** Those of the company that can be seen now, each time that changes. */
  onCompany?(ids: readonly string[]): void
  /** There is no 3D picture, or no longer one. Show something plain instead. */
  onFailure?(): void
}

/** What the boat wears, as the server knows it. Parts that this version cannot draw are left out. */
export interface BoatLook {
  parts: readonly string[]
  name: string | null
}

export interface BoatFocus {
  /** A part, 'name' for the name on the hull, 'station' for the station, or null for the whole boat. */
  on: string | null
  /** How far up the picture the boat moves, as a share of its height. */
  lift: number
}

export interface MountedDive {
  sailTo(depth: number): void
  placeAt(depth: number): void
  /** Who swims by from time to time, or nobody. */
  setPasser(passer: Passer | null): void
  /** Who stays around the boat at this depth. */
  setCompany(company: Company): void
  /** The research station at this depth, or none. */
  setStation(station: BookStation | null): void
  setActive(active: boolean): void
  /** Changes parts, paint and name. Resolves when the boat looks like that, or when there is no picture. */
  setLook(look: BoatLook): Promise<void>
  /** Turns the camera. Null goes back to the usual view. */
  setFocus(focus: BoatFocus | null): void
  /** The current picture as a small image, or null when there is none. */
  snapshot(width: number): string | null
  dispose(): void
}

const known = ({ parts, name }: BoatLook) => ({ parts: parts.filter(isPart), name })

/**
 * Puts the 3D picture into an element that has a size, with the boat at this
 * depth. Everything asked of it before the picture is ready happens once it is.
 */
export function mountDive(host: HTMLElement, depth: number, events: DiveEvents = {}, look?: BoatLook): MountedDive {
  const root = document.createElement('div')
  root.className = 'dive'
  host.append(root)

  const wanted = new AbortController()
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const onMotion = (): void => dive?.setReducedMotion(motion.matches)
  motion.addEventListener('change', onMotion)

  let dive: Dive | null = null
  let active = true
  const waiting: ((dive: Dive) => void)[] = []
  const ask = (request: (dive: Dive) => void): void => {
    if (dive) request(dive)
    else waiting.push(request)
  }

  const clear = (): void => {
    wanted.abort()
    motion.removeEventListener('change', onMotion)
    dive?.dispose()
    dive = null
    root.remove()
  }
  const fail = (): void => {
    if (wanted.signal.aborted) return
    clear()
    events.onFailure?.()
  }

  createDive(
    root,
    {
      depth,
      look: look && known(look),
      reducedMotion: motion.matches,
      onDepth: (next) => events.onDepth?.(next),
      onArrive: (next) => events.onArrive?.(next),
      onPass: (id) => events.onPass?.(id),
      onCompany: (ids) => events.onCompany?.(ids),
      onFailure: fail,
    },
    wanted.signal,
  ).then(
    (built) => {
      if (wanted.signal.aborted) {
        built.dispose()
        return
      }
      dive = built
      dive.setActive(active)
      root.classList.add('dive-ready')
      events.onReady?.()
      waiting.splice(0).forEach((request) => request(built))
    },
    (error: unknown) => {
      if (wanted.signal.aborted) return
      console.warn('The 3D picture could not start.', error)
      fail()
    },
  )

  return {
    sailTo: (next) => ask((ready) => ready.sailTo(next)),
    placeAt: (next) => ask((ready) => ready.placeAt(next)),
    setPasser: (next) => ask((ready) => ready.setPasser(next)),
    setCompany: (next) => ask((ready) => ready.setCompany(next)),
    setStation: (next) => ask((ready) => ready.setStation(next)),
    setActive(next) {
      active = next
      dive?.setActive(next)
    },
    setLook: (look) =>
      new Promise((resolve) => {
        const change = (ready: Dive): void => {
          ready.setLook(known(look)).then(resolve, (error: unknown) => {
            if (!wanted.signal.aborted) console.warn('The boat could not be changed.', error)
            resolve()
          })
        }
        if (wanted.signal.aborted) resolve()
        else {
          wanted.signal.addEventListener('abort', () => resolve())
          ask(change)
        }
      }),
    setFocus: (focus) =>
      ask((ready) => {
        const on = focus?.on ?? null
        const place = on === 'name' || on === 'station' || (on !== null && isPart(on)) ? on : null
        ready.setFocus(focus && { on: place, lift: focus.lift })
      }),
    snapshot: (width) => dive?.snapshot(width) ?? null,
    dispose: clear,
  }
}
