import {
  BufferGeometry,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
} from 'three'
import type { IUniform, PerspectiveCamera, Texture } from 'three'
import { buildCreature, CREATURES } from './creatures'
import type { CreatureId } from './creatures'
import { randomFrom } from './textures'
import { clamp, smoothstep } from './water'
import { LAMP_GLSL, WATER_GLSL } from './waterShader'
import type { LampUniforms, WaterUniforms } from './waterShader'

/** An animal that swims by, some way behind the boat. */
export interface Passer {
  id: CreatureId
  /** From nose to tail, in metres. */
  length: number
  /** How many swim together. */
  count: number
  /** Metres behind the boat, seen from the camera. Below zero it swims nearer than the boat, and over it. */
  behind: number
  /** Metres a second. */
  speed: number
}

const MOST = 9
/** The boat has just stopped, or the screen has just opened. */
const FIRST_AFTER = 2.5
const PAUSE = 3.5
/** Whoever swims nearer to the boat than this has to stay over it, or it would meet the boat when the camera turns. */
const CLEAR = { beside: 4, over: 2.02 }
/** How far they turn on their way: coming a little closer first, and then leaving. */
const TURN = 0.55

const VERTEX = /* glsl */ `
attribute vec4 mate;
attribute vec4 stroke;
uniform vec3 uMiddle;
uniform vec3 uAlong;
uniform vec3 uAbove;
uniform vec3 uAside;
uniform float uLength;
uniform vec4 uSwing;
uniform float uBeat;
varying vec3 vWorld;
varying vec3 vNormalWorld;
varying vec3 vBody;
varying vec2 vSkin;
varying vec3 vLamps;
${WATER_GLSL}
${LAMP_GLSL}
void main() {
  float size = uLength * (0.88 + 0.24 * fract(mate.w * 7.3));
  float beat = uTime * uBeat + mate.w * 6.2832;
  // From the still head to the tail: how far it swings, and how steep the body is there.
  float back = clamp(0.5 - position.x, 0.0001, 1.0);
  float phase = beat - back * uSwing.z * 6.2832;
  float far = uSwing.x * pow(back, uSwing.y);
  float swing = far * sin(phase);
  float slope = uSwing.y * swing / back - far * uSwing.z * 6.2832 * cos(phase);
  vec3 p = position + stroke.xyz * sin(beat * 0.8 - stroke.w);
  vec3 n = normal;
  if (uSwing.w > 0.5) {
    p.y += swing;
    n.x += slope * n.y;
  } else {
    p.z += swing;
    n.x += slope * n.z;
  }
  p *= size;
  vec3 world = uMiddle + uAlong * (mate.x + p.x) + uAbove * (mate.y + p.y) + uAside * (mate.z + p.z);
  vWorld = world;
  vNormalWorld = normalize(uAlong * n.x + uAbove * n.y + uAside * n.z);
  vBody = position;
  vSkin = uv;
  vLamps = vec3(0.0);
  for (int i = 0; i < LAMP_COUNT; i++) {
    vec3 line = world - uLampPosition[i];
    float d = length(line);
    vec3 towards = line / d;
    vLamps += uLampColour[i] * lampCone(i, towards) * max(dot(vNormalWorld, -towards), 0.0) * exp(-uExtinction * d) / (d * d + 0.6);
  }
  // A camera turns down for whatever swims right into a lamp.
  vLamps /= 1.0 + 0.8 * vLamps.g;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`

