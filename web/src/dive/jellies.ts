import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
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

/** Jellies that drift around the boat and stream past it when it sinks. */
export interface Jelly {
  id: string
  form: JellyForm
  /** Across the bell, in metres. */
  across: number
  /** How many can be seen at once. */
  count: number
}

export type JellyForm = 'moon' | 'mane' | 'comb' | 'crown' | 'atolla'

/** Everything is measured in half the width of the bell. The bell opens at a height of 0. */
interface Build {
  /** From the top, around the edge and up again on the inside. */
  bell: readonly (readonly [radius: number, height: number])[]
  /** How much narrower it is from front to back. */
  flat?: number
  tentacles?: { count: number; long: number; wide: number; from: number; out: number }
  arms?: { count: number; long: number; wide: number }
  /** Beats a second, and how far the edge closes in one. */
  beat: number
  squeeze: number
  tint: string
  /** What shows through the bell in the middle. */
  heart: string
  /** How much of what is behind it hides, 0 to 1. */
  solid: number
  pattern: number
}

const FORMS: Record<JellyForm, Build> = {
  moon: {
    bell: [[0, 0.44], [0.3, 0.42], [0.58, 0.33], [0.82, 0.18], [0.97, 0.03], [1, -0.03], [0.93, 0], [0.7, 0.13], [0.35, 0.2], [0, 0.22]],
    tentacles: { count: 64, long: 0.34, wide: 0.012, from: 0.97, out: 0.05 },
    arms: { count: 4, long: 1.0, wide: 0.15 },
    beat: 0.42, squeeze: 0.2, tint: '#c9dcea', heart: '#e6c6de', solid: 0.5, pattern: 0,
  },
  mane: {
    bell: [[0, 0.36], [0.35, 0.34], [0.65, 0.26], [0.88, 0.13], [1, -0.02], [0.96, -0.07], [0.8, 0.02], [0.45, 0.12], [0, 0.14]],
    tentacles: { count: 80, long: 5, wide: 0.007, from: 0.72, out: 0.3 },
    arms: { count: 8, long: 1.7, wide: 0.3 },
    beat: 0.24, squeeze: 0.24, tint: '#e2a878', heart: '#a8441f', solid: 0.6, pattern: 1,
  },
  comb: {
    bell: [[0, 1.25], [0.3, 1.2], [0.62, 0.95], [0.84, 0.5], [0.96, 0], [1, -0.45], [0.86, -0.95], [0.5, -1.2], [0.42, -0.8], [0.3, 0.1], [0, 0.5]],
    flat: 0.62,
    beat: 0.16, squeeze: 0.07, tint: '#bcd6e6', heart: '#dfe9ee', solid: 0.3, pattern: 2,
  },
  crown: {
    bell: [[0, 1.62], [0.24, 1.54], [0.44, 1.24], [0.64, 0.78], [0.82, 0.38], [0.86, 0.26], [0.98, 0.16], [1, -0.08], [0.9, -0.2], [0.78, 0.1], [0.4, 0.6], [0, 0.9]],
    tentacles: { count: 12, long: 2.5, wide: 0.042, from: 0.92, out: 0.75 },
    beat: 0.36, squeeze: 0.2, tint: '#c25a48', heart: '#5e0d10', solid: 0.86, pattern: 3,
  },
  atolla: {
    bell: [[0, 0.5], [0.3, 0.49], [0.55, 0.42], [0.62, 0.3], [0.7, 0.33], [0.88, 0.22], [1, 0.0], [0.94, -0.1], [0.7, 0.02], [0.35, 0.1], [0, 0.12]],
    tentacles: { count: 22, long: 2.1, wide: 0.026, from: 0.86, out: 0.55 },
    beat: 0.4, squeeze: 0.2, tint: '#c8443a', heart: '#5a070c', solid: 0.88, pattern: 4,
  },
}

const COMES_S = 2.2
const GOES_S = 1

