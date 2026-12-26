import { ShaderMaterial, Vector3 } from 'three'
import type { BufferGeometry, Color, Object3D } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { block, box } from './assembly'
import type { Assembly } from './assembly'
import { aim, boltCircle, skin, turned } from './geometry'
import type { Point } from './geometry'
import { WATER_GLSL } from './waterShader'
import type { WaterUniforms } from './waterShader'

/** A lamp somewhere on the boat or on one of its parts. */
export interface Lamp {
  at: Point
  towards: Point
  /** 1 is a round lamp of 19 cm. */
  size: number
  /** A flat floodlight, half as high as it is wide, instead of a round lamp. */
  panel?: boolean
  /** One of many, never seen from close by: made of far fewer triangles. */
  plain?: boolean
}

/** Light in the water in front of a lamp. */
export interface Beam {
  on: Object3D
  from: Vector3
  towards: Vector3
  /** Compared with the big lamps above the dome. */
  power: number
  /** Half the angle of the cone, in radians. */
  spread: number
  /** White when left out. */
  colour?: readonly [red: number, green: number, blue: number]
}

export function beamOf(lamp: Lamp, on: Object3D, power: number, spread: number): Beam {
  const towards = new Vector3(...lamp.towards).normalize()
  return { on, from: new Vector3(...lamp.at).addScaledVector(towards, 0.03), towards, power, spread }
}

export function addLampBody(shop: Assembly, { at, towards, size, panel, plain }: Lamp): void {
  if (panel) {
    const width = 0.2 * size
    const high = width * 0.62
    const count = plain ? 6 : 11
    const piece = plain ? block : box
    const fins = Array.from({ length: count }, (_, i) => piece([0.06, high * 1.9, 0.006], [-0.075, 0, (i / (count - 1) - 0.5) * width * 1.8], 0.002))
    shop.add('frame', aim(mergeGeometries(fins), at, towards))
    shop.add('frame', aim(box([0.05, high * 2, width * 2], [-0.025, 0, 0], 0.014), at, towards))
    shop.add('aluminium', aim(mergeGeometries([
      piece([0.018, 0.022, width * 2.06], [0.006, high, 0], 0.005),
      piece([0.018, 0.022, width * 2.06], [0.006, -high, 0], 0.005),
      piece([0.018, high * 2, 0.022], [0.006, 0, width], 0.005),
      piece([0.018, high * 2, 0.022], [0.006, 0, -width], 0.005),
    ]), at, towards))
    return
  }
  const r = 0.095 * size
  const fins: BufferGeometry[] = []
  const [count, apart, around] = plain ? [3, 0.045, 14] : [6, 0.019, 24]
  for (let i = 0; i < count; i += 1) {
    const x = -0.15 + i * apart
    fins.push(turned([[x, 0], [x, r * 0.94], [x + 0.007, r * 0.94], [x + 0.007, 0]], around))
  }
  shop.add('frame', aim(mergeGeometries(fins), at, towards))
  shop.add('frame', aim(turned([[-0.16, 0], [-0.16, r * 0.6], [-0.035, r * 0.6], [-0.035, r], [0.02, r]], around + 4), at, towards))
  shop.add('aluminium', aim(turned([[0.0, r * 1.04], [0.028, r * 1.06], [0.036, r * 1.02], [0.036, r * 0.9], [0.015, r * 0.86]], around + 8), at, towards))
  if (!plain) shop.add('steel', aim(boltCircle(6, r * 0.98, 0.037, 0.006), at, towards))
}

/** The glass, with coordinates across it for the pattern of light-emitting chips behind. */
export function lampGlass({ at, towards, size, panel }: Lamp): BufferGeometry {
  if (panel) {
    const width = 0.19 * size
    const glass = skin((u, v, out) => {
      out.set(0.008, (0.5 - v) * width * 1.24, (u - 0.5) * width * 2)
    }, 1, 1)
    const uv = glass.getAttribute('uv')
    // Keeps the corners inside the round falloff that the glass of a round lamp has.
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * 0.8, 0.5 + (uv.getY(i) - 0.5) * 0.4)
    return aim(glass, at, towards)
  }
  const glass = skin((u, v, out) => {
    const r = (1 - u) * 0.084 * size
    const angle = v * Math.PI * 2
    out.set(0.022 + u * 0.006, -Math.cos(angle) * r, Math.sin(angle) * r)
  }, 3, 24)
  const uv = glass.getAttribute('uv')
  for (let i = 0; i < uv.count; i += 1) {
    const r = 1 - uv.getX(i)
    const angle = uv.getY(i) * Math.PI * 2
    uv.setXY(i, 0.5 + 0.5 * r * Math.sin(angle), 0.5 - 0.5 * r * Math.cos(angle))
  }
  return aim(glass, at, towards)
}

const LAMP_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormalWorld;
uniform vec3 uLamp;
${WATER_GLSL}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  vec2 grid = fract((p + 1.0) * 2.5) - 0.5;
  float die = smoothstep(0.34, 0.18, max(abs(grid.x), abs(grid.y)));
  vec3 line = vWorld - cameraPosition;
  float dist = length(line);
  float facing = max(-dot(line / dist, normalize(vNormalWorld)), 0.0);
  vec3 unlit = vec3(0.10, 0.11, 0.09) + 0.35 * die * vec3(0.5, 0.42, 0.12);
  // Brightest when it points straight at the lens; the rim is soft so it does not turn jagged.
  float power = (0.10 + 1.3 * facing * facing) * mix(1.0, die, 0.35) * smoothstep(1.02, 0.55, r);
  vec3 colour = unlit * uAmbient + uLamp * power;
  gl_FragColor = vec4(throughWater(colour, line / dist, dist), 1.0);
}
`

export const PASS_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormalWorld;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormalWorld = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

export function lampMaterial(water: WaterUniforms, light: { value: Color }): ShaderMaterial {
  return new ShaderMaterial({ uniforms: { ...water, uLamp: light }, vertexShader: PASS_VERTEX, fragmentShader: LAMP_FRAGMENT })
}
