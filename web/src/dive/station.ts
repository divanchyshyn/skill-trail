import {
  AdditiveBlending,
  BufferAttribute,
  BoxGeometry,
  CanvasTexture,
  Color,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector4,
} from 'three'
import type { BufferGeometry, IUniform } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Assembly } from './assembly'
import type { Breathe } from './breathe'
import { aim, skin } from './geometry'
import { addLampBody, lampGlass, lampMaterial } from './lamps'
import { createSurroundings } from './occlusion'
import type { Design, Porthole } from './stationDesign'
import { smoothstep } from './water'
import { GRIME_GLSL, submerge, WATER_GLSL } from './waterShader'
import type { WaterUniforms } from './waterShader'

const WASHES = 6
const LIGHT = new Color(1, 0.95, 0.86)

/** Work lights of the station on its own skin. They are only felt close by, so nothing else needs to know. */
const WASH_GLSL = /* glsl */ `
  for (int i = 0; i < ${WASHES}; i++) {
    vec3 toLight = uWash[i].xyz - vLocal;
    float away = dot(toLight, toLight);
    indoors += uWork * uWash[i].w * max(dot(normalize(vLocalNormal), toLight * inversesqrt(away)) * 0.85 + 0.15, 0.0) / (0.55 + away);
  }
  indoors *= mix(0.25, 1.0, occlusion);
  // Years in the water: rust runs down from every edge, and a thin growth settles on top.
  vec4 runs = texture(uNoise, vec2(vLocal.x * 0.9 + vLocal.z * 0.7, vLocal.y * 0.07));
  float rust = smoothstep(0.60, 0.92, runs.b * 0.55 + fine.r * 0.35 + (1.0 - occlusion) * 0.28);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.065, 0.025), rust * 0.62);
  float growth = smoothstep(0.35, 1.0, normalize(vLocalNormal).y + (wear.g - 0.5) * 0.9);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.060, 0.072, 0.040), growth * 0.42);
  roughShift += 0.25 * max(rust, growth);
`

/** Everything on the station is hidden by the same murk before it is shown. */
const MURK_GLSL = /* glsl */ `
uniform float uShown;
vec3 station(vec3 colour, vec3 world) {
  vec3 line = world - cameraPosition;
  float dist = length(line);
  vec3 dir = line / dist;
  return mix(waterRadiance(dir), throughWater(colour, dir, dist), uShown);
}
`

