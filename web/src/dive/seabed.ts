import {
  BufferAttribute,
  BufferGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { randomFrom, siltTexture } from './textures'
import { submerge } from './waterShader'
import type { WaterUniforms } from './waterShader'

/**
 * Silt plain with scattered rock, at the deepest point of the ocean: 10,935 m in
 * the Challenger Deep (Greenaway et al., Deep-Sea Research I, 2021).
 */
export const SEABED_DEPTH = 10_935
const REACH = 46

function lattice(seed: number): (x: number, y: number, z: number) => number {
  const random = randomFrom(seed)
  const table = Float32Array.from({ length: 4096 }, () => random())
  const at = (x: number, y: number, z: number): number => table[(((x * 73) ^ (y * 179) ^ (z * 283)) & 4095)]
  const smooth = (t: number): number => t * t * (3 - 2 * t)
  return (x, y, z) => {
    const ix = Math.floor(x)
    const iy = Math.floor(y)
    const iz = Math.floor(z)
    const fx = smooth(x - ix)
    const fy = smooth(y - iy)
    const fz = smooth(z - iz)
    const mix = (a: number, b: number, t: number): number => a + (b - a) * t
    const plane = (dz: number): number =>
      mix(
        mix(at(ix, iy, iz + dz), at(ix + 1, iy, iz + dz), fx),
        mix(at(ix, iy + 1, iz + dz), at(ix + 1, iy + 1, iz + dz), fx),
        fy,
      )
    return mix(plane(0), plane(1), fz)
  }
}

const field = lattice(17)

/** Height of the bottom relative to its nominal depth. Nearly flat under the boat, rising into mounds further out. */
function ground(x: number, z: number): number {
  const distance = Math.hypot(x - 2, z)
  const swell = field(x * 0.09 + 40, 3.5, z * 0.09 + 40) - 0.45
  const lumps = field(x * 0.42 + 10, 9.1, z * 0.42 + 70) - 0.5
  return swell * Math.min(3.4, 0.5 + distance * 0.13) + lumps * 0.28
}

function plain(): BufferGeometry {
  const cells = 118
  const positions = new Float32Array((cells + 1) * (cells + 1) * 3)
  const spread = (t: number): number => Math.sign(t) * (0.25 * Math.abs(t) + 0.75 * t * t) * REACH
  let at = 0
  for (let i = 0; i <= cells; i += 1) {
    for (let j = 0; j <= cells; j += 1) {
      const x = spread((i / cells) * 2 - 1) + 2
      const z = spread((j / cells) * 2 - 1)
      positions[at] = x
      positions[at + 1] = ground(x, z)
      positions[at + 2] = z
      at += 3
    }
  }
  const indices: number[] = []
  const row = cells + 1
  for (let i = 0; i < cells; i += 1) {
    for (let j = 0; j < cells; j += 1) {
      const p = i * row + j
      indices.push(p, p + 1, p + row, p + 1, p + row + 1, p + row)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function boulder(seed: number, detail: number): BufferGeometry {
  const noise = lattice(seed)
  const ball = new IcosahedronGeometry(1, detail)
  ball.deleteAttribute('uv')
  ball.deleteAttribute('normal')
  const geometry = mergeVertices(ball, 1e-4)
  const position = geometry.getAttribute('position')
  const random = randomFrom(seed)
  // Broken along flat planes first, then weathered.
  const cuts = Array.from({ length: 9 }, () => {
    const normal = new Vector3(random() * 2 - 1, random() * 1.6 - 0.6, random() * 2 - 1).normalize()
    return { normal, distance: 0.5 + random() * 0.32 }
  })
  const p = new Vector3()
  for (let i = 0; i < position.count; i += 1) {
    p.fromBufferAttribute(position, i)
    let reach = 1
    for (const { normal, distance } of cuts) {
      const along = p.dot(normal)
      if (along > 0) reach = Math.min(reach, distance / along)
    }
    const rough =
      (noise(p.x * 2.1 + 9, p.y * 2.1 + 9, p.z * 2.1 + 9) - 0.5) * 0.3 +
      (noise(p.x * 5.3 + 30, p.y * 5.3 + 30, p.z * 5.3 + 30) - 0.5) * 0.13 +
      (noise(p.x * 12 + 50, p.y * 12 + 50, p.z * 12 + 50) - 0.5) * 0.05
    p.multiplyScalar(reach + rough)
    position.setXYZ(i, p.x, p.y, p.z)
  }
  geometry.computeVertexNormals()
  return geometry
}

const SILT_DECLARATIONS = /* glsl */ `
uniform sampler2D uSilt;
vec4 siltNear;
vec4 siltFar;
`

export interface Seabed {
  group: Group
  dispose(): void
}

export function createSeabed(water: WaterUniforms): Seabed {
  const group = new Group()
  const silt = siltTexture()
  const uniforms = { uSilt: { value: silt } }

  const floor = new MeshStandardMaterial({ color: '#a59c86', roughness: 0.95, metalness: 0 })
  submerge(floor, water, {
    key: 'silt',
    uniforms,
    declarations: SILT_DECLARATIONS,
    colour: /* glsl */ `
      siltNear = texture(uSilt, vWorld.xz * 0.37);
      siltFar = texture(uSilt, mat2(0.8, 0.6, -0.6, 0.8) * vWorld.xz * 0.083);
      vec4 speck = texture(uNoise, vWorld.xz * 1.7);
      float tone = siltNear.a * 0.55 + siltFar.a * 0.75;
      diffuseColor.rgb *= 0.55 + 0.62 * tone;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.066, 0.055), smoothstep(0.80, 0.93, speck.b) * 0.7);
      diffuseColor.rgb *= mix(vec3(1.06, 0.98, 0.86), vec3(0.92, 1.0, 1.04), siltFar.a);`,
    relief: /* glsl */ `
      vec3 bump = (siltNear.xyz * 2.0 - 1.0) * vec3(0.95, 0.95, 1.0) + (siltFar.xyz * 2.0 - 1.0) * vec3(0.7, 0.7, 1.0);
      vec3 flatNormal = normalize(vWorldNormal);
      vec3 bent = normalize(flatNormal * bump.z + vec3(bump.x, 0.0, bump.y));
      normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);`,
  })
  const base = new Mesh(plain(), floor)
  base.receiveShadow = true
  group.add(base)

  const stone = new MeshStandardMaterial({ color: '#5b5750', roughness: 0.88, metalness: 0 })
  submerge(stone, water, {
    key: 'stone',
    uniforms,
    declarations: SILT_DECLARATIONS,
    colour: /* glsl */ `
      vec4 grainA = texture(uNoise, vWorld.xy * 0.9 + vWorld.zz * 0.6);
      vec4 grainB = texture(uNoise, vWorld.xz * 2.7 + vWorld.yy);
      siltNear = texture(uSilt, vWorld.xz * 0.8 + vWorld.yy * 0.5);
      siltFar = siltNear;
      diffuseColor.rgb *= 0.35 + 1.3 * grainA.r * grainB.r + 0.45 * grainA.g;
      // Decades of sediment settle on everything that faces up.
      float dusting = smoothstep(0.62, 1.0, normalize(vWorldNormal).y + (grainB.r - 0.5) * 0.7);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.255, 0.235, 0.185), dusting * 0.6);`,
    relief: /* glsl */ `
      vec3 chip = siltNear.xyz * 2.0 - 1.0;
      normal = normalize(normal + (viewMatrix * vec4(chip.x, 0.0, chip.y, 0.0)).xyz * 0.8);`,
  })

  const random = randomFrom(211)
  const matrix = new Matrix4()
  const turn = new Quaternion()
  const scatter = (shape: BufferGeometry, count: number, large: boolean): InstancedMesh => {
    const mesh = new InstancedMesh(shape, stone, count)
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2
      const distance = large ? 5 + random() * 11 : 1.5 + Math.sqrt(random()) * 13
      let x = 3 + Math.cos(angle) * distance
      let z = Math.sin(angle) * distance
      const size = large ? 0.4 + random() * random() * 1.3 : 0.025 + Math.pow(random(), 4) * 0.24
      // Keep the approach clear: nothing tall right under the boat.
      if (large && Math.abs(z) < 2.8 && x < 5 && x > -5) x += 9
      // And nothing tall between the boat and where it is usually filmed from.
      if (large && z > 0 && x > -6 && x < 9) z = -z - 1.5
      turn.setFromAxisAngle(new Vector3(random() - 0.5, 1.5, random() - 0.5).normalize(), random() * Math.PI * 2)
      matrix.compose(
        new Vector3(x, ground(x, z) + size * (0.1 + random() * 0.2), z),
        turn,
        new Vector3(size * (0.9 + random() * 0.6), size * (0.6 + random() * 0.45), size * (0.9 + random() * 0.5)),
      )
      mesh.setMatrixAt(i, matrix)
    }
    mesh.castShadow = large
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  }
  const shapes = [boulder(3, 11), boulder(8, 11), boulder(21, 11), boulder(34, 2), boulder(55, 2)]
  const meshes = shapes.map((shape, kind) => (kind < 3 ? scatter(shape, 6, true) : scatter(shape, 150, false)))

  return {
    group,
    dispose() {
      base.geometry.dispose()
      meshes.forEach((mesh) => mesh.dispose())
      shapes.forEach((shape) => shape.dispose())
      floor.dispose()
      stone.dispose()
      silt.dispose()
    },
  }
}
