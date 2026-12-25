import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial } from 'three'
import type { IUniform } from 'three'
import { WATER_GLSL } from './waterShader'
import type { WaterUniforms } from './waterShader'

/**
 * Everything behind the boat: open water in every direction, and the waves
 * seen from below. Steeper than about 49 degrees the sky shines through the
 * surface; flatter than that it mirrors the dark water underneath.
 */
const VERTEX = /* glsl */ `
varying vec3 vRay;
uniform mat4 uUnproject;
uniform mat4 uCameraWorld;
void main() {
  vec4 eye = uUnproject * vec4(position.xy, 0.5, 1.0);
  vRay = mat3(uCameraWorld) * (eye.xyz / eye.w);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`

const FRAGMENT = /* glsl */ `
varying vec3 vRay;
uniform float uSky;
${WATER_GLSL}

// Wind waves from many directions, each one sharpening the next, as slopes.
vec2 slope(vec2 p, float reach) {
  vec2 sum = vec2(0.0);
  float number = 0.62;
  float weight = 0.115;
  float heading = 0.4;
  for (int i = 0; i < 12; i++) {
    vec2 along = vec2(cos(heading), sin(heading));
    float phase = dot(along, p) * number + uTime * sqrt(9.8 * number) * 0.8;
    float crest = exp(sin(phase) - 1.0);
    float rise = crest * cos(phase);
    sum += along * rise * weight * exp(-reach * number * 0.0058);
    p += (along * rise * 0.42 + vec2(0.31, -0.17)) / number;
    number *= 1.31;
    weight *= 0.97;
    // Mostly with the wind, spread to both sides of it.
    heading = 0.4 + 1.15 * sin(float(i) * 2.4 + 1.0);
  }
  return sum;
}

void main() {
  vec3 dir = normalize(vRay);
  vec3 colour = waterRadiance(dir);
  if (uSky > 0.001 && dir.y > 0.03) {
    float reach = (uDepth - cameraPosition.y) / dir.y;
    vec2 at = cameraPosition.xz + dir.xz * reach;
    vec2 tilt = slope(at, reach);
    vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y));
    float cosine = dot(dir, n);
    float sine = 1.33 * sqrt(max(0.0, 1.0 - cosine * cosine));
    float window = 1.0 - smoothstep(0.88, 1.06, sine);
    vec3 below = waterRadiance(reflect(dir, -n)) * 0.8;
    vec3 out1 = normalize(dir * 1.33 + n * (sqrt(max(0.0, 1.0 - sine * sine)) - 1.33 * cosine));
    float sun = pow(max(dot(out1, normalize(uSunDirection * vec3(1.5, 1.0, 1.5))), 0.0), 60.0);
    vec3 above = vec3(0.86, 1.0, 1.05) * uSky * (0.65 + 0.6 * out1.y + 7.0 * sun);
    colour = throughWater(mix(below, above, window), dir, reach);
  }
  gl_FragColor = vec4(colour, 1.0);
}
`

export interface OpenWater {
  mesh: Mesh
  sky: IUniform<number>
  dispose(): void
}

export function createOpenWater(water: WaterUniforms, unproject: IUniform, cameraWorld: IUniform): OpenWater {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  const sky = { value: 0 }
  const material = new ShaderMaterial({
    uniforms: { ...water, uSky: sky, uUnproject: unproject, uCameraWorld: cameraWorld },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    depthWrite: false,
    depthTest: false,
  })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = -10
  return {
    mesh,
    sky,
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