const LOCAL_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vNormalWorld;
varying vec3 vNormalLocal;
void main() {
  vUv = uv;
  vLocal = position;
  vNormalLocal = normal;
  vNormalWorld = mat3(modelMatrix) * normal;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const WINDOW_VERTEX = LOCAL_VERTEX.replace(
  'void main() {',
  'attribute float rim;\nattribute vec3 room;\nvarying float vRim;\nvarying vec3 vRoom;\nvoid main() {\n  vRim = rim;\n  vRoom = room;',
)

/** A lit cabin behind thick acrylic: a small room whose far wall moves the right way when the camera does. */
const WINDOW_FRAGMENT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormalWorld;
uniform float uCabin;
${WATER_GLSL}
${MURK_GLSL}
varying float vRim;
varying vec3 vRoom;
float some(vec2 at) {
  return fract(sin(dot(at, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  vec3 n = normalize(vNormalWorld);
  vec3 view = normalize(vWorld - cameraPosition);
  float facing = clamp(-dot(view, n), 0.05, 1.0);
  // Light bends when it leaves the water, so the room inside looks closer than it is.
  vec3 across = (view - n * dot(view, n)) * 1.33;
  vec3 ray = across - n * sqrt(max(1.0 - dot(across, across), 0.12));
  // A window may lean with the hull, but the room behind it has a level floor and upright walls.
  vec3 inward = -normalize(vec3(n.x, 0.0, n.z));
  vec3 way = vec3(dot(ray, cross(inward, vec3(0.0, 1.0, 0.0))), ray.y, max(dot(ray, inward), 0.05));
  // The room in metres from the middle of the window: two deep, the roof just above.
  const float DEEP = 1.9;
  const float ROOF = 1.2;
  float toWall = (DEEP - vRoom.z) / way.z;
  float toRoof = way.y > 0.0 ? (ROOF - vRoom.y) / way.y : toWall;
  vec3 at = vRoom + way * min(toWall, toRoof);
  vec3 room;
  if (toRoof < toWall) {
    float strip = smoothstep(0.16, 0.12, abs(at.x - 0.25)) * step(0.25, at.z) * step(at.z, 1.6);
    room = vec3(0.70, 0.56, 0.38) + strip * vec3(4.2, 3.4, 2.3);
  } else {
    // Shelves with books, and a dark gap here and there.
    float row = floor(at.y / 0.40);
    float high = fract(at.y / 0.40);
    float slot = at.x / 0.07 + row * 3.7;
    float book = floor(slot);
    vec2 id = vec2(book, row);
    float tall = 0.62 + 0.28 * some(id);
    float soft = max(fwidth(slot), 0.04);
    float spine = smoothstep(0.0, soft, fract(slot)) * smoothstep(1.0, 1.0 - soft, fract(slot));
    float pick = some(id + 7.1);
    vec3 cloth = pick < 0.3 ? vec3(0.34, 0.09, 0.05) : pick < 0.55 ? vec3(0.08, 0.16, 0.24) : pick < 0.75 ? vec3(0.62, 0.50, 0.30) : pick < 0.9 ? vec3(0.10, 0.20, 0.13) : vec3(0.60, 0.33, 0.08);
    float there = step(0.12, high) * step(high, 0.12 + tall * 0.8) * step(0.13, some(id * 0.31 + 2.0)) * spine;
    vec3 wood = vec3(0.30, 0.17, 0.08);
    room = mix(wood * (high < 0.12 ? 1.5 : 0.35), cloth * 1.25 + 0.03, there);
    room *= vec3(1.25, 1.0, 0.72) * (1.5 - 0.35 * abs(at.x)) * (0.75 + 0.5 * smoothstep(-0.8, 0.8, at.y));
  }
  // The rim of the acrylic mirrors the water instead.
  float sine = sqrt(1.0 - facing * facing);
  float mirror = max(smoothstep(0.70, 0.80, sine), smoothstep(0.93, 1.0, vRim) * 0.8);
  // The camera is set for the lamps, so a lit room looks bright and warm.
  vec3 colour = mix((room * 1.5 + vec3(0.10, 0.066, 0.034)) * vec3(1.35, 1.0, 0.72) * uCabin * (1.0 - 0.3 * vRim * vRim), waterRadiance(reflect(view, n)) * 1.1, mirror);
  gl_FragColor = vec4(station(colour, vWorld), 1.0);
}
`

/** The cover in a lit case behind glass. The other sides are painted metal. */
const SIGN_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormalWorld;
varying vec3 vNormalLocal;
uniform sampler2D uCover;
uniform vec2 uCase;
uniform float uLit;
uniform vec3 uWork;
${WATER_GLSL}
${MURK_GLSL}
void main() {
  vec3 colour = vec3(0.020, 0.022, 0.024) * (waterRadiance(normalize(vNormalWorld)) + uWork * 0.4);
  if (vNormalLocal.z > 0.5) {
    vec2 at = (vUv - 0.5) * uCase;
    vec2 edge = uCase * 0.5 - abs(at);
    float inner = min(edge.x, edge.y);
    const float FRAME = 0.075;
    vec2 picture = (at + uCase * 0.5 - FRAME) / (uCase - 2.0 * FRAME);
    if (inner > FRAME) {
      vec3 print = texture(uCover, picture).rgb;
      // Tubes along the top and bottom light it, a little brighter there than in the middle.
      float tubes = 0.82 + 0.34 * pow(abs(picture.y * 2.0 - 1.0), 3.0);
      float shade = smoothstep(0.0, 0.05, inner - FRAME);
      colour = print * tubes * (0.55 + 0.45 * shade) * uLit;
      vec3 view = normalize(vWorld - cameraPosition);
      float glancing = pow(1.0 - clamp(-dot(view, normalize(vNormalWorld)), 0.0, 1.0), 4.0);
      colour += waterRadiance(reflect(view, normalize(vNormalWorld))) * (0.03 + 0.5 * glancing);
    } else {
      float bevel = smoothstep(0.0, 0.02, inner) * smoothstep(FRAME, FRAME - 0.012, inner);
      vec2 corner = abs(abs(at) - (uCase * 0.5 - 0.038));
      float bolt = smoothstep(0.016, 0.012, length(corner));
      colour = vec3(0.16, 0.165, 0.17) * (0.5 + 0.5 * bevel + 0.7 * bolt) * (waterRadiance(vec3(0.0, 0.4, 0.0) + normalize(vNormalWorld)) + uWork * 0.55);
    }
  }
  gl_FragColor = vec4(station(colour, vWorld), 1.0);
}
`

/** Light scattered back from the water under a lamp. */
const CONE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormalWorld;
uniform sampler2D uNoise;
uniform vec3 uWork;
${WATER_GLSL}
${MURK_GLSL}
void main() {
  vec3 line = vWorld - cameraPosition;
  float dist = length(line);
  float facing = abs(dot(line / dist, normalize(vNormalWorld)));
  float along = clamp(vUv.x, 0.0, 1.0);
  float light = 0.42 * pow(facing, 2.6) * exp(-along * 3.0) * pow(1.0 - along, 1.6) * smoothstep(0.0, 0.03, along);
  light *= 0.7 + 0.6 * texture(uNoise, vWorld.xy * 0.12 + uTime * 0.006).r;
  gl_FragColor = vec4(uWork * light * uShown * exp(-uExtinction * dist), 1.0);
}
`

/** A line that runs down into the dark. */
const TETHER_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormalWorld;
uniform vec3 uWork;
${WATER_GLSL}
${MURK_GLSL}
void main() {
  float down = vUv.x;
  vec3 lit = vec3(0.075) * (waterRadiance(normalize(vNormalWorld)) + uWork * 0.35 * exp(-down * 16.0));
  vec3 line = vWorld - cameraPosition;
  float dist = length(line);
  gl_FragColor = vec4(mix(waterRadiance(line / dist), station(lit, vWorld), exp(-down * down * 9.0)), 1.0);
}
`

/** The pane. Every point knows its place in the room behind it: metres to the right, up and inward from the middle of the window. */
export const pane = ({ at, towards, radius }: Porthole): BufferGeometry => {
  const glass = skin((u, v, out) => {
    const r = (1 - u) * radius * 1.04
    const angle = v * Math.PI * 2
    out.set(0.03, -Math.cos(angle) * r, Math.sin(angle) * r)
  }, 2, 36)
  aim(glass, at, towards)
  const uv = glass.getAttribute('uv')
  const place = glass.getAttribute('position')
  const rim = new Float32Array(uv.count)
  const room = new Float32Array(uv.count * 3)
  const level = Math.hypot(towards[0], towards[2])
  const [x, z] = [towards[0] / level, towards[2] / level]
  for (let i = 0; i < uv.count; i += 1) {
    rim[i] = 1 - uv.getX(i)
    const [dx, dy, dz] = [place.getX(i) - at[0], place.getY(i) - at[1], place.getZ(i) - at[2]]
    room.set([dx * z - dz * x, dy, -dx * x - dz * z], i * 3)
  }
  glass.setAttribute('rim', new BufferAttribute(rim, 1))
  glass.setAttribute('room', new BufferAttribute(room, 3))
  return glass
}

const coneOf = ({ at, towards, length, spread }: Design['cones'][number]): BufferGeometry =>
  aim(skin((u, v, out) => {
    const r = 0.06 + Math.tan(spread) * length * u
    const angle = v * Math.PI * 2
    out.set(u * length, -Math.cos(angle) * r, Math.sin(angle) * r)
  }, 24, 32), at, towards)

/** A picture for the lit case, and its shape. */
export interface Print {
  texture: Texture
  width: number
  height: number
}

function print(texture: Texture, width: number, height: number): Print {
  texture.colorSpace = SRGBColorSpace
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.anisotropy = 8
  texture.needsUpdate = true
  return { texture, width, height }
}

/** A plain engraved plate for a book without a picture. */
function titlePlate(title: string): Print {
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 640
  const pen = canvas.getContext('2d')
  if (pen) {
    pen.fillStyle = '#d9d4c6'
    pen.fillRect(0, 0, 480, 640)
    pen.strokeStyle = '#23282b'
    pen.lineWidth = 5
    pen.strokeRect(26, 26, 428, 588)
    pen.fillStyle = '#23282b'
    pen.textAlign = 'center'
    const width = (line: string): number => pen.measureText(line).width
    let size = 76
    let lines: string[] = []
    for (; size > 26; size -= 4) {
      pen.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`
      lines = []
      for (const word of title.split(/\s+/)) {
        const last = lines.at(-1)
        if (last !== undefined && width(`${last} ${word}`) <= 372) lines[lines.length - 1] = `${last} ${word}`
        else lines.push(word)
      }
      if (lines.length * size * 1.16 < 520 && lines.every((line) => width(line) <= 372)) break
    }
    lines.forEach((line, i) => pen.fillText(line, 240, 320 + (i - (lines.length - 1) / 2) * size * 1.16 + size * 0.34, 400))
  }
  return print(new CanvasTexture(canvas), 3, 4)
}

/** The cover at this address, or a sign with the title if there is none or it cannot be shown. */
export async function printOf(title: string, cover: string | null): Promise<Print> {
  if (cover === null) return titlePlate(title)
  const image = new Image()
  image.src = cover
  try {
    await image.decode()
    return print(new Texture(image), image.naturalWidth, image.naturalHeight)
  } catch {
    return titlePlate(title)
  }
}

export interface Station {
  group: Group
  /** Puts this picture in the case, which takes its shape. The one before it is thrown away. */
  setPrint(print: Print): void
  /** `near` is 0 when all of it is lost in the murk. `awake` goes from 0, when everything is dark, to 1, when the last light is on. */
  setShown(near: number, awake: number): void
  dispose(): void
}

/** A research station: a hull with rooms behind its windows, work lights, and a lit case for the cover of a book. */
export async function createStation(design: Design, water: WaterUniforms, breathe: Breathe): Promise<Station> {
  const group = new Group()
  const shop = new Assembly()
  design.build(shop)
  design.lamps.forEach((lamp) => addLampBody(shop, lamp))
  const solid = shop.weld()
  await breathe()
  await createSurroundings({ min: design.min, max: design.max, cell: 0.11 }).bake([solid], breathe, false)

  const work = { value: LIGHT.clone() }
  const shown = { value: 1 }
  const lit = { value: 1 }
  const cabin = { value: 1 }
  const lampLight = { value: new Color(0, 0, 0) }
  const common: Record<string, IUniform> = { ...water, uWork: work, uShown: shown, uLit: lit, uCabin: cabin }

  const metal = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
  submerge(metal, water, {
    key: 'station',
    baked: true,
    uniforms: { uWork: work, uShown: shown, uWash: { value: design.wash.map(({ at, power }) => new Vector4(...at, power)) } },
    declarations: `uniform vec3 uWork; uniform float uShown; uniform vec4 uWash[${WASHES}];`,
    colour: GRIME_GLSL + WASH_GLSL,
    finish: 'gl_FragColor.rgb = mix(waterRadiance(sightLine / sightDistance), gl_FragColor.rgb, uShown);',
  })
  const body = new Mesh(solid, metal)
  body.receiveShadow = true
  group.add(body)

  const make = (fragmentShader: string, extra: Record<string, IUniform> = {}, vertexShader = LOCAL_VERTEX): ShaderMaterial =>
    new ShaderMaterial({ uniforms: { ...common, ...extra }, vertexShader, fragmentShader })
  const windows = make(WINDOW_FRAGMENT, {}, WINDOW_VERTEX)
  group.add(new Mesh(mergeGeometries(design.portholes.map(pane)), windows))
  const glass = lampMaterial(water, lampLight)
  group.add(new Mesh(mergeGeometries(design.lamps.map(lampGlass)), glass))
  const tether = make(TETHER_FRAGMENT)
  group.add(new Mesh(mergeGeometries(design.tethers.map(({ from, to, radius }) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2])
    return aim(skin((u, v, out) => {
      const a = v * Math.PI * 2
      out.set(u * length, -Math.cos(a) * radius, Math.sin(a) * radius)
    }, 60, 8), from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]])
  })), tether))
  const cones = make(CONE_FRAGMENT)
  cones.transparent = true
  cones.blending = AdditiveBlending
  cones.depthWrite = false
  const light = new Mesh(mergeGeometries(design.cones.map(coneOf)), cones)
  light.renderOrder = 4
  group.add(light)

  const cover: IUniform<Texture | null> = { value: null }
  const size = { value: new Vector2(1, 1) }
  const front = make(SIGN_FRAGMENT, { uCover: cover, uCase: size })
  const sign = new Mesh(new BoxGeometry(1, 1, 0.14), front)
  sign.position.set(...design.sign.at)
  group.add(sign)

  return {
    group,
    setPrint({ texture, width, height }) {
      cover.value?.dispose()
      cover.value = texture
      const scale = Math.min(design.sign.width / width, design.sign.height / height)
      size.value.set(width * scale, height * scale)
      sign.scale.set(width * scale, height * scale, 1)
    },
    setShown(near, awake) {
      const lamps = smoothstep(0.35, 0.6, awake)
      shown.value = near * smoothstep(0, 0.5, awake)
      work.value.copy(LIGHT).multiplyScalar(7 * lamps)
      lampLight.value.copy(LIGHT).multiplyScalar(9 * lamps * near)
      cabin.value = 1.5 * smoothstep(0.5, 0.75, awake)
      lit.value = 1.15 * smoothstep(0.7, 1, awake)
    },
    dispose() {
      cover.value?.dispose()
      group.traverse((object) => {
        if (object instanceof Mesh) (object.geometry as BufferGeometry).dispose()
      })
      ;[metal, windows, glass, tether, cones, front].forEach((material) => material.dispose())
    },
  }
}
