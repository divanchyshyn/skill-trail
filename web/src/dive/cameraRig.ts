import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { clamp, smoothstep } from './water'

/** Where the filming vehicle sits. Angles in degrees, seen from the bow: 0 is straight ahead, 90 is off the starboard side. */
export interface Shot {
  azimuth: number
  elevation: number
  /** Half the width, in metres, that has to fit across the picture. */
  halfWidth: number
}

const SHALLOW: Shot = { azimuth: 42, elevation: -12, halfWidth: 2.35 }
const TWILIGHT: Shot = { azimuth: 52, elevation: 1, halfWidth: 2.75 }
const DEEP: Shot = { azimuth: 33, elevation: 9, halfWidth: 2.35 }

function blend(a: Shot, b: Shot, t: number): Shot {
  return {
    azimuth: MathUtils.lerp(a.azimuth, b.azimuth, t),
    elevation: MathUtils.lerp(a.elevation, b.elevation, t),
    halfWidth: MathUtils.lerp(a.halfWidth, b.halfWidth, t),
  }
}

/** From below against the light, to level in the twilight, to slightly above the lit seabed. */
export function shotAt(depth: number): Shot {
  return blend(blend(SHALLOW, TWILIGHT, smoothstep(20, 85, depth)), DEEP, smoothstep(180, 590, depth))
}

export function fieldOfView(aspect: number): number {
  return aspect < 1 ? 60 : 44
}

export function distanceFor(halfWidth: number, aspect: number): number {
  const halfHeight = Math.tan(MathUtils.degToRad(fieldOfView(aspect) / 2))
  // On a wide screen the height is the limit instead of the width.
  return clamp(halfWidth / (halfHeight * Math.min(aspect, 0.98)), 5.2, 12)
}

const LIMIT = { up: 48, down: -32 }
/** The camera stays this far under the waves, or it would look at them from above. */
const UNDER_WAVES = 1.2

/** The steepest angle, in degrees, that keeps the camera below the surface. */
export function highestAngle(depth: number, distance: number, targetHeight = 0): number {
  const room = clamp((depth - UNDER_WAVES - targetHeight) / distance, -1, 1)
  return Math.min(LIMIT.up, MathUtils.radToDeg(Math.asin(room)))
}

/** Camera on a slow, heavy vehicle. The viewer can swing it around the boat and move it closer. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(60, 1, 0.15, 90)
  readonly target = new Vector3()
  private swing = { x: 0, y: 0 }
  private wanted = { x: 0, y: 0 }
  private zoom = 1
  private wantedZoom = 1
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private pinch = 0
  private readonly stop: () => void

  constructor(surface: HTMLElement) {
    const down = (event: PointerEvent): void => {
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      surface.setPointerCapture(event.pointerId)
      this.pinch = 0
    }
    const move = (event: PointerEvent): void => {
      const last = this.pointers.get(event.pointerId)
      if (!last) return
      if (this.pointers.size === 1) {
        this.wanted.x += (event.clientX - last.x) * 0.32
        this.wanted.y = clamp(this.wanted.y + (event.clientY - last.y) * 0.2, -60, 60)
      }
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()]
        const span = Math.hypot(a.x - b.x, a.y - b.y)
        if (this.pinch > 0 && span > 0) this.scale(this.pinch / span)
        this.pinch = span
      }
    }
    const up = (event: PointerEvent): void => {
      this.pointers.delete(event.pointerId)
      this.pinch = 0
    }
    const wheel = (event: WheelEvent): void => {
      event.preventDefault()
      this.scale(Math.exp(event.deltaY * 0.001))
    }
    surface.addEventListener('pointerdown', down)
    surface.addEventListener('pointermove', move)
    surface.addEventListener('pointerup', up)
    surface.addEventListener('pointercancel', up)
    surface.addEventListener('wheel', wheel, { passive: false })
    this.stop = () => {
      surface.removeEventListener('pointerdown', down)
      surface.removeEventListener('pointermove', move)
      surface.removeEventListener('pointerup', up)
      surface.removeEventListener('pointercancel', up)
      surface.removeEventListener('wheel', wheel)
    }
  }

  private scale(factor: number): void {
    this.wantedZoom = clamp(this.wantedZoom * factor, 0.55, 1.45)
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect
    this.camera.fov = fieldOfView(aspect)
    this.camera.updateProjectionMatrix()
  }

  update(depth: number, seconds: number, time: number, sway: number): void {
    const follow = 1 - Math.exp(-seconds * 5)
    this.swing.x += (this.wanted.x - this.swing.x) * follow
    this.swing.y += (this.wanted.y - this.swing.y) * follow
    this.zoom += (this.wantedZoom - this.zoom) * follow

    const shot = shotAt(depth)
    const aspect = this.camera.aspect
    const drift = (a: number, b: number): number => (Math.sin(time * a) * 0.6 + Math.sin(time * b + 1.7) * 0.4) * sway
    const azimuth = MathUtils.degToRad(shot.azimuth + this.swing.x + drift(0.11, 0.23) * 3)
    const distance = distanceFor(shot.halfWidth, aspect) * this.zoom
    this.target.set(0.35, aspect < 1 ? -0.35 : -0.45, 0)
    const wantedElevation = shot.elevation + this.swing.y + drift(0.17, 0.31) * 1.2
    const elevation = MathUtils.degToRad(clamp(wantedElevation, LIMIT.down, highestAngle(depth, distance, this.target.y)))

    this.camera.position.set(
      this.target.x + Math.cos(elevation) * Math.cos(azimuth) * distance,
      this.target.y + Math.sin(elevation) * distance,
      this.target.z + Math.cos(elevation) * Math.sin(azimuth) * distance,
    )
    this.camera.up.set(drift(0.19, 0.41) * 0.012, 1, 0).normalize()
    this.camera.lookAt(this.target)
    this.camera.updateMatrixWorld()
  }

  dispose(): void {
    this.stop()
  }
}
