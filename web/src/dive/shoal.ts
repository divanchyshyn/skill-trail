import {
  BufferAttribute,
  BufferGeometry,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  MathUtils,
  Mesh,
  DoubleSide,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import type { IUniform, PerspectiveCamera } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { skin } from './geometry'
import { randomFrom } from './textures'
import { clamp, smoothstep } from './water'
import { LAMP_GLSL, WATER_GLSL } from './waterShader'
import type { LampUniforms, WaterUniforms } from './waterShader'

/** Small animals that keep together and circle the boat, drawn to its lights. */
export interface Shoal {
  id: string
  body: 'fish' | 'krill' | 'snailfish'
  /** From nose to tail, in metres. */
  length: number
  /** The height of the body as a share of its length. */
  tall: number
  /** How many swim together. */
  count: number
  /** Metres a second. */
  speed: number
  /** How far apart they swim, in metres. */
  apart: number
  back: string
  side: string
  /** How much the sides shine like a mirror, 0 to 1. */
  silver: number
  /** So small that they are only seen between the camera and the boat. */
  tiny?: boolean
  /** Dark bars over the back, as on a mackerel, or small lights of their own along the belly. */
  marks?: 'bars' | 'lights'
}

const MOST = 130
/** Fade of a school that comes out of the dark or stays behind, in seconds. */
const COMES_S = 2.5
const GOES_S = 1.2
/** Metres above or below the boat where a school is left behind. */
const LEFT_BEHIND = 7

interface Way {
  /** Half the width of the lap, across the picture and towards the camera. */
  across: number
  towards: number
  /** How far in front of the boat its middle is. */
  middle: number
  height: number
  /** How much higher the far side is than the middle, and the near side lower. */
  swing: number
}

/** A lap around the boat, or a small one in front of it. The camera is this many metres away. */
export function wayOf({ tiny }: Pick<Shoal, 'tiny'>, away: number): Way {
  return tiny
    ? { across: 0.24 * away, towards: 0.15 * away, middle: 0.56 * away, height: 0.25, swing: 0.55 }
    : { across: 3.7, towards: 5.6, middle: 0, height: 0.7, swing: 1.6 }
}

/** How long a lap is, in metres. */
const lapOf = ({ across, towards }: Way): number => Math.PI * (across + towards)

const VERTEX = /* glsl */ `
attribute vec4 mate;
attribute vec3 tone;
uniform float uSwum;
uniform float uLength;
uniform float uApart;
uniform float uBeat;
uniform float uLift;
uniform vec2 uHeading;
uniform vec4 uWay;
uniform vec2 uLap;
varying vec3 vWorld;
varying vec3 vNormalWorld;
varying vec3 vBody;
varying vec3 vTone;
varying vec3 vLamps;
varying float vMate;
${WATER_GLSL}
${LAMP_GLSL}
vec3 way(float at) {
  float a = at * uLap.x;
  // Uneven, so that no two laps look the same.
  float wide = 1.0 + 0.12 * sin(a * 0.37 + 1.0);
  vec2 flatWay = vec2(cos(a) * uWay.x, sin(a) * uWay.y) * wide + vec2(0.0, uLap.y);
  // Higher on the far side than on the near one.
  float high = uWay.z - uWay.w * (sin(a) + 0.2 * sin(a * 1.63));
  return vec3(flatWay.x * uHeading.y + flatWay.y * uHeading.x, high, -flatWay.x * uHeading.x + flatWay.y * uHeading.y);
}
void main() {
  float at = uSwum - mate.x;
  vec3 here = way(at);
  vec3 ahead = normalize(way(at + 0.35) - here);
  vec3 aside = normalize(cross(ahead, vec3(0.0, 1.0, 0.0)));
  vec3 above = cross(aside, ahead);
  // They close up and spread out again.
  float loose = uApart * (0.8 + 0.3 * sin(uTime * 0.23 + mate.x * 0.4));
  vec2 place = mate.yz * loose + 0.10 * uApart * vec2(sin(uTime * 0.7 + mate.w * 40.0), cos(uTime * 0.53 + mate.w * 70.0));
  float size = uLength * (0.82 + 0.36 * fract(mate.w * 7.31));

  // The back half does the work.
  float back = 0.5 - position.x;
  float phase = uTime * uBeat * (0.9 + 0.2 * mate.w) + mate.w * 40.0;
  float swing = 0.13 * back * back * sin(phase - back * 3.2);
  float turned = 0.13 * (2.0 * back * sin(phase - back * 3.2) - 3.2 * back * back * cos(phase - back * 3.2));
  vec3 body = vec3(position.xy, position.z + swing);
  vec3 n = normalize(vec3(normal.x + turned * normal.z, normal.yz));

  vec3 world = here + aside * place.x + above * place.y + (ahead * body.x + above * body.y + aside * body.z) * size;
  world.y += uLift;
  vWorld = world;
  vNormalWorld = normalize(ahead * n.x + above * n.y + aside * n.z);
  vBody = position;
  vTone = tone;
  vMate = mate.w;

  vLamps = vec3(0.0);
  for (int i = 0; i < LAMP_COUNT; i++) {
    vec3 line = world - uLampPosition[i];
    float d = length(line);
    vec3 towards = line / d;
    float facing = 0.25 + 0.75 * max(dot(vNormalWorld, -towards), 0.0);
    vLamps += uLampColour[i] * lampCone(i, towards) * facing * exp(-uExtinction * d) / (d * d + 0.6);
  }
  // A camera turns down for whatever swims right into a lamp.
  vLamps /= 1.0 + 0.8 * vLamps.g;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`

const FRAGMENT = /* glsl */ `
uniform vec3 uBack;
uniform vec3 uSide;
uniform float uSilver;
uniform float uTall;
uniform vec3 uFillTint;
uniform float uBars;
uniform float uLights;
uniform float uShown;
uniform float uFlood;
varying vec3 vWorld;
varying vec3 vNormalWorld;
varying vec3 vBody;
varying vec3 vTone;
varying vec3 vLamps;
varying float vMate;
${WATER_GLSL}
void main() {
  vec3 sight = vWorld - cameraPosition;
  float away = length(sight);
  vec3 view = sight / away;
  vec3 n = normalize(vNormalWorld);
  if (dot(n, view) > 0.0) n = -n;

  // Height on the body: 1 on the back, -1 under the belly.
  float high = clamp(vBody.y / (0.5 * uTall), -1.0, 1.0);
  float wavy = 0.10 * sin(vBody.x * 70.0 + 3.0 * sin(vBody.x * 23.0 + vMate * 6.0));
  float back = smoothstep(0.12, 0.42, high + uBars * wavy);
  float bars = uBars * back * smoothstep(-0.1, 0.35, sin(vBody.x * 62.0 + 5.0 * high + vMate * 5.0));
  vec3 skin = mix(uSide, uBack, back) * (1.0 - 0.6 * bars);
  skin = mix(skin, mix(uBack, uSide, 0.25), vTone.x);

  vec3 light = waterRadiance(n * 0.8) * uFillTint + vLamps;
  float facing = max(dot(n, -view), 0.0);
  light += uFlood * vec3(0.85, 1.0, 1.05) * (0.25 + 0.75 * facing);
  vec3 colour = skin * light;
  // Silver sides are mirrors: they show the water around them, and flash when they turn to a lamp.
  float mirror = uSilver * (1.0 - back) * (1.0 - vTone.x);
  colour += mirror * (0.6 * waterRadiance(reflect(view, n)) + 0.3 * (vLamps + uFlood) * pow(facing, 4.0));
  // The eye: a dark pupil in a bright ring.
  colour = mix(colour, mix(vec3(0.5) * light, vec3(0.0), smoothstep(0.45, 0.6, vTone.y)), step(0.05, vTone.y));

  if (uLights > 0.5) {
    // Rows of small lights, brighter and weaker from one animal to the next.
    vec2 row = vec2(fract(vBody.x * 13.0) - 0.5, (high + 0.62) * 2.2);
    float dot1 = smoothstep(0.30, 0.10, length(row)) * step(-0.36, vBody.x) * step(vBody.x, 0.34) * (1.0 - vTone.x);
    float pulse = 0.55 + 0.45 * sin(uTime * (0.8 + vMate) + vMate * 50.0);
    colour += vec3(0.10, 0.55, 1.0) * dot1 * pulse * 1.6;
  }
  gl_FragColor = vec4(mix(waterRadiance(view), throughWater(colour, view, away), uShown), 1.0);
}
`

const tones = (geometry: BufferGeometry, read: (index: number) => readonly [fin: number, eye: number, free: number]): BufferGeometry => {
  const count = geometry.getAttribute('position').count
  const values = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 1) values.set(read(i), i * 3)
  geometry.setAttribute('tone', new BufferAttribute(values, 3))
  geometry.deleteAttribute('uv')
  return geometry
}

