import type { DiveEvents, MountedDive, Passer } from '../dive'

/** Stands in for the 3D scene. It remembers where it was sent and arrives when told to. */
export const fakeDive = {
  mountedAt: [] as number[],
  sails: [] as number[],
  places: [] as number[],
  active: false,
  passer: null as Passer | null,
  events: {} as DiveEvents,
  reset(): void {
    fakeDive.mountedAt = []
    fakeDive.sails = []
    fakeDive.places = []
    fakeDive.active = false
    fakeDive.passer = null
    fakeDive.events = {}
  },
  arrive(depth: number): void {
    fakeDive.events.onDepth?.(depth)
    fakeDive.events.onArrive?.(depth)
  },
}

export function mountDive(_host: HTMLElement, depth: number, events: DiveEvents = {}): MountedDive {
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
    setActive: (active) => {
      fakeDive.active = active
    },
    snapshot: () => 'data:image/webp;base64,AAAA',
    dispose: () => undefined,
  }
}