const VERTEX = /* glsl */ `
attribute vec4 limb;
attribute vec4 spot;
attribute vec4 mood;
uniform vec2 uLimbs;
uniform vec4 uThreads;
uniform vec2 uPulse;
varying vec3 vWorld;
varying vec3 vNormalWorld;
varying vec4 vLimb;
varying vec3 vLamps;
varying vec2 vMood;
${WATER_GLSL}
${LAMP_GLSL}
// Closes quickly and opens slowly.
float closing(float t) {
  float c = fract(t);
  return smoothstep(0.0, 0.28, c) * (1.0 - smoothstep(0.28, 1.0, c));
}
// A thread or an arm that hangs from the bell, and trails after its beat.
vec3 hanging(float along, float angle, float beat) {
  bool isArm = limb.x > 1.5;
  float far = along * (isArm ? uLimbs.x : uThreads.x);
  float late = closing(beat - along * 0.35);
  float r = isArm ? 0.16 * (1.0 + 0.7 * along) : uThreads.y * (1.0 - uPulse.y * late) + uThreads.z * sin(min(along * 1.9, 1.57)) * uThreads.y * uThreads.x * 0.4;
  float own = fract(sin(angle * 91.7) * 431.3);
  far *= isArm ? 1.0 : 0.6 + 0.4 * own;
  float sway = 0.09 * far * along;
  vec2 bend = sway * vec2(sin(uTime * 0.6 - far * 1.4 + mood.x * 20.0 + own * 3.0), cos(uTime * 0.47 - far * 1.2 + mood.x * 31.0 + own * 4.0));
  // Threads that are held out bend down again further on.
  float down = far * mix(1.0, 0.25 + 0.75 * along, clamp(uThreads.z, 0.0, 1.0));
  return vec3(cos(angle) * r + bend.x, -down + (isArm ? 0.12 : 0.0), sin(angle) * r + bend.y);
}
void main() {
  float beat = uTime * uPulse.x * (0.85 + 0.3 * mood.x) + mood.x * 9.0;
  float squeeze = closing(beat);
  vec3 p;
  vec3 n = normal;
  if (limb.x < 0.5) {
    p = position;
    float edge = limb.y * limb.y;
    p.xz *= 1.0 - uPulse.y * squeeze * edge;
    p.y += 0.12 * uPulse.y * squeeze * (1.0 - edge) * 4.0;
  } else {
    p = hanging(limb.y, limb.z, beat);
    vec3 on = hanging(limb.y + 0.04, limb.z, beat);
    n = on - p;
  }
  // Everyone leans a little their own way.
  float lean = 0.28 * sin(mood.x * 50.0 + uTime * 0.09);
  float turn = mood.x * 6.2832 + uTime * 0.05;
  mat3 upright = mat3(cos(turn), 0.0, -sin(turn), 0.0, 1.0, 0.0, sin(turn), 0.0, cos(turn));
  mat3 leaning = mat3(cos(lean), sin(lean), 0.0, -sin(lean), cos(lean), 0.0, 0.0, 0.0, 1.0);
  mat3 frame = leaning * upright;
  vec3 world = spot.xyz + frame * p * spot.w;
  vec3 facing = frame * n;
  if (limb.x > 0.5) {
    // Ribbons turn their flat side to the camera, and are never thinner than the picture can show.
    vec3 sight = world - cameraPosition;
    // The small extra keeps a direction where a thread points straight at the camera.
    vec3 across = normalize(cross(facing, sight) + vec3(0.00001, 0.0, 0.00002));
    bool isArm = limb.x > 1.5;
    float wide = isArm ? uLimbs.y * (1.0 - 0.75 * limb.y) * (1.0 + 0.35 * sin(limb.y * 26.0 + limb.z * 7.0 - uTime * 0.8)) : uThreads.w * (1.0 - 0.6 * limb.y);
    world += across * limb.w * max(wide * spot.w, 0.0007 * length(sight));
    facing = cross(across, facing);
  }
  vWorld = world;
  vNormalWorld = facing;
  vLimb = vec4(limb.x, limb.y, limb.z, limb.w);
  if (limb.x < 0.5) vLimb.w = position.y;
  vMood = mood.xy;
  vLamps = vec3(0.0);
  for (int i = 0; i < LAMP_COUNT; i++) {
    vec3 line = world - uLampPosition[i];
    float d = length(line);
    vLamps += uLampColour[i] * lampCone(i, line / d) * exp(-uExtinction * d) / (d * d + 0.8);
  }
  vLamps /= 1.0 + 0.6 * vLamps.g;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`

