import {
  CanvasTexture,
  ClampToEdgeWrapping,
  CustomBlending,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  SrcAlphaFactor,
  Texture,
  Vector3,
  ZeroFactor,
} from 'three'
import type { IUniform, PerspectiveCamera } from 'three'
import { randomFrom } from './textures'
import { clamp, smoothstep } from './water'
import { LAMP_GLSL, WATER_GLSL } from './waterShader'
import type { LampUniforms, WaterUniforms } from './waterShader'

/** An animal that swims by, some way behind the boat. */
export interface Passer {
  id: string
  /** An outline in a box 1000 wide and this high, with the head to the right. */
  outline: string
  height: number
  /** From nose to tail, in metres. */
  length: number
  /** How many swim together. */
  count: number
  /** Metres behind the boat, seen from the camera. */
  behind: number
  /** Metres a second. */
  speed: number
  /** Whales beat their tails up and down, fish from side to side. */
  beat: 'up-down' | 'sideways' | 'none'
}

const MOST = 9
/** The boat has just stopped, or the screen has just opened. */
const FIRST_AFTER = 2.5
const PAUSE = 26
const PIXELS = 512
/** Room around the outline, so that its soft edge is not cut off. */
const MARGIN = 0.12

const VERTEX = /* glsl */ `
attribute vec4 mate;
uniform vec3 uMiddle;
uniform vec3 uAlong;
uniform vec3 uAside;
uniform vec2 uSize;
uniform vec3 uBeat;
uniform float uTime;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  // 0 at the nose, 1 at the tail: only the back half does the work.
  float back = 0.5 - position.x;
  float swing = back * back * sin(uTime * uBeat.z - back * 3.4 + mate.w * 6.2832);
  vec3 p = uMiddle + uAlong * mate.x + vec3(0.0, mate.y, 0.0) + uAside * mate.z;
  float size = 0.86 + 0.28 * fract(mate.w * 7.3);
  p += uAlong * position.x * uSize.x * size;
  p.y += (position.y * uSize.y + swing * uBeat.x) * size;
  p += uAside * swing * uBeat.y * size;
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`

const FRAGMENT = /* glsl */ `
uniform sampler2D uShape;
uniform vec3 uAside;
uniform vec3 uAlong;
uniform float uShown;
uniform float uFlood;
uniform sampler2D uNoise;
varying vec2 vUv;
varying vec3 vWorld;
${WATER_GLSL}
${LAMP_GLSL}
void main() {
  // Red is the outline. Green is the same, far more blurred: a height to round the body with.
  vec2 shape = texture(uShape, vUv).rg;
  if (shape.r < 0.004) discard;
  vec2 texel = vec2(0.02);
  float across = texture(uShape, vUv + vec2(texel.x, 0.0)).g - texture(uShape, vUv - vec2(texel.x, 0.0)).g;
  float upwards = texture(uShape, vUv + vec2(0.0, texel.y)).g - texture(uShape, vUv - vec2(0.0, texel.y)).g;
  vec3 normal = normalize(-uAlong * across * 2.0 - vec3(0.0, upwards * 5.0, 0.0) + uAside);

  // Dark above and pale below, as nearly everything that swims is.
  float skin = mix(0.42, 0.16, smoothstep(-0.7, 0.7, normal.y));
  skin *= 0.55 + 0.9 * texture(uNoise, vUv * vec2(1.3, 0.6)).r;
  vec3 light = waterRadiance(normal * 0.9);
  for (int i = 0; i < LAMP_COUNT; i++) {
    vec3 line = vWorld - uLampPosition[i];
    float d = length(line);
    vec3 towards = line / d;
    light += uLampColour[i] * lampCone(i, towards) * max(dot(normal, -towards), 0.0) * exp(-uExtinction * d) / (d * d + 0.25);
  }
  vec3 sight = vWorld - cameraPosition;
  float away = length(sight);
  // The filming vehicle's wide light, which reaches everything in the picture a little.
  // It fades towards the edges, where the body turns away, and towards the tail.
  float facing = smoothstep(0.12, 0.9, shape.g) * pow(max(dot(normal, -sight / away), 0.0), 1.4);
  light += uFlood * vec3(0.9, 1.0, 1.0) * facing * smoothstep(-0.1, 0.9, vUv.x);
  vec3 colour = throughWater(light * skin, sight / away, away);
  gl_FragColor = vec4(colour, shape.r * uShown);
}
`

function drawShape(passer: Passer): Texture {
  const scale = (PIXELS * (1 - 2 * MARGIN)) / 1000
  const margin = PIXELS * MARGIN
  const width = PIXELS
  const height = Math.ceil(passer.height * scale + 2 * margin)
  const layer = (blur: number, colour: string): HTMLCanvasElement => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const pen = canvas.getContext('2d')
    if (!pen) return canvas
    pen.filter = `blur(${blur}px)`
    pen.fillStyle = colour
    pen.translate(margin, margin)
    pen.scale(scale, scale)
    pen.fill(new Path2D(passer.outline))
    pen.resetTransform()
    pen.filter = 'none'
    return canvas
  }
  // The water between blurs what is far away.
  const canvas = layer(1.6 + passer.behind * 0.3, '#f00')
  const pen = canvas.getContext('2d')
  if (pen) {
    // Black under both, so that the soft edges are numbers and not transparency.
    pen.globalCompositeOperation = 'destination-over'
    pen.fillStyle = '#000'
    pen.fillRect(0, 0, width, height)
    pen.globalCompositeOperation = 'lighter'
    pen.drawImage(layer(Math.min(passer.height * scale * 0.16, 16), '#0f0'), 0, 0)
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping
  texture.minFilter = texture.magFilter = LinearFilter
  texture.generateMipmaps = false
  return texture
}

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
  mesh: InstancedMesh
  /** The next pass is this animal's. Null lets nobody pass. */
  set(passer: Passer | null): void
  /** Returns the id of the animal that can be seen now, if any. It may still be the one before `set`. */
  update(view: PasserView, seconds: number): string | null
  dispose(): void
}