/** A flat fin through these corners, standing upright in the middle of the body. */
function fin(...corners: (readonly [x: number, y: number, z?: number])[]): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners.flatMap(([x, y, z = 0]) => [x, y, z])), 3))
  geometry.setIndex(corners.slice(2).flatMap((_, i) => [0, i + 1, i + 2]))
  const flat = new Float32Array(corners.length * 3)
  for (let i = 0; i < corners.length; i += 1) flat[i * 3 + 2] = 1
  geometry.setAttribute('normal', new BufferAttribute(flat, 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(corners.length * 2), 2))
  return tones(geometry, () => [1, 0, 0])
}

/** A small ball on each side of the head. `tone` counts from its rim to the pupil. */
function eyes(x: number, y: number, z: number, radius: number): BufferGeometry[] {
  return [1, -1].map((side) => {
    const eye = skin((u, v, out) => {
      const [r, angle] = [(1 - u) * radius, v * Math.PI * 2 * side]
      out.set(x + Math.cos(angle) * r, y + Math.sin(angle) * r, side * (z + 0.35 * radius * Math.sin((u * Math.PI) / 2)))
    }, 2, 8)
    const uv = eye.getAttribute('uv')
    return tones(eye, (i) => [0, 0.1 + 0.9 * uv.getX(i), 0])
  })
}

