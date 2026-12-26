import type { BoatLook, DiveEvents, MountedDive } from '../dive'

/** Stands in for the 3D scene. It remembers where it was sent and arrives when told to. */
export const fakeDive = {
  mountedAt: [] as number[],
  sails: [] as number[],
  places: [] as number[],
  /** What the boat has worn, from the start. */
  looks: [] as BoatLook[],
  focus: null as Parameters<MountedDive['setFocus']>[0],
  active: false,
  events: {} as DiveEvents,
  reset(): void {
    fakeDive.mountedAt = []
    fakeDive.sails = []
    fakeDive.places = []
    fakeDive.looks = []
    fakeDive.focus = null
    fakeDive.active = false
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
    setActive: (active) => {
      fakeDive.active = active
    },
    setLook: async (next) => void fakeDive.looks.push(next),
    setFocus: (focus) => {
      fakeDive.focus = focus
    },
    snapshot: () => 'data:image/webp;base64,AAAA',
    dispose: () => undefined,
  }
}