export function createPasser(water: WaterUniforms, lamps: LampUniforms): PasserInWater {
  const geometry = new PlaneGeometry(1, 1, 24, 1)
  const random = randomFrom(77)
  // The first one leads; the others follow above, below and beside it.
  const mates = Float32Array.from({ length: MOST * 4 }, () => 0)
  for (let i = 0; i < MOST; i += 1) mates[i * 4 + 3] = random()
  const mate = new InstancedBufferAttribute(mates, 4)
  geometry.setAttribute('mate', mate)

  const uniforms = {
    ...water,
    ...lamps,
    uShape: { value: new Texture() } as IUniform<Texture>,
    uMiddle: { value: new Vector3() },
    uAlong: { value: new Vector3(1, 0, 0) },
    uAside: { value: new Vector3(0, 0, 1) },
    uSize: { value: new Vector3(1, 1, 0) },
    uBeat: { value: new Vector3() },
    uShown: { value: 0 },
    uFlood: { value: 0 },
  }
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  })
  const mesh = new InstancedMesh(geometry, material, MOST)
  for (let i = 0; i < MOST; i += 1) mesh.setMatrixAt(i, new Matrix4())
  mesh.frustumCulled = false
  mesh.renderOrder = 5

  let next: Passer | null = null
  let now: Passer | null = null
  let since = 0
  let passing = false
  let heading = 1
  let depthAtStart = 0
  const start = new Vector3()
  const right = new Vector3()
  const ahead = new Vector3()

  /** The path runs across the picture as it is when the animal comes in, and stays there if the camera turns. */
  const begin = (passer: Passer, camera: PerspectiveCamera, target: Vector3, depth: number): number => {
    if (now !== passer) {
      uniforms.uShape.value.dispose()
      uniforms.uShape.value = drawShape(passer)
      const room = 1 / (1 - 2 * MARGIN)
      const height = passer.length * (passer.height / 1000 + (2 * MARGIN) / (1 - 2 * MARGIN))
      uniforms.uSize.value.set(passer.length * room, height, 0)
      const beat = passer.length * 0.16
      uniforms.uBeat.value.set(
        passer.beat === 'up-down' ? beat : 0,
        passer.beat === 'sideways' ? beat : 0,
        clamp((5.2 * passer.speed) / passer.length, 0.9, 7),
      )
      for (let i = 1; i < passer.count; i += 1) {
        const row = Math.ceil(i / 2)
        const wing = i % 2 === 0 ? 1 : -1
        mate.setXYZ(
          i,
          -(row * 0.75 + random() * 0.5) * passer.length,
          wing * row * (0.22 + random() * 0.2) * passer.length,
          (random() - 0.5) * 2 * passer.length,
        )
      }
      mate.needsUpdate = true
      mesh.count = passer.count
      now = passer
    }
    camera.getWorldDirection(ahead).setY(0).normalize()
    right.set(-ahead.z, 0, ahead.x)
    const distance = Math.hypot(camera.position.x - target.x, camera.position.z - target.z) + passer.behind
    const half = Math.tan((camera.fov * Math.PI) / 360) * distance
    // In the free water above the boat, whatever way the camera tilts.
    const centre = camera.position.y + (distance * (target.y - camera.position.y)) / Math.max(1, distance - passer.behind)
    start.copy(target).addScaledVector(ahead, passer.behind)
    start.y = Math.min(centre + half * 0.36, depth - 1.5 - passer.length * 0.1)
    depthAtStart = depth
    // A little towards the camera, so that it is not a flat picture sliding by.
    uniforms.uAlong.value.copy(right).multiplyScalar(heading).addScaledVector(ahead, -0.2).normalize()
    uniforms.uAside.value.set(-uniforms.uAlong.value.z, 0, uniforms.uAlong.value.x)
    if (uniforms.uAside.value.dot(ahead) > 0) uniforms.uAside.value.negate()
    return half * Math.min(camera.aspect, 1.4)
  }

  let reach = 0
  const duration = (passer: Passer): number => (2 * reach + (passer.count > 1 ? 4 : 1) * passer.length) / passer.speed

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
          reach = begin(next, camera, target, depth) + next.length * 0.6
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
        // The first wait is short, the ones between two passes are long.
        since = FIRST_AFTER - PAUSE
      }
      mesh.visible = passing
      if (!passing || !now) return null
      const along = still ? 0 : -reach + since * now.speed
      uniforms.uMiddle.value.copy(start).addScaledVector(uniforms.uAlong.value, along)
      uniforms.uMiddle.value.y += depth - depthAtStart + (still ? 0 : 0.12 * now.length * Math.sin(since * 0.21))
      uniforms.uFlood.value = 0.55 * smoothstep(70, 240, depth)
      uniforms.uShown.value = still ? 1 : smoothstep(0, 0.06, part) * smoothstep(1, 0.94, part)
      const inView = Math.abs(along) < reach * 0.8 && Math.abs(depth - depthAtStart) < 4
      return inView ? now.id : null
    },
    dispose() {
      uniforms.uShape.value.dispose()
      geometry.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}