/** Nose at x = 0.5, end of the tail at -0.5. */
export function bodyOf({ body, tall }: Pick<Shoal, 'body' | 'tall'>): BufferGeometry {
  if (body === 'krill') return krill(tall)
  const isRound = body === 'snailfish'
  // Half the height along the body, from the nose to the root of the tail.
  const height = (t: number): number =>
    isRound
      ? 0.5 * tall * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, t * 1.02), 0.42)), 0.8) + 0.012 * (1 - t)
      : 0.5 * tall * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.85) + 0.018 * smoothstep(0, 0.1, t)
  const end = isRound ? -0.47 : -0.36
  const trunk = tones(skin((u, v, out) => {
    // Closer together at the nose, where the shape is roundest.
    const t = (1 - u) * (1 - u)
    const x = 0.5 - (0.5 - end) * t
    const half = Math.max(0.0005, height(t))
    const angle = v * Math.PI * 2
    out.set(x, -Math.cos(angle) * half, Math.sin(angle) * half * (isRound ? 0.85 : 0.52))
  }, 12, 10), () => [0, 0, 0])
  const h = tall * 0.5
  if (isRound) {
    return mergeGeometries([
      trunk,
      fin([0.16, h * 0.8], [-0.1, h * 0.95], [-0.5, 0.02], [-0.3, h * 0.2]),
      fin([0.05, -h * 0.7], [-0.1, -h * 0.8], [-0.5, -0.02], [-0.3, -h * 0.2]),
      ...[1, -1].map((side) => fin([0.28, -h * 0.2, side * h * 0.7], [0.16, h * 0.1, side * h * 1.7], [0.04, -h * 0.5, side * h * 1.5], [0.14, -h * 0.6, side * h * 0.7])),
      ...eyes(0.42, h * 0.3, height(0.08) * 0.8, 0.012),
    ])
  }
  return mergeGeometries([
    trunk,
    // A forked tail, two fins on the back and one below.
    fin([-0.35, 0], [-0.4, h * 0.5], [-0.5, h * 1.15], [-0.445, h * 0.1], [-0.445, -h * 0.1], [-0.5, -h * 1.15], [-0.4, -h * 0.5]),
    fin([0.12, h * 0.9], [0.05, h * 1.5], [-0.04, h * 0.86]),
    fin([-0.12, h * 0.7], [-0.15, h * 1.05], [-0.27, h * 0.36]),
    fin([-0.1, -h * 0.74], [-0.14, -h * 1.08], [-0.26, -h * 0.4]),
    ...[1, -1].map((side) => fin([0.24, -h * 0.35, side * h * 0.4], [0.14, -h * 0.75, side * h * 0.9], [0.12, -h * 0.5, side * h * 0.62])),
    ...eyes(0.405, h * 0.18, height(0.1) * 0.5, 0.024),
  ])
}