const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform sampler2D uSkin;
uniform vec3 uFillTint;
uniform float uRough;
uniform float uShown;
uniform float uFlood;
varying vec3 vWorld;
varying vec3 vNormalWorld;
varying vec3 vBody;
varying vec2 vSkin;
varying vec3 vLamps;
${WATER_GLSL}
void main() {
  vec3 sight = vWorld - cameraPosition;
  float away = length(sight);
  vec3 view = sight / away;
  vec3 n = normalize(vNormalWorld);
  vec4 paint = texture(uSkin, vSkin);
  vec4 skin = mix(texture(uNoise, vBody.xy * 1.7), texture(uNoise, vBody.xz * 1.7), smoothstep(0.4, 0.8, abs(n.y)));
  float fine = texture(uNoise, (vBody.xy + vBody.zz) * 7.0).g;
  vec3 colour = paint.rgb * (1.0 + uRough * (0.9 * (skin.r - 0.5) + 0.7 * (fine - 0.5)));
  // Muscles and folds under the skin.
  n = normalize(n + uRough * 0.25 * (vec3(skin.b, skin.g, skin.a) - 0.5));

  float facing = max(dot(n, -view), 0.0);
  // The filming vehicle's wide light reaches everything in the picture a little, from above the lens.
  float filmed = dot(n, normalize(vec3(0.0, 0.45, 0.0) - view));
  // Some of it shines through a thin fin that is turned away.
  filmed = max(filmed, -0.4 * filmed);
  vec3 light = waterRadiance(n * 0.9) * uFillTint + vLamps + uFlood * vec3(0.88, 1.0, 1.03) * filmed;
  vec3 lit = colour * light;
  // Wet skin mirrors the water, most where it is seen from the side. Silver scales do it everywhere.
  float gloss = paint.a;
  float mirror = mix(0.03 + 0.35 * pow(1.0 - facing, 4.0), 0.45, gloss * gloss * 0.7) * (0.35 + 0.65 * gloss);
  lit += mirror * waterRadiance(reflect(view, n));
  lit += gloss * 0.35 * (uFlood + vLamps) * pow(filmed, 14.0);
  gl_FragColor = vec4(mix(waterRadiance(view), throughWater(lit, view, away), uShown), 1.0);
}
`

export interface PasserView {
  camera: PerspectiveCamera
  /** What the camera looks at. */
  target: Vector3
  depth: number
  /** The boat is not on its way anywhere. */
  resting: boolean
  /** Nothing should move. */
  still: boolean
}

export interface PasserInWater {
  mesh: Mesh
  /** The next pass is this animal's. Null lets nobody pass. */
  set(passer: Passer | null): void
  /** Returns the id of the animal that can be seen now, if any. It may still be the one before `set`. */
  update(view: PasserView, seconds: number): string | null
  dispose(): void
}

export function createPasser(water: WaterUniforms, lamps: LampUniforms): PasserInWater {
  const random = randomFrom(77)
  // The first one leads; the others follow above, below and beside it.
  const mate = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4)
  for (let i = 0; i < MOST; i += 1) mate.setW(i, random())

  const uniforms = {
    ...water,
    ...lamps,
    uMiddle: { value: new Vector3() },
    uAlong: { value: new Vector3(1, 0, 0) },
    uAbove: { value: new Vector3(0, 1, 0) },
    uAside: { value: new Vector3(0, 0, 1) },
    uSkin: { value: null as Texture | null },
    uLength: { value: 1 },
    uSwing: { value: new Vector4(0, 1, 1, 0) },
    uBeat: { value: 1 },
    uRough: { value: 0 },
    uShown: { value: 0 },
    uFlood: { value: 0 },
  } satisfies Record<string, IUniform>
  const material = new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: DoubleSide })
  const mesh = new Mesh<BufferGeometry, ShaderMaterial>(new InstancedBufferGeometry(), material)
  mesh.frustumCulled = false
  mesh.visible = false

  let next: Passer | null = null
  let now: Passer | null = null
  let since = 0
  let passing = false
  let heading = 1
  let depthAtStart = 0
  let reach = 0
  const start = new Vector3()
  const across = new Vector3()
  const ahead = new Vector3()
  const turned = new Vector2()

  const dress = (passer: Passer): void => {
    const creature = CREATURES[passer.id]
    const { geometry: shape, skin } = buildCreature(creature, passer.count > 1 ? 56 : 80)
    const geometry = new InstancedBufferGeometry()
    geometry.index = shape.index
    for (const name of ['position', 'normal', 'uv', 'stroke']) geometry.setAttribute(name, shape.getAttribute(name))
    for (let i = 1; i < passer.count; i += 1) {
      const row = Math.ceil(i / 2)
      const wing = i % 2 === 0 ? 1 : -1
      mate.setXYZ(
        i,
        -(row * 0.75 + random() * 0.5) * passer.length,
        // Mostly upwards, away from the boat.
        (wing > 0 ? 1 : -0.35) * row * (0.15 + random() * 0.15) * passer.length,
        (random() - 0.5) * 2 * passer.length,
      )
    }
    mate.needsUpdate = true
    geometry.setAttribute('mate', mate)
    geometry.instanceCount = passer.count
    mesh.geometry.dispose()
    mesh.geometry = geometry
    uniforms.uSkin.value?.dispose()
    uniforms.uSkin.value = skin
    const { way, reach: tail, stiff, waves } = creature.swims
    uniforms.uLength.value = passer.length
    uniforms.uSwing.value.set(tail, stiff, waves, way === 'up-down' ? 1 : 0)
    uniforms.uBeat.value = clamp((5.2 * passer.speed) / passer.length, 0.9, 7)
    uniforms.uRough.value = creature.rough
  }

  /** The path runs across the picture as it is when the animal comes in, and stays there if the camera turns. */
  const begin = (passer: Passer, camera: PerspectiveCamera, target: Vector3, depth: number): void => {
    if (now !== passer) dress(passer)
    now = passer
    camera.getWorldDirection(ahead).setY(0).normalize()
    across.set(-ahead.z, 0, ahead.x).multiplyScalar(heading)
    const boat = Math.hypot(camera.position.x - target.x, camera.position.z - target.z)
    // In the free water above the boat, whatever way the camera tilts. In a wide picture the boat fills more of the height.
    const heightAt = (behind: number, share: number): number =>
      camera.position.y +
      ((boat + behind) * (target.y - camera.position.y)) / Math.max(1, boat) +
      Math.tan((camera.fov * Math.PI) / 360) * (boat + behind) * share
    const usual = camera.aspect < 1 ? 0.47 : 0.66 - Math.min(0.16, 0.012 * passer.length)
    const over = passer.behind < CLEAR.beside ? CLEAR.over + 0.15 * passer.length : -Infinity
    const behind = heightAt(passer.behind, 0.66) < over ? CLEAR.beside : passer.behind
    const half = Math.tan((camera.fov * Math.PI) / 360) * (boat + behind)
    start.copy(target).addScaledVector(ahead, behind)
    const height = heightAt(behind, usual)
    start.y = Math.min(behind < CLEAR.beside ? Math.max(height, over) : height, depth - 1.5 - passer.length * 0.1)
    depthAtStart = depth
    reach = half * Math.min(camera.aspect, 1.9) + passer.length * 0.6
  }

  const duration = (passer: Passer): number => (2 * reach + (passer.count > 1 ? 4 : 1) * passer.length) / passer.speed

  /** Puts it this far along its arc, with its nose the way it swims. */
  const swimTo = (along: number, up: number): void => {
    const radius = reach / TURN
    const angle = clamp(along / radius, -1.4, 1.4)
    turned.set(Math.cos(angle), Math.sin(angle))
    uniforms.uMiddle.value
      .copy(start)
      .addScaledVector(across, radius * turned.y)
      .addScaledVector(ahead, radius * (1 - turned.x))
    uniforms.uMiddle.value.y += up
    const { uAlong, uAbove, uAside } = uniforms
    uAlong.value.copy(across).multiplyScalar(turned.x).addScaledVector(ahead, turned.y).normalize()
    // It leans into the turn a little.
    uAside.value.crossVectors(uAlong.value, uAbove.value.set(0, 1, 0)).normalize()
    uAbove.value.addScaledVector(uAside.value, 0.14 * heading).normalize()
    uAside.value.crossVectors(uAlong.value, uAbove.value).normalize()
  }

  return {
    mesh,
    set(passer) {
      next = passer
    },
    update({ camera, target, depth, resting, still }, seconds) {
      // One that stands still would stay for ever, so it makes way when the boat has moved on.
      if (still && passing && (next !== now || depth !== depthAtStart)) {
        passing = false
        since = FIRST_AFTER
      }
      // Nobody comes in while the boat sinks, but whoever is there stays in its own water.
      if (!passing) {
        since = resting && next ? since + seconds : 0
        if (next && since > FIRST_AFTER) {
          begin(next, camera, target, depth)
          passing = true
          since = 0
        }
      } else {
        since += seconds
      }
      const part = passing && now ? since / duration(now) : 1
      if (part >= 1 && passing && !still) {
        passing = false
        heading = -heading
        // The first wait is short, the ones between two passes are a little longer.
        since = FIRST_AFTER - PAUSE
      }
      mesh.visible = passing
      if (!passing || !now) return null
      const along = still ? 0 : -reach + since * now.speed
      swimTo(along, depth - depthAtStart + (still ? 0 : 0.12 * now.length * Math.sin(since * 0.21)))
      uniforms.uFlood.value = 0.45 + 0.65 * smoothstep(40, 130, depth)
      uniforms.uShown.value = still ? 1 : smoothstep(0, 0.06, part) * smoothstep(1, 0.94, part)
      const inView = Math.abs(along) < reach * 0.8 && Math.abs(depth - depthAtStart) < 4
      return inView ? now.id : null
    },
    dispose() {
      mesh.geometry.dispose()
      uniforms.uSkin.value?.dispose()
      material.dispose()
    },
  }
}
