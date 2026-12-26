import { AdditiveBlending, DoubleSide, Group, Mesh, ShaderMaterial } from 'three'
import { box } from '../assembly'
import { aim, boltCircle, cable, pipe, skin, turned } from '../geometry'
import type { Point } from '../geometry'
import { WATER_GLSL } from '../waterShader'
import type { WaterUniforms } from '../waterShader'
import type { Extra, Fitting } from './fitting'

/** Draws a thin line of green light over whatever lies ahead, and measures its shape. Green travels far in water. */
const HEAD: Point = [1.9, -0.93, 0]
const REACH = 6
const HALF_ANGLE = 0.5

const SHEET_VERTEX = /* glsl */ `
varying vec2 vAt;
varying vec3 vWorld;
void main() {
  vAt = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const SHEET_FRAGMENT = /* glsl */ `
varying vec2 vAt;
varying vec3 vWorld;
uniform float uLight;
uniform sampler2D uNoise;
${WATER_GLSL}
void main() {
  float along = vAt.x * ${REACH.toFixed(1)};
  float dist = length(vWorld - cameraPosition);
  // Silt drifts through the sheet and lights up in it.
  float silt = 0.5 * texture(uNoise, vWorld.xz * 0.16 + vec2(0.006, 0.004) * uTime).r
             + 0.5 * texture(uNoise, vWorld.xz * 0.55 - vec2(0.010, 0.007) * uTime).g;
  float side = abs(vAt.y * 2.0 - 1.0);
  float edge = smoothstep(1.0, 0.96, side) * (1.0 + 1.6 * smoothstep(0.93, 0.97, side));
  float power = edge * (0.25 + 1.1 * silt) * smoothstep(1.0, 0.5, vAt.x) / (0.35 + along);
  vec3 kept = exp(-uExtinction * (dist + along));
  gl_FragColor = vec4(vec3(0.05, 1.0, 0.22) * kept * power * uLight * 0.62, 1.0);
}
`

function sheet(water: WaterUniforms): Extra {
  const geometry = skin((u, v, out) => {
    const angle = (v * 2 - 1) * HALF_ANGLE
    out.set(Math.cos(angle) * u * REACH, 0, Math.sin(angle) * u * REACH)
  }, 1, 24)
  const light = { value: 0 }
  const material = new ShaderMaterial({
    uniforms: { ...water, uLight: light },
    vertexShader: SHEET_VERTEX,
    fragmentShader: SHEET_FRAGMENT,
    blending: AdditiveBlending,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
  })
  const object = new Group()
  object.add(new Mesh(geometry, material))
  return {
    object,
    update({ light: lamps }, [head]) {
      light.value = lamps
      object.visible = lamps > 0
      object.position.copy(head.position)
      object.quaternion.copy(head.quaternion)
      object.translateX(0.13)
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}

export const laserScanner: Fitting = {
  view: { azimuth: 22, elevation: 22, halfWidth: 2.1, target: [1.9, -0.5, 0] },
  fixed(shop) {
    shop.add('frame', pipe([[1.86, -1.0, -0.12], [1.9, -0.93, -0.12], [1.9, -0.93, 0.12], [1.86, -1.0, 0.12]], 0.014, 0.03, 8))
    shop.add('rubber', cable([[1.8, -0.93, 0], [1.68, -0.95, 0.03], [1.5, -1.08, 0.06], [1.2, -1.05, 0.06]], 0.009))
  },
  moving: [
    {
      at: HEAD,
      build(shop) {
        shop.add('white', turned([[-0.12, 0], [-0.12, 0.05], [-0.1, 0.066], [0.08, 0.066], [0.09, 0.06]], 28))
        shop.add('aluminium', turned([[0.08, 0.06], [0.08, 0.074], [0.12, 0.074], [0.126, 0.066], [0.126, 0.04], [0.115, 0.036]], 28))
        shop.add('rubber', box([0.02, 0.014, 0.09], [0.118, 0, 0], 0.004))
        shop.add('steel', boltCircle(8, 0.056, 0.126, 0.005))
        shop.add('orange', aim(turned([[-0.05, 0.067], [-0.045, 0.0695], [-0.015, 0.0695], [-0.01, 0.067]], 28), [0, 0, 0]))
      },
      move(piece, { time }) {
        piece.rotation.z = -0.2 + 0.14 * Math.sin(time * 0.55)
      },
    },
  ],
  extra: sheet,
}