/** A curved shell in rings, long feelers in front and a fringe of swimming legs below. */
function krill(tall: number): BufferGeometry {
  const spine = (t: number): number => 0.05 - 0.34 * tall * Math.pow(t, 1.8) * 2
  const half = (t: number): number => {
    const ring = t > 0.36 ? 0.9 + 0.1 * Math.abs(Math.sin((t - 0.36) * Math.PI * 9)) : 1
    return 0.5 * tall * (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.62))) * (1 - 0.62 * smoothstep(0.35, 1, t)) * ring * smoothstep(-0.02, 0.08, t)
  }
  const trunk = tones(skin((u, v, out) => {
    const t = 1 - u
    const angle = v * Math.PI * 2
    const r = Math.max(0.0005, half(t))
    out.set(0.3 - 0.68 * t, spine(t) - Math.cos(angle) * r, Math.sin(angle) * r * 0.7)
  }, 18, 8), () => [0, 0, 0])
  const h = tall * 0.5
  const legs = Array.from({ length: 11 }, (_, i) => {
    const t = 0.12 + i * 0.066
    const x = 0.3 - 0.68 * t
    const y = spine(t) - half(t) * 0.8
    const long = h * (i < 6 ? 1.15 : 0.7)
    return [1, -1].map((side) => fin([x + 0.012, y, side * h * 0.25], [x - 0.012, y, side * h * 0.25], [x - 0.05, y - long, side * h * 0.45]))
  }).flat()
  const feelers = [1, -1].flatMap((side) => [
    fin([0.29, 0.05, side * 0.01], [0.29, 0.06, side * 0.01], [0.5, 0.12, side * 0.07]),
    fin([0.29, 0.03, side * 0.01], [0.29, 0.04, side * 0.01], [0.46, -0.03, side * 0.1]),
  ])
  const y = spine(1)
  return mergeGeometries([
    trunk,
    fin([-0.36, y + 0.02], [-0.5, y + 0.05, 0.05], [-0.5, y - 0.03, 0], [-0.36, y - 0.02]),
    fin([-0.36, y + 0.02], [-0.5, y + 0.05, -0.05], [-0.5, y - 0.03, 0], [-0.36, y - 0.02]),
    ...legs,
    ...feelers,
    ...eyes(0.27, 0.05 + h * 0.25, h * 0.42, 0.028),
  ])
}

export interface ShoalView {
  camera: PerspectiveCamera
  /** Where the camera stands, seen from the boat, in radians around the upright axis. */
  bearing: number
  /** How far from the boat it is, in metres. */
  away: number
  depth: number
  resting: boolean
  /** Nothing should move. */
  still: boolean
}

export interface ShoalInWater {
  mesh: Mesh
  /** The school to see from here on, or null. */
  set(shoal: Shoal | null): void
  /** Returns the id of the school while it can be seen. */
  update(view: ShoalView, seconds: number): string | null
  dispose(): void
}

