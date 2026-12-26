import type { BoatFocus, BoatLook, BookStation, Company, DiveEvents, MountedDive, Passer } from '../dive'

/** Stands in for the 3D scene. It remembers where it was sent and arrives when told to. */
export const fakeDive = {
  mountedAt: [] as number[],
  sails: [] as number[],
  places: [] as number[],
  /** What the boat has worn, from the start. */
  looks: [] as BoatLook[],
  focus: null as BoatFocus | null,
  active: false,
  passer: null as Passer | null,
  company: null as Company | null,
  station: null as BookStation | null,
  events: {} as DiveEvents,
  reset(): void {
    fakeDive.mountedAt = []
    fakeDive.sails = []
    fakeDive.places = []
    fakeDive.looks = []
    fakeDive.focus = null
    fakeDive.active = false
    fakeDive.passer = null
    fakeDive.company = null
    fakeDive.station = null
    fakeDive.events = {}
  },
  arrive(depth: number): void {
    fakeDive.events.onDepth?.(depth)
    fakeDive.events.onArrive?.(depth)
  },
}

export function mountDive(_host: HTMLElement, depth: number, events: DiveEvents = {}, look?: BoatLook): MountedDive {
  if (look) fakeDive.looks.push(look)
  fakeDive.mountedAt.push(depth)
  fakeDive.events = events
  return {
    sailTo: (next) => void fakeDive.sails.push(next),
    placeAt: (next) => {
      fakeDive.places.push(next)
      events.onDepth?.(next)
    },
    setPasser: (passer) => {
      fakeDive.passer = passer
    },
    setCompany: (company) => {
      fakeDive.company = company
    },
    setStation: (station) => {
      fakeDive.station = station
    },
    setActive: (active) => {
      fakeDive.active = active
    },
    setLook: async (next) => void fakeDive.looks.push(next),
    setFocus: (focus) => {
      fakeDive.focus = focus
    },
    // Names what the boat wears, so that a test can tell an old picture from a new one.
    snapshot: () => `data:image/webp;base64,${btoa(JSON.stringify(fakeDive.looks.at(-1)?.parts ?? []))}`,
    dispose: () => undefined,
  }
}
