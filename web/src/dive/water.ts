/**
 * Depth to light. Everything the renderer needs to know about the water at a
 * given depth comes from here, as plain numbers, so it can be tested without a
 * GPU.
 *
 * Daylight follows Beer-Lambert: each colour fades exponentially, red first and
 * blue last. The camera then opens up as it gets darker, the way a real one
 * does. In truth it would be black below about 200 m. Here some blue always
 * stays, a little less for every metre, so that the boat and the life around it
 * can be seen all the way down.
 */

export type Rgb = readonly [red: number, green: number, blue: number]

export interface WaterOptics {
  /** Colour of the open water seen horizontally, after camera exposure. */
  ambient: Rgb
  /**
   * Daylight on a surface compared with the colour of the water behind it. Light
   * straight from above keeps more red than light that has crossed the water sideways.
   */
  fillTint: Rgb
  /** Share of light lost per metre between an object and the camera. */
  extinction: Rgb
  /** Direct sun on surfaces, 0 to 1. */
  sun: number
  /** Visible light shafts from the surface, 0 to 1. */
  shafts: number
  /** Camera gain applied to the lamps, 0 to 1. Lamps look weak in daylight. */
  lampGain: number
  /** Sensor noise, 0 to 1. */
  noise: number
}

/** Fraction of daylight lost per metre of depth, for clear northern sea water. */
const DAYLIGHT_LOSS: Rgb = [0.21, 0.044, 0.034]
/** The camera stops opening up here. */
const MAX_CAMERA_GAIN = 13
/** The blue that takes over from the daylight, and the share of it that is left at the very bottom. */
const DEEP_BLUE: Rgb = [0.007, 0.068, 0.148]
const LEAST_BLUE = 0.65

export const LAMP_DEPTH = 30

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function smoothstep(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Daylight left at a depth, per colour, where 1 is the light just below the surface. */
export function daylight(depth: number): Rgb {
  const metres = Math.max(0, depth)
  return [
    Math.exp(-DAYLIGHT_LOSS[0] * metres),
    Math.exp(-DAYLIGHT_LOSS[1] * metres),
    Math.exp(-DAYLIGHT_LOSS[2] * metres),
  ]
}

export function cameraGain(depth: number): number {
  return Math.min(MAX_CAMERA_GAIN, Math.pow(1 + Math.max(0, depth) / 40, 1.9))
}

export function waterAt(depth: number): WaterOptics {
  const metres = Math.max(0, depth)
  const light = daylight(metres)
  const gain = cameraGain(metres) * 0.21
  const blue = smoothstep(20, 130, metres) * (LEAST_BLUE + (1 - LEAST_BLUE) * Math.exp(-metres / 1400))
  // Clearer water in the deep: less plankton and silt than near the surface.
  const clarity = smoothstep(20, 300, metres)

  return {
    ambient: [
      light[0] * gain + DEEP_BLUE[0] * blue,
      light[1] * gain + DEEP_BLUE[1] * blue,
      light[2] * gain + DEEP_BLUE[2] * blue,
    ],
    fillTint: [Math.min(8, 2.2 * Math.exp(0.095 * metres)), 1.5, 1.22],
    extinction: [
      0.095 - 0.025 * clarity,
      0.047 - 0.012 * clarity,
      0.041 - 0.009 * clarity,
    ],
    sun: Math.exp(-metres / 24),
    shafts: Math.exp(-metres / 20) * (1 - smoothstep(60, 110, metres)),
    lampGain: 0.3 + 0.7 * smoothstep(20, 90, metres),
    noise: 0.25 + 0.75 * smoothstep(30, 250, metres),
  }
}

/** The lamps come on by themselves when daylight is no longer enough. */
export function lampsNeeded(depth: number): boolean {
  return depth >= LAMP_DEPTH
}