export function createShoal(water: WaterUniforms, lamps: LampUniforms, flood: IUniform<number>): ShoalInWater {
  const random = randomFrom(613)
  // How far behind the first one, how far aside and above as shares of the distance between them, and a number of its own.
  const mates = new Float32Array(MOST * 4)
  for (let i = 0; i < MOST; i += 1) {
    const angle = random() * Math.PI * 2
    const out = Math.sqrt(random())
    mates.set([random() + random(), Math.cos(angle) * out, Math.sin(angle) * out * 0.7, random()], i * 4)
  }
  const mate = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4)
  const uniforms = {
    ...water,
    ...lamps,
    uSwum: { value: 0 },
    uLength: { value: 0.3 },
    uApart: { value: 1 },
    uBeat: { value: 6 },
    uLift: { value: 0 },
    uHeading: { value: new Vector2(0, 1) },
    uWay: { value: new Vector4() },
    uLap: { value: new Vector2() },
    uBack: { value: new Color() },
    uSide: { value: new Color() },
    uSilver: { value: 0 },
    uTall: { value: 0.2 },
    uBars: { value: 0 },
    uLights: { value: 0 },
    uShown: { value: 0 },
    uFlood: flood,
  } satisfies Record<string, IUniform>
  const material = new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: DoubleSide })
  const empty = new InstancedBufferGeometry()
  const mesh = new Mesh<BufferGeometry, ShaderMaterial>(empty, material)
  mesh.frustumCulled = false
  mesh.visible = false

  let next: Shoal | null = null
  let now: Shoal | null = null
  let depthAtStart = 0
  let shown = 0
  /** How far the last one swims behind the first. */
  let train = 0
  let way = wayOf({}, 9)
  const at = new Vector3()

  const dress = (shoal: Shoal): void => {
    const body = bodyOf(shoal)
    const geometry = new InstancedBufferGeometry()
    geometry.index = body.index
    for (const name of ['position', 'normal', 'tone']) geometry.setAttribute(name, body.getAttribute(name))
    const count = Math.min(MOST, shoal.count)
    // As long as it takes for that many to keep their distance.
    train = clamp(count * 0.085, 1.6, 0.36 * lapOf(way))
    for (let i = 0; i < count; i += 1) {
      mate.setXYZW(i, mates[i * 4] * 0.5 * train, mates[i * 4 + 1], mates[i * 4 + 2], mates[i * 4 + 3])
    }
    mate.needsUpdate = true
    geometry.setAttribute('mate', mate)
    geometry.instanceCount = count
    mesh.geometry.dispose()
    mesh.geometry = geometry
    uniforms.uLength.value = shoal.length
    uniforms.uApart.value = shoal.apart
    uniforms.uBeat.value = clamp((4.6 * shoal.speed) / shoal.length, 3, 16)
    uniforms.uBack.value.set(shoal.back)
    uniforms.uSide.value.set(shoal.side)
    uniforms.uSilver.value = shoal.silver
    uniforms.uTall.value = shoal.tall
    uniforms.uBars.value = shoal.marks === 'bars' ? 1 : 0
    uniforms.uLights.value = shoal.marks === 'lights' ? 1 : 0
  }

  /** The middle of the school, worked out like in the shader. */
  const place = (): Vector3 => {
    const a = ((uniforms.uSwum.value - 0.4 * train) * 2 * Math.PI) / lapOf(way)
    const wide = 1 + 0.12 * Math.sin(a * 0.37 + 1)
    const [x, z] = [Math.cos(a) * way.across * wide, Math.sin(a) * way.towards * wide + way.middle]
    const { x: sine, y: cosine } = uniforms.uHeading.value
    return at.set(x * cosine + z * sine, way.height - way.swing * Math.sin(a) + uniforms.uLift.value, -x * sine + z * cosine)
  }

  return {
    mesh,
    set(shoal) {
      next = shoal
    },
    update({ camera, bearing, away, depth, resting, still }, seconds) {
      const leaves = now !== null && (now !== next || Math.abs(depth - depthAtStart) > LEFT_BEHIND)
      if (now && leaves) {
        shown = still ? 0 : Math.max(0, shown - seconds / GOES_S)
        if (shown === 0) now = null
      }
      if (!now && next && (resting || still)) {
        now = next
        way = wayOf(now, away)
        dress(now)
        uniforms.uWay.value.set(way.across, way.towards, way.height, way.swing)
        uniforms.uLap.value.set((2 * Math.PI) / lapOf(way), way.middle)
        depthAtStart = depth
        uniforms.uHeading.value.set(Math.sin(bearing), Math.cos(bearing))
        // It comes from behind the boat, at one edge of the picture.
        uniforms.uSwum.value = lapOf(way) * (still ? 0.84 : 0.66)
      } else if (now && !leaves) {
        shown = still ? 1 : Math.min(1, shown + seconds / COMES_S)
      }
      mesh.visible = now !== null && shown > 0
      if (!now) return null
      if (!still) uniforms.uSwum.value = (uniforms.uSwum.value + seconds * now.speed) % (lapOf(way) * 100)
      uniforms.uLift.value = depth - depthAtStart
      uniforms.uShown.value = smoothstep(0, 1, shown)
      const { x, y, z } = place().project(camera)
      const inView = shown > 0.4 && Math.abs(x) < 1.15 && Math.abs(y) < 1.1 && z < 1
      return inView ? now.id : null
    },
    dispose() {
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}

/** The direction to the camera from the boat, for the way a school takes. */
export const bearingTo = (camera: PerspectiveCamera, target: Vector3): number =>
  MathUtils.euclideanModulo(Math.atan2(camera.position.x - target.x, camera.position.z - target.z), Math.PI * 2)
