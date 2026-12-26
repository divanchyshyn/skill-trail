import { Group, Mesh } from 'three'
import type { BufferGeometry, Material } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Assembly, shadeEvenly } from '../assembly'
import type { Breathe } from '../breathe'
import { addLampBody, beamOf, lampGlass } from '../lamps'
import type { Beam } from '../lamps'
import type { Surroundings } from '../occlusion'
import type { WaterUniforms } from '../waterShader'
import type { Fitting, Moment, PartLamp } from './fitting'

export interface MountedPart {
  group: Group
  beams: readonly Beam[]
  /** The solid pieces, for new paint. */
  solids: readonly BufferGeometry[]
  update(moment: Moment): void
  dispose(): void
}

export interface MountingKit {
  water: WaterUniforms
  solid: Material
  glass: Material
  surroundings: Surroundings
}

/** Builds a part and hangs it in a group of its own, in the boat's frame. */
export async function mountPart(fitting: Fitting, kit: MountingKit, breathe: Breathe): Promise<MountedPart> {
  const group = new Group()
  const beams: Beam[] = []
  const solids: BufferGeometry[] = []
  const glasses: BufferGeometry[] = []

  const addBeam = (lamp: PartLamp, on: Group): void => {
    if (lamp.power) beams.push({ ...beamOf(lamp, on, lamp.power, lamp.spread ?? 0.6), colour: lamp.colour })
  }
  const hang = (on: Group, shop: Assembly, lamps: readonly PartLamp[] = []): BufferGeometry | null => {
    lamps.forEach((lamp) => addLampBody(shop, lamp))
    let solid: BufferGeometry | null = null
    if (!shop.empty) {
      solid = shop.weld()
      const mesh = new Mesh(solid, kit.solid)
      mesh.castShadow = true
      mesh.receiveShadow = true
      on.add(mesh)
      solids.push(solid)
    }
    if (lamps.length > 0) {
      const glass = mergeGeometries(lamps.map(lampGlass))
      on.add(new Mesh(glass, kit.glass))
      glasses.push(glass)
    }
    lamps.forEach((lamp) => addBeam(lamp, on))
    return solid
  }

  const still = new Assembly()
  fitting.fixed?.(still)
  const fixed = hang(group, still, fitting.lamps)
  fitting.beams?.forEach((lamp) => addBeam(lamp, group))
  if (fixed) await kit.surroundings.bake([fixed], breathe, false)
  await breathe()

  const pieces: Group[] = []
  for (const piece of fitting.moving ?? []) {
    const shop = new Assembly()
    piece.build(shop)
    const holder = new Group()
    holder.position.set(...piece.at)
    const solid = hang(holder, shop, piece.lamps)
    if (solid) shadeEvenly(solid)
    ;(piece.on === undefined ? group : pieces[piece.on]).add(holder)
    pieces.push(holder)
    await breathe()
  }

  const extra = fitting.extra?.(kit.water)
  if (extra) group.add(extra.object)

  return {
    group,
    beams,
    solids,
    update(moment) {
      fitting.moving?.forEach((piece, i) => piece.move?.(pieces[i], moment))
      extra?.update(moment, pieces)
    },
    dispose() {
      ;[...solids, ...glasses].forEach((geometry) => geometry.dispose())
      extra?.dispose()
      group.removeFromParent()
    },
  }
}
