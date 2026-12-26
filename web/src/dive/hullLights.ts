import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { BufferGeometry, IUniform, Object3D } from 'three'
import { Color, Matrix4 } from 'three'
import { box } from './assembly'
import type { Assembly } from './assembly'
import { cable, pipe } from './geometry'
import type { Point } from './geometry'
import { addLampBody, beamOf, lampGlass } from './lamps'
import type { Beam, Lamp } from './lamps'

/**
 * The lamps along the boat. Small ones on bent arms light up the boat itself,
 * the way a ship lights up its name, and more of them hang over the skid.
 * Floodlights to both sides and astern light up the water, and whoever swims
 * there.
 */

const SIDES = [1, -1] as const

/** On arms from the deck, over the side of the hull. Only starboard: port is its mirror image. */
const ARMS: readonly Point[] = [[-1.86, 1.06, 0.98], [-0.3, 1.16, 1.1], [0.74, 1.12, 1.06]]
/** In a row under the ballast tanks, over the batteries and the skid. */
const LOW: readonly Point[] = [[-1.5, -0.82, 1.08], [-0.45, -0.84, 1.1], [0.62, -0.82, 1.08]]
const ARM_LEANS: Point = [0, -1, -0.42]
const LOW_LEANS: Point = [0, -1, 0.3]

const mirrored = ([x, y, z]: Point, side: number): Point => [x, y, z * side]
const inPairs = (places: readonly Point[], leans: Point, size: number): Lamp[] =>
  SIDES.flatMap((side) => places.map((at): Lamp => ({ at: mirrored(at, side), towards: mirrored(leans, side), size })))

const SMALL: readonly Lamp[] = [...inPairs(ARMS, ARM_LEANS, 0.62), ...inPairs(LOW, LOW_LEANS, 0.5)]

const FLOODS: readonly Lamp[] = [
  ...SIDES.map((side): Lamp => ({ at: [-0.5, 1.02, side * 0.42], towards: [-0.12, -0.1, side], size: 0.62, panel: true })),
  { at: [-2.86, 0.72, 0], towards: [-1, 0.12, 0], size: 0.62, panel: true },
]

export function buildHullLights(shop: Assembly): void {
  for (const lamp of [...SMALL, ...FLOODS]) addLampBody(shop, { ...lamp, plain: true })
  for (const side of SIDES) {
    for (const [x, y, z] of ARMS) {
      shop.add('frame', pipe([[x, 0.6, side * 0.55], [x, y + 0.13, side * 0.6], [x, y + 0.13, side * z]], 0.018, 0.16, 6))
      shop.add('steel', box([0.09, 0.05, 0.09], [x, 0.76, side * 0.56], 0.012))
      shop.add('rubber', cable([[x + 0.03, 0.74, side * 0.56], [x + 0.035, 1.0, side * 0.62], [x + 0.03, y + 0.1, side * (z - 0.1)]], 0.007))
    }
    for (const [x, y, z] of LOW) shop.add('frame', box([0.05, 0.12, 0.05], [x, y + 0.07, side * (z + 0.02)], 0.01))
    shop.add('frame', box([0.05, 0.05, 0.12], [-0.5, 1.02, side * 0.34], 0.01))
  }
  shop.add('frame', pipe([[-2.8, 0.5, 0], [-2.8, 0.72, 0]], 0.02))
}

export const hullLightGlass = (): BufferGeometry => mergeGeometries([...SMALL, ...FLOODS].map(lampGlass))

/** Light in the water beside and behind the boat. */
export const floodBeams = (on: Object3D): readonly Beam[] => FLOODS.map((lamp) => beamOf(lamp, on, 1, 1.25))

export interface HullLightUniforms {
  [name: string]: IUniform
  /** From the scene to the boat's own frame. */
  uToBoat: IUniform<Matrix4>
  uHullLight: IUniform<Color>
}

export const createHullLightUniforms = (): HullLightUniforms => ({
  uToBoat: { value: new Matrix4() },
  uHullLight: { value: new Color(0, 0, 0) },
})

const vec3 = (point: Point): string => `vec3(${point.map((part) => part.toFixed(3)).join(', ')})`
const pool = (at: Point, leans: Point, power: number): string =>
  `hullLight += hullPool(${vec3(at)}, normalize(${vec3(leans)}), here, facing) * ${power.toFixed(2)};`

export const HULL_LIGHT_DECLARATIONS = /* glsl */ `
uniform mat4 uToBoat;
uniform vec3 uHullLight;
float hullPool(vec3 lamp, vec3 leans, vec3 here, vec3 facing) {
  vec3 line = here - lamp;
  float away = dot(line, line);
  vec3 towards = line * inversesqrt(away);
  return smoothstep(0.30, 0.94, dot(towards, leans)) * max(dot(facing, -towards), 0.0) / (0.09 + away);
}
`

/** The pools of light on the boat. Both sides are alike, so each point only asks the lamps on its own side. */
export const HULL_LIGHT_GLSL = /* glsl */ `{
  vec3 here = (uToBoat * vec4(vWorld, 1.0)).xyz;
  vec3 facing = mat3(uToBoat) * worldNormal;
  float side = here.z < 0.0 ? -1.0 : 1.0;
  here.z *= side;
  facing.z *= side;
  float hullLight = 0.0;
  ${ARMS.map((at) => pool(at, ARM_LEANS, 1)).join('\n  ')}
  ${LOW.map((at) => pool(at, LOW_LEANS, 0.9)).join('\n  ')}
  irradiance += uHullLight * hullLight * (0.35 + 0.65 * occlusion);
  radiance += uHullLight * hullLight * 0.12 * (0.35 + 0.65 * occlusion);
}`
