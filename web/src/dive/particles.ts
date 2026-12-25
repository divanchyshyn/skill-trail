import { BufferAttribute, BufferGeometry, CustomBlending, OneFactor, Points, ShaderMaterial, Vector3 } from 'three'
import type { IUniform } from 'three'
import { randomFrom, snowTexture } from './textures'
import { LAMP_GLSL, WATER_GLSL } from './waterShader'
import type { LampUniforms, WaterUniforms } from './waterShader'

/**
 * Marine snow: flakes of dead plankton that drift everywhere in the sea. They
 * are what lamps light up in the deep. A fixed box of them travels with the
 * camera and wraps around, so there is always the same number to draw.
 */

const VERTEX = /* glsl */ `
attribute vec4 seed;
uniform vec3 uBoxCentre;
uniform vec3 uBox;
uniform vec3 uDrift;
uniform float uPixels;
uniform float uStreak;
uniform float uFocus;
varying vec3 vLight;
varying vec4 vShape;
${WATER_GLSL}
${LAMP_GLSL}
void main() {
  vec3 wander = 0.05 * sin(uTime * (0.25 + seed.xyz * 0.35) + seed.yzx * 40.0);
  vec3 home = position * uBox + uDrift * (0.85 + 0.3 * seed.w) + wander;
  vec3 low = uBoxCentre - uBox * 0.5;
  vec3 p = low + mod(home - low, uBox);

  vec4 view = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  float dist = length(view.xyz);

  // Millimetres across, with a few larger clumps.
  float size = 0.0021 + 0.0095 * pow(seed.x, 5.0);
  float sharp = size * uPixels / dist;
  float blur = abs(1.0 / dist - 1.0 / uFocus) * 0.0105 * uPixels;
  float across = sqrt(sharp * sharp + blur * blur);
  float drawn = max(across, 1.6);
  float strength = min(sharp * sharp / (drawn * drawn), 1.0);

  float streak = uStreak * uPixels / dist;
  float tall = drawn + abs(streak);
  strength *= drawn / tall;
  gl_PointSize = tall * 2.0;
  vShape = vec4(tall / drawn, floor(seed.y * 4.0), seed.z * 6.2832, smoothstep(4.0, 8.0, sharp) * (1.0 - smoothstep(0.6, 1.2, blur / sharp)));

  vec3 toCamera = normalize(cameraPosition - p);
  vec3 light = waterRadiance(vec3(0.0, 0.55, 0.0)) * 1.1;
  for (int i = 0; i < LAMP_COUNT; i++) {
    vec3 line = p - uLampPosition[i];
    float d = length(line);
    vec3 towards = line / d;
    light += uLampColour[i] * lampCone(i, towards) * exp(-uExtinction * d) / (d * d + 0.25) * 0.9;
  }
  vec3 low2 = (p - low) / uBox;
  vec3 edge = smoothstep(vec3(0.0), vec3(0.08), low2) * smoothstep(vec3(0.0), vec3(0.08), 1.0 - low2);
  float fade = edge.x * edge.y * edge.z * smoothstep(0.35, 0.9, dist);
  vLight = min(light, vec3(3.0)) * strength * fade * exp(-uExtinction * dist) * 2.2;
  if (fade * strength < 0.0004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`

const FRAGMENT = /* glsl */ `
uniform sampler2D uSnow;
varying vec3 vLight;
varying vec4 vShape;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  // The sprite is square; the flake is a streak in it when the boat moves.
  p.x *= vShape.x;
  if (abs(p.x) > 1.0) discard;
  float c = cos(vShape.z);
  float s = sin(vShape.z);
  vec2 q = vShape.x > 1.6 ? p : mat2(c, -s, s, c) * p;
  float body = exp(-3.6 * dot(q, q)) * smoothstep(1.0, 0.7, length(q));
  // Only flakes large and sharp enough to have a shape get one.
  if (vShape.w > 0.01 && vShape.x < 1.6) {
    vec2 cell = clamp(q * 0.5 + 0.5, 0.02, 0.98);
    body = mix(body, texture(uSnow, vec2((vShape.y + cell.x) * 0.25, cell.y)).r, vShape.w);
  }
  gl_FragColor = vec4(vLight * body, 0.0);
}
`

const BOX = new Vector3(15, 17, 15)

export interface Snow {
  points: Points
  /** Moves the flakes past the camera, in metres. */
  drift(x: number, y: number, z: number): void
  update(boxCentre: Vector3, pixelsPerRadian: number, streak: number, focus: number): void
  dispose(): void
}

export function createSnow(water: WaterUniforms, lamps: LampUniforms, count = 5200): Snow {
  const random = randomFrom(401)
  const positions = Float32Array.from({ length: count * 3 }, () => random())
  const seeds = Float32Array.from({ length: count * 4 }, () => random())
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('seed', new BufferAttribute(seeds, 4))

  const texture = snowTexture()
  const uniforms: Record<string, IUniform> = {
    ...water,
    ...lamps,
    uBoxCentre: { value: new Vector3() },
    uBox: { value: BOX },
    uDrift: { value: new Vector3() },
    uPixels: { value: 800 },
    uStreak: { value: 0 },
    uFocus: { value: 7 },
    uSnow: { value: texture },
  }
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
  })
  const points = new Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 10
  const drift = uniforms.uDrift.value as Vector3

  return {
    points,
    drift(x, y, z) {
      // Wrapped by whole boxes so the number never grows large enough to lose precision.
      drift.set((drift.x + x) % (BOX.x * 1000), (drift.y + y) % (BOX.y * 1000), (drift.z + z) % (BOX.z * 1000))
    },
    update(boxCentre, pixelsPerRadian, streak, focus) {
      ;(uniforms.uBoxCentre.value as Vector3).copy(boxCentre)
      uniforms.uPixels.value = pixelsPerRadian
      uniforms.uStreak.value = streak
      uniforms.uFocus.value = focus
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}