const FRAGMENT = /* glsl */ `
uniform vec3 uTint;
uniform vec3 uHeart;
uniform float uSolid;
uniform int uPattern;
uniform float uFlood;
uniform vec3 uFillTint;
varying vec3 vWorld;
varying vec3 vNormalWorld;
varying vec4 vLimb;
varying vec3 vLamps;
varying vec2 vMood;
${WATER_GLSL}
void main() {
  vec3 sight = vWorld - cameraPosition;
  float away = length(sight);
  vec3 view = sight / away;
  float facing = min(abs(dot(vNormalWorld, view)) / max(length(vNormalWorld), 0.0001), 1.0);
  // Clear as glass where it is looked straight through, milky towards the edge.
  float rim = pow(1.0 - facing, 1.7);
  vec3 light = waterRadiance(vec3(0.0, 0.6, 0.0)) * uFillTint + 0.8 * vLamps + uFlood * vec3(0.85, 1.0, 1.08);
  float r = vLimb.y;
  float angle = vLimb.z;
  vec3 tint = uTint;
  vec3 own = vec3(0.0);
  float cover;
  if (vLimb.x > 1.5) {
    tint = mix(uHeart, uTint, 0.45);
    cover = uSolid * (0.75 - 0.45 * r) * (0.55 + 0.45 * cos(vLimb.w * 1.5));
  } else if (vLimb.x > 0.5) {
    cover = min(1.0, uSolid * 1.1) * (1.0 - 0.75 * r);
  } else {
    cover = uSolid * (0.22 + 0.95 * rim);
    float heart = 0.0;
    if (uPattern == 0) {
      // Four rings like horseshoes, and fine canals out to the edge.
      vec2 at = r * vec2(cos(angle), sin(angle));
      vec2 q = abs(at) - 0.235;
      heart = smoothstep(0.055, 0.02, abs(length(q) - 0.125)) * smoothstep(-0.12, 0.0, q.x + q.y + 0.1);
      cover += 0.10 * smoothstep(0.75, 1.0, cos(angle * 16.0)) * smoothstep(0.35, 0.6, r);
      cover += 0.55 * heart;
    } else if (uPattern == 1) {
      heart = smoothstep(0.75, 0.2, r);
      cover *= 0.8 + 0.35 * cos(angle * 16.0) * smoothstep(0.5, 1.0, r);
      cover += 0.35 * heart;
    } else if (uPattern == 2) {
      // Eight rows of combs that split the light into colours as they beat.
      float row = abs(fract(angle * ${(8 / (2 * Math.PI)).toFixed(5)} + 0.5) - 0.5);
      float high = vLimb.w;
      float comb = smoothstep(0.075, 0.02, row) * smoothstep(-0.75, -0.5, high) * smoothstep(1.2, 0.95, high);
      float wave = high * 2.6 - uTime * 0.55 + vMood.x * 7.0 + floor(angle * 1.2732) * 0.21;
      vec3 rainbow = 0.5 + 0.5 * cos(6.2832 * (wave + vec3(0.0, 0.33, 0.67)));
      own = comb * rainbow * rainbow * (0.35 + 0.65 * smoothstep(0.2, 0.9, sin(high * 60.0))) * (length(light) * 1.3 + 0.10);
      cover += 0.25 * comb;
    } else if (uPattern == 3) {
      // Glass outside, a dark red cone inside.
      heart = smoothstep(0.92, 0.45, r);
      cover = mix(cover * 0.8, uSolid, heart * 0.85);
    } else {
      heart = smoothstep(0.66, 0.5, r);
      cover = uSolid * (0.62 + 0.3 * rim);
      cover *= 1.0 - 0.45 * smoothstep(0.7, 0.9, r) * (0.5 + 0.5 * cos(angle * 22.0));
      // Its alarm: a blue light that runs around the edge.
      float every = fract(uTime * 0.07 + vMood.x);
      float ring = smoothstep(0.62, 0.72, r) * smoothstep(0.95, 0.8, r);
      float run = pow(0.5 + 0.5 * cos(angle - uTime * 7.0), 6.0);
      own = vec3(0.06, 0.42, 1.0) * ring * run * smoothstep(0.0, 0.03, every) * smoothstep(0.3, 0.2, every) * 1.8;
    }
    tint = mix(uTint, uHeart, heart);
  }
  cover = clamp(cover, 0.0, 1.0);
  vec3 kept = exp(-uExtinction * away);
  vec3 colour = (tint * light * cover + own) * kept + waterRadiance(view) * (1.0 - kept) * cover;
  gl_FragColor = vec4(colour, cover) * vMood.y;
}
`

