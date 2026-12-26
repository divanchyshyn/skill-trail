import { BufferAttribute, BufferGeometry, CatmullRomCurve3, DynamicDrawUsage, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { box } from '../assembly'
import { aim, boltCircle, cable, pipe, propeller, turned } from '../geometry'
import type { Point } from '../geometry'
import { submerge } from '../waterShader'
import type { WaterUniforms } from '../waterShader'
import type { Extra, Fitting, PartLamp } from './fitting'

/** A small remotely operated vehicle on a yellow cable, with its winch on the aft deck. */
const UP: Point = [0, 1, 0]
const WINCH: Point = [-2.15, 1.02, 0]
const LENGTHWISE = 48
const AROUND = 5
const THICKNESS = 0.014

const LAMPS: readonly PartLamp[] = [
  { at: [0.33, -0.03, 0.17], towards: [1, -0.25, 0.05], size: 0.5, power: 0.22, spread: 0.45 },
  { at: [0.33, -0.03, -0.17], towards: [1, -0.25, -0.05], size: 0.5 },
]

const THRUSTERS: readonly { at: Point; axis: Point }[] = [
  { at: [0.24, -0.16, 0.19], axis: [1, 0, -0.9] },
  { at: [0.24, -0.16, -0.19], axis: [1, 0, 0.9] },
  { at: [-0.27, -0.16, 0.19], axis: [1, 0, 0.9] },
  { at: [-0.27, -0.16, -0.19], axis: [1, 0, -0.9] },
]

/** The cable, bent again for every picture: a tube along a curve from the winch to the drone. */
function tether(water: WaterUniforms): Extra {
  const rows = LENGTHWISE + 1
  const geometry = new BufferGeometry()
  const positions = new BufferAttribute(new Float32Array(rows * AROUND * 3), 3)
  const normals = new BufferAttribute(new Float32Array(rows * AROUND * 3), 3)
  positions.setUsage(DynamicDrawUsage)
  normals.setUsage(DynamicDrawUsage)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('normal', normals)
  const index: number[] = []
  for (let i = 0; i < LENGTHWISE; i += 1) {
    for (let j = 0; j < AROUND; j += 1) {
      const p = i * AROUND + j
      const q = i * AROUND + ((j + 1) % AROUND)
      index.push(p, q, p + AROUND, q, q + AROUND, p + AROUND)
    }
  }
  geometry.setIndex(index)
  const material = new MeshStandardMaterial({ color: '#efc01c', roughness: 0.5, metalness: 0 })
  submerge(material, water, { key: 'cable' })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.castShadow = true

  const points = Array.from({ length: 6 }, () => new Vector3())
  const curve = new CatmullRomCurve3(points, false, 'centripetal')
  const at = new Vector3()
  const along = new Vector3()
  const side = new Vector3()
  const up = new Vector3()
  const upwards = new Vector3(0, 1, 0.01).normalize()
  return {
    object: mesh,
    update({ time }, pieces) {
      const drone = pieces[0]
      const end = points[5].set(-0.36, 0.1, 0).applyQuaternion(drone.quaternion).add(drone.position)
      points[4].set(-0.75, 0.2, 0).applyQuaternion(drone.quaternion).add(drone.position)
      points[0].set(WINCH[0], WINCH[1] + 0.14, 0.02)
      points[1].set(WINCH[0] + 0.12, WINCH[1] + 0.45, 0.08)
      // A little lighter than water, so the slack hangs upwards and drifts.
      for (const [i, t] of [[2, 0.34], [3, 0.67]] as const) {
        points[i].lerpVectors(points[1], end, t)
        points[i].y += 0.28 * Math.sin(Math.PI * t) + 0.07 * Math.sin(time * 0.4 + i * 1.9)
        points[i].z += 0.12 * Math.sin(time * 0.31 + i * 2.3) - 0.25 * (1 - t)
      }
      for (let i = 0; i < rows; i += 1) {
        curve.getPoint(i / LENGTHWISE, at)
        curve.getTangent(i / LENGTHWISE, along)
        side.crossVectors(along, upwards).normalize()
        up.crossVectors(side, along)
        for (let j = 0; j < AROUND; j += 1) {
          const angle = (j / AROUND) * Math.PI * 2
          const c = Math.cos(angle)
          const s = Math.sin(angle)
          const n = i * AROUND + j
          normals.setXYZ(n, side.x * c + up.x * s, side.y * c + up.y * s, side.z * c + up.z * s)
          positions.setXYZ(n, at.x + normals.getX(n) * THICKNESS, at.y + normals.getY(n) * THICKNESS, at.z + normals.getZ(n) * THICKNESS)
        }
      }
      positions.needsUpdate = true
      normals.needsUpdate = true
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}

export const drone: Fitting = {
  view: { azimuth: 46, elevation: 5, halfWidth: 2.3, target: [0.4, 0.9, 0.4] },
  fixed(shop) {
    const [x, y] = WINCH
    // Winch: drum full of cable between two flanges, on a frame bolted to the deck.
    const across: Point = [0, 0, 1]
    for (const side of [1, -1]) {
      shop.add('frame', aim(turned([[-0.008, 0], [-0.008, 0.17], [0.008, 0.17], [0.008, 0]], 36), [x, y, side * 0.17], across))
      shop.add('frame', pipe([[x - 0.2, y - 0.28, side * 0.22], [x - 0.04, y + 0.02, side * 0.22], [x + 0.04, y + 0.02, side * 0.22], [x + 0.2, y - 0.24, side * 0.22]], 0.018, 0.04, 8))
    }
    shop.add('frame', pipe([[x - 0.2, y - 0.27, -0.24], [x - 0.2, y - 0.27, 0.24]], 0.018), pipe([[x + 0.2, y - 0.23, -0.24], [x + 0.2, y - 0.23, 0.24]], 0.018))
    shop.add('signal', ...Array.from({ length: 12 }, (_, i) => new TorusGeometry(0.128, 0.0135, 6, 32).translate(x, y, -0.148 + i * 0.027)))
    shop.add('frame', aim(turned([[-0.16, 0.118], [0.16, 0.118]], 24), [x, y, 0], across))
    shop.add('aluminium', aim(turned([[0.18, 0], [0.18, 0.06], [0.33, 0.06], [0.34, 0.045], [0.34, 0]], 24), [x, y, 0], across))
    shop.add('steel', aim(boltCircle(8, 0.045, 0.342, 0.006), [x, y, 0], across))
  },
  moving: [
    {
      at: [1.7, 1.95, 1.3],
      build(shop) {
        // Foam that keeps it afloat, on a black frame.
        shop.add('signal', box([0.62, 0.13, 0.42], [-0.01, 0.075, 0], 0.045))
        shop.add('frame', box([0.625, 0.022, 0.425], [-0.01, 0.045, 0], 0.01))
        for (const side of [1, -1]) {
          const z = side * 0.2
          shop.add('frame', pipe([[-0.3, 0, z], [-0.31, -0.28, z], [0.26, -0.28, z], [0.31, -0.2, z], [0.31, 0, z]], 0.013, 0.05, 8))
          shop.add('frame', box([0.05, 0.27, 0.014], [-0.02, -0.13, z], 0.004), box([0.6, 0.03, 0.014], [0, -0.09, z], 0.004))
          shop.add('graphite', box([0.5, 0.02, 0.05], [-0.02, -0.295, z], 0.008))
          // Upright thrusters in wells through the foam.
          shop.add('frame', aim(turned([[-0.034, 0], [-0.034, 0.062], [0, 0.062], [0.012, 0.074], [0.02, 0.07], [0.014, 0.058], [-0.02, 0.055], [-0.03, 0]], 28), [side * 0.14, 0.135, 0], UP))
          shop.add('aluminium', aim(propeller(3, 0.052, 0.012, 0.09), [side * 0.14, 0.133, 0], UP))
        }
        for (const x of [-0.31, 0.26]) shop.add('frame', pipe([[x, -0.28, -0.2], [x, -0.28, 0.2]], 0.012))
        // Watertight tube with the camera behind a dome.
        shop.add('aluminium', turned([[-0.26, 0], [-0.26, 0.07], [-0.24, 0.076], [-0.21, 0.076], [-0.2, 0.066], [0.2, 0.066], [0.21, 0.08], [0.25, 0.08], [0.262, 0.072]], 32).translate(0, -0.1, 0))
        shop.add('rubber', new SphereGeometry(0.068, 24, 12).translate(0.25, -0.1, 0))
        shop.add('aluminium', turned([[-0.2, 0], [-0.2, 0.05], [0.14, 0.05], [0.15, 0]], 24).translate(-0.02, -0.225, 0))
        shop.add('steel', boltCircle(8, 0.074, 0.262, 0.005).translate(0, -0.1, 0))
        for (const { at, axis } of THRUSTERS) {
          shop.add('frame', aim(turned([[-0.035, 0.056], [0, 0.064], [0.035, 0.06], [0.035, 0.053], [-0.035, 0.05], [-0.035, 0.056]], 24), at, axis))
          shop.add('aluminium', aim(turned([[-0.075, 0], [-0.07, 0.018], [-0.02, 0.022], [0.0, 0.016]], 14), at, axis), aim(propeller(3, 0.048, 0.012, 0.08), at, axis))
        }
        for (const { at } of LAMPS) shop.add('frame', box([0.04, 0.018, 0.05], [0.29, -0.03, at[2]], 0.004))
        // Small gripper in front.
        shop.add('steel', pipe([[0.1, -0.24, 0.07], [0.38, -0.24, 0.07]], 0.012), pipe([[0.38, -0.24, 0.07], [0.42, -0.215, 0.07], [0.48, -0.235, 0.07]], 0.006, 0.02, 6), pipe([[0.38, -0.24, 0.07], [0.42, -0.265, 0.07], [0.48, -0.245, 0.07]], 0.006, 0.02, 6))
        shop.add('rubber', cable([[-0.24, -0.1, 0.03], [-0.3, -0.04, 0.03], [-0.32, 0.03, 0.01], [-0.36, 0.1, 0]], 0.011))
        shop.add('white', mergeGeometries([box([0.2, 0.045, 0.003], [-0.02, 0.085, 0.2095], 0.001), box([0.2, 0.045, 0.003], [-0.02, 0.085, -0.2095], 0.001)]))
      },
      lamps: LAMPS,
      move(piece, { time }) {
        piece.position.set(1.7 + 0.28 * Math.sin(time * 0.13), 1.95 + 0.12 * Math.sin(time * 0.21 + 1), 1.3 + 0.24 * Math.sin(time * 0.17 + 2))
        piece.rotation.set(0.03 * Math.sin(time * 0.5), 0.1 + 0.3 * Math.sin(time * 0.11 + 0.4), -0.04 + 0.03 * Math.sin(time * 0.41))
      },
    },
  ],
  extra: tether,
}
