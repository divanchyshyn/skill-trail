import { Color, Mesh } from 'three'
import type { ShaderMaterial } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { lampGlass, lampMaterial } from '../lamps'
import type { Lamp } from '../lamps'
import type { WaterUniforms } from '../waterShader'

/** Lamp glass with a light of its own colour. */
export function colouredGlass(water: WaterUniforms, lamps: readonly Lamp[]): { mesh: Mesh; light: Color; dispose(): void } {
  const light = new Color(0, 0, 0)
  const geometry = mergeGeometries(lamps.map(lampGlass))
  const material: ShaderMaterial = lampMaterial(water, { value: light })
  return {
    mesh: new Mesh(geometry, material),
    light,
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