/** One of its kind, in units of half its width. */
export function jellyShape(form: JellyForm): BufferGeometry {
  const { bell, flat = 1, tentacles, arms } = FORMS[form]
  const widest = Math.max(...bell.map(([radius]) => radius))
  const limbOf = (geometry: BufferGeometry, read: (index: number) => readonly [number, number, number, number]): BufferGeometry => {
    const count = geometry.getAttribute('position').count
    const values = new Float32Array(count * 4)
    for (let i = 0; i < count; i += 1) values.set(read(i), i * 4)
    geometry.setAttribute('limb', new BufferAttribute(values, 4))
    geometry.deleteAttribute('uv')
    return geometry
  }
  const body = skin((u, v, out) => {
    const at = Math.min(u, 0.99999) * (bell.length - 1)
    const i = Math.floor(at)
    const [before, from, to, after] = [Math.max(0, i - 1), i, i + 1, Math.min(bell.length - 1, i + 2)].map((k) => bell[k])
    const t = at - i
    // Catmull-Rom through the profile, so that a few points give a smooth bell.
    const through = (k: 0 | 1): number =>
      0.5 * (2 * from[k] + (to[k] - before[k]) * t + (2 * before[k] - 5 * from[k] + 4 * to[k] - after[k]) * t * t + (3 * from[k] - before[k] - 3 * to[k] + after[k]) * t * t * t)
    const angle = v * Math.PI * 2
    const r = Math.max(0.0005, through(0))
    out.set(Math.cos(angle) * r, through(1), Math.sin(angle) * r * flat)
  }, 26, 40)
  const position = body.getAttribute('position')
  const uv = body.getAttribute('uv')
  limbOf(body, (i) => [0, Math.min(1, Math.hypot(position.getX(i), position.getZ(i) / flat) / widest), uv.getY(i) * Math.PI * 2, 0])

  const ribbons = (kind: 1 | 2, count: number, pieces: number): BufferGeometry[] =>
    Array.from({ length: count }, (_, index) => {
      const points = (pieces + 1) * 2
      const ribbon = new BufferGeometry()
      ribbon.setAttribute('position', new BufferAttribute(new Float32Array(points * 3), 3))
      ribbon.setAttribute('normal', new BufferAttribute(new Float32Array(points * 3), 3))
      ribbon.setAttribute('uv', new BufferAttribute(new Float32Array(points * 2), 2))
      ribbon.setIndex(Array.from({ length: pieces }, (_, k) => [2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 1, 2 * k + 3, 2 * k + 2]).flat())
      const angle = ((index + (kind === 2 ? 0.5 : 0)) / count) * Math.PI * 2
      return limbOf(ribbon, (i) => [kind, Math.floor(i / 2) / pieces, angle, i % 2 === 0 ? -1 : 1])
    })
  return mergeGeometries([
    body,
    ...(tentacles ? ribbons(1, tentacles.count, tentacles.long > 1 ? 14 : 3) : []),
    ...(arms ? ribbons(2, arms.count, 14) : []),
  ])
}

export interface JellyView {
  camera: PerspectiveCamera
  /** What the camera looks at. */
  target: Vector3
  /** Metres that the water has moved up past the boat since the last picture. */
  rise: number
  still: boolean
}

export interface JelliesInWater {
  mesh: Mesh
  set(jelly: Jelly | null): void
  /** Returns the id of the jellies while one of them can be seen well. */
  update(view: JellyView, seconds: number): string | null
  dispose(): void
}

const MOST = 8

