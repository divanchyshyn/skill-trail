import type { Mesh, PerspectiveCamera, Vector3 } from 'three'

export interface VisitView {
  camera: PerspectiveCamera
  /** What the camera looks at. */
  target: Vector3
  depth: number
  /** Metres that the boat has sunk since the visit began. The visitor stays in its own water. */
  lift: number
  /** 1, and down to 0 while the visitor is left behind. */
  shown: number
  /** Nothing should move. Coming and going is then only a fade. */
  still: boolean
}

/** Seen well, only close by, or gone for good. */
export type Presence = 'seen' | 'near' | 'gone'

/** One way of being in the water, for everybody who swims like that. */
export interface VisitorInWater<Who> {
  mesh: Mesh
  /** Starts a visit, which ends by itself. */
  begin(who: Who, view: VisitView): void
  update(view: VisitView, seconds: number): Presence
  dispose(): void
}