export function createJellies(water: WaterUniforms, lamps: LampUniforms, flood: IUniform<number>, seed: number): JelliesInWater {
  const random = randomFrom(seed)
  const spot = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4)
  const mood = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4)
  const uniforms = {
    ...water,
    ...lamps,
    uFlood: flood,
    uLimbs: { value: new Vector2() },
    uThreads: { value: new Vector4() },
    uPulse: { value: new Vector2() },
    uTint: { value: new Color() },
    uHeart: { value: new Color() },
    uSolid: { value: 0 },
    uPattern: { value: 0 },
  }
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  })
  const mesh = new Mesh<BufferGeometry, ShaderMaterial>(new InstancedBufferGeometry(), material)
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.renderOrder = 6

  let next: Jelly | null = null
  let now: Jelly | null = null
  const own = random()
  const all = Array.from({ length: MOST }, () => ({ at: new Vector3(), shown: 0, lost: 0, own: random() }))
  const ahead = new Vector3()
  const right = new Vector3()
  const above = new Vector3()
  const seen = new Vector3()

  const dress = (jelly: Jelly): void => {
    const form = FORMS[jelly.form]
    const shape = jellyShape(jelly.form)
    const geometry = new InstancedBufferGeometry()
    geometry.index = shape.index
    for (const name of ['position', 'normal', 'limb']) geometry.setAttribute(name, shape.getAttribute(name))
    geometry.setAttribute('spot', spot)
    geometry.setAttribute('mood', mood)
    geometry.instanceCount = Math.min(MOST, jelly.count)
    mesh.geometry.dispose()
    mesh.geometry = geometry
    uniforms.uLimbs.value.set(form.arms?.long ?? 0, form.arms?.wide ?? 0)
    uniforms.uThreads.value.set(form.tentacles?.long ?? 0, form.tentacles?.from ?? 0, form.tentacles?.out ?? 0, form.tentacles?.wide ?? 0)
    uniforms.uPulse.value.set(form.beat, form.squeeze)
    uniforms.uTint.value.set(form.tint)
    uniforms.uHeart.value.set(form.heart)
    uniforms.uSolid.value = form.solid
    uniforms.uPattern.value = form.pattern
  }

  /** Somewhere in the picture where it does not hide the boat, or just below it while the boat sinks. */
  const place = (index: number, jelly: Jelly, { camera, target, rise }: JellyView): void => {
    const one = all[index]
    const toBoat = camera.position.distanceTo(target)
    const near = clamp(jelly.across * 9, 2.6, 8)
    const far = clamp(jelly.across * 26, 6, 15)
    const half = Math.tan((camera.fov * Math.PI) / 360)
    for (let attempt = 0; attempt < 14; attempt += 1) {
      const x = -1.05 + (2.1 * (index + random())) / jelly.count
      // Neighbours at unlike heights, so that they do not end up in a bunch.
      const y = rise > 0 ? -1.15 - 0.5 * random() : -0.5 + 1.35 * ((index * 0.618 + own + 0.3 * random()) % 1)
      const isInFront = Math.abs(x) < 0.85 && y > -0.45 && y < 0.45
      const away = isInFront ? toBoat + 3.5 + 4 * random() : near + (far - near) * random()
      one.at.copy(camera.position)
        .addScaledVector(ahead, away)
        .addScaledVector(right, x * half * camera.aspect * away)
        .addScaledVector(above, y * half * away)
      const isInTheBoat = Math.hypot(one.at.x - target.x, one.at.z - target.z) < 3.6 + jelly.across && Math.abs(one.at.y) < 2.4 + jelly.across
      if (!isInTheBoat) break
    }
    one.lost = 0
    one.shown = 0
  }

  return {
    mesh,
    set(jelly) {
      next = jelly
    },
    update(view, seconds) {
      const { camera, rise, still } = view
      camera.matrixWorld.extractBasis(right, above, ahead)
      ahead.negate()
      if (now?.id !== next?.id) {
        all.forEach((one) => (one.shown = still ? 0 : Math.max(0, one.shown - seconds / GOES_S)))
        if (all.every((one) => one.shown === 0)) {
          now = next
          if (now) {
            dress(now)
            for (let i = 0; i < now.count; i += 1) place(i, now, { ...view, rise: 0 })
          }
        }
      }
      mesh.visible = now !== null
      if (!now) return null
      const staying = now.id === next?.id
      let inView = false
      for (let i = 0; i < now.count; i += 1) {
        const one = all[i]
        const slow = still ? 0 : seconds
        one.at.y += rise + 0.03 * slow
        one.at.x -= 0.05 * slow
        one.at.z += 0.025 * slow
        seen.copy(one.at).project(camera)
        const isOut = seen.z > 1 || Math.abs(seen.x) > 1.3 || Math.abs(seen.y) > 1.35
        one.lost = isOut ? one.lost + seconds : 0
        // While the boat sinks, whoever is left above makes room for one below.
        if (staying && (one.lost > 2.5 || (isOut && rise > 0 && seen.y > 1) || (isOut && still))) place(i, now, view)
        else if (staying) one.shown = still ? 1 : Math.min(1, one.shown + seconds / COMES_S)
        if (one.shown > 0.6 && !isOut && Math.abs(seen.x) < 0.92 && Math.abs(seen.y) < 0.92) inView = true
        spot.setXYZW(i, one.at.x, one.at.y, one.at.z, (now.across / 2) * (0.72 + 0.5 * one.own))
        mood.setXYZW(i, one.own, smoothstep(0, 1, one.shown), 0, 0)
      }
      spot.needsUpdate = true
      mood.needsUpdate = true
      return inView ? now.id : null
    },
    dispose() {
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}
