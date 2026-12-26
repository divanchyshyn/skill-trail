import {
  BufferAttribute,
  BufferGeometry,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
} from 'three'
import type { IUniform, Object3D, PerspectiveCamera, SpotLight, WebGLRenderer } from 'three'
import { LAMP_GLSL, WATER_GLSL } from './waterShader'
import type { LampUniforms, WaterUniforms } from './waterShader'

/**
 * From rendered scene to camera picture:
 * 1. the scene, in linear light, with depth;
 * 2. light scattered by the water itself (lamp beams, sun shafts), at half size;
 * 3. that scattered light smoothed, because it is sampled sparsely;
 * 4. glare around bright spots, at a quarter size and below;
 * 5. lens and sensor: slight barrel distortion, vignette, film curve, grain.
 */

const SCREEN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const VOLUME_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSceneDepth;
uniform mat4 uUnproject;
uniform mat4 uCameraWorld;
uniform vec2 uNearFar;
uniform float uShafts;
uniform float uScatter;
uniform highp sampler2DShadow uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowed;
${WATER_GLSL}
${LAMP_GLSL}

float ordered(vec2 p) {
  p = floor(p);
  return fract(p.x * 0.5 + p.y * p.y * 0.75);
}

float inOpen(vec3 p) {
  vec4 at = uShadowMatrix * vec4(p, 1.0);
  vec3 q = at.xyz / at.w;
  if (uShadowed < 0.5 || any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0;
  return texture(uShadowMap, vec3(q.xy, q.z - 0.002));
}

void main() {
  vec4 eye = uUnproject * vec4(vUv * 2.0 - 1.0, 0.5, 1.0);
  vec3 ray = normalize(eye.xyz / eye.w);
  vec3 dir = normalize(mat3(uCameraWorld) * ray);
  vec3 origin = uCameraWorld[3].xyz;

  float depth = texture(uSceneDepth, vUv).r * 2.0 - 1.0;
  float viewZ = 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - depth * (uNearFar.y - uNearFar.x));
  float reach = min(viewZ / -ray.z, 34.0);

  // Neighbouring pixels sample at 16 different offsets. The smoothing pass
  // averages exactly one such block, so few steps look like sixteen times as many.
  float jitter = ordered(0.5 * gl_FragCoord.xy) * 0.25 + ordered(gl_FragCoord.xy) + 0.03125;
  vec3 sum = vec3(0.0);

  if (uShafts > 0.002) {
    const int STEPS = 9;
    float towardsSun = max(dot(dir, uSunDirection), 0.0);
    float phase = 0.35 + 1.5 * pow(towardsSun, 3.0);
    float stride = min(reach, 24.0) / float(STEPS);
    for (int i = 0; i < STEPS; i++) {
      float t = (float(i) + jitter) * stride;
      vec3 p = origin + dir * t;
      vec2 at = surfacePoint(p) * 0.062;
      float a = textureLod(uCaustics, at + vec2(0.004, 0.0025) * uTime, 1.5).r;
      float b = textureLod(uCaustics, at * 0.63 + 0.31 - vec2(0.0022, 0.003) * uTime, 1.0).r;
      float shaft = smoothstep(0.03, 0.20, a * b * 1.35);
      sum += shaft * inOpen(p) * exp(-uExtinction * t) * stride * phase;
    }
    sum *= uAmbient * uShafts * 0.62;
  }

  for (int i = 0; i < LAMP_COUNT; i++) {
    if (uLampColour[i].g < 0.001) continue;
    // Samples are placed evenly in angle as seen from the lamp, so they gather where the beam is bright.
    vec3 toLamp = uLampPosition[i] - origin;
    float nearest = dot(toLamp, dir);
    float away = max(length(toLamp - dir * nearest), 0.04);
    float from = atan(-nearest / away);
    float to = atan((reach - nearest) / away);
    const int STEPS = 5;
    vec3 beam = vec3(0.0);
    for (int s = 0; s < STEPS; s++) {
      float t = nearest + away * tan(mix(from, to, (float(s) + jitter) / float(STEPS)));
      vec3 p = origin + dir * t;
      vec3 line = p - uLampPosition[i];
      float d = length(line);
      float cone = lampCone(i, line / d);
      if (cone <= 0.0) continue;
      // Silt is never spread evenly.
      float murk = 0.65 + 0.7 * textureLod(uCaustics, p.xz * 0.05 + p.y * 0.07 + uTime * 0.004, 4.0).r * 4.0 * 0.5;
      float open = i == CHASE_LAMP ? inOpen(p) : 1.0;
      // A reflector sends its light far ahead instead of spreading it just in front of the glass.
      float glare = i == CHASE_LAMP ? smoothstep(0.5, 3.0, d) : 1.9 * d * d / ((d + 0.6) * (d + 0.6));
      beam += cone * murk * open * glare * exp(-uExtinction * (d + t));
    }
    sum += beam * uLampColour[i] * (to - from) / (away * float(STEPS)) * uScatter;
  }
  gl_FragColor = vec4(sum, 1.0);
}
`

/** Four taps on texel corners average a 4 by 4 block, exactly the size of the sampling pattern. */
const SMOOTH_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uTexel;
void main() {
  gl_FragColor = 0.25 * (
    texture(uSource, vUv + vec2(-1.0, -1.0) * uTexel) + texture(uSource, vUv + vec2(1.0, -1.0) * uTexel) +
    texture(uSource, vUv + vec2(-1.0, 1.0) * uTexel) + texture(uSource, vUv + vec2(1.0, 1.0) * uTexel));
}
`

const GLARE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uFirst;
vec3 tap(vec2 offset) {
  vec3 c = texture(uSource, vUv + offset * uTexel).rgb;
  if (uFirst > 0.5) {
    c = min(c, vec3(24.0));
    c = max(c - 0.75, 0.0);
    c /= 1.0 + 0.10 * max(c.r, max(c.g, c.b));
  }
  return c;
}
void main() {
  vec3 sum = tap(vec2(0.0)) * 4.0;
  sum += tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0));
  gl_FragColor = vec4(sum / 8.0, 1.0);
}
`

const GLARE_UP_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSource;
uniform sampler2D uFiner;
uniform vec2 uTexel;
void main() {
  vec3 sum = vec3(0.0);
  sum += texture(uSource, vUv + vec2(-2.0, 0.0) * uTexel).rgb + texture(uSource, vUv + vec2(2.0, 0.0) * uTexel).rgb;
  sum += texture(uSource, vUv + vec2(0.0, -2.0) * uTexel).rgb + texture(uSource, vUv + vec2(0.0, 2.0) * uTexel).rgb;
  sum += 2.0 * (texture(uSource, vUv + vec2(-1.0, 1.0) * uTexel).rgb + texture(uSource, vUv + vec2(1.0, 1.0) * uTexel).rgb);
  sum += 2.0 * (texture(uSource, vUv + vec2(-1.0, -1.0) * uTexel).rgb + texture(uSource, vUv + vec2(1.0, -1.0) * uTexel).rgb);
  gl_FragColor = vec4(sum / 12.0 + texture(uFiner, vUv).rgb, 1.0);
}
`

const PICTURE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSceneColour;
uniform sampler2D uVolume;
uniform sampler2D uGlare;
uniform vec2 uVolumeTexel;
uniform float uAspect;
uniform float uFrame;
uniform float uNoiseLevel;
uniform float uFade;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// Stephen Hill's fit of the ACES film curve.
vec3 film(vec3 c) {
  const mat3 into = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 back = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  c = into * c;
  vec3 a = c * (c + 0.0245786) - 0.000090537;
  vec3 b = c * (0.983729 * c + 0.4329510) + 0.238081;
  return clamp(back * (a / b), 0.0, 1.0);
}

vec2 lens(vec2 centred, float amount) {
  vec2 round = vec2(centred.x * uAspect, centred.y) / max(1.0, uAspect);
  float edge = (min(uAspect, 1.0) * min(uAspect, 1.0) + 1.0) * 0.25;
  return 0.5 + centred * (1.0 - amount * (edge - dot(round, round)));
}

void main() {
  vec2 centred = vUv - 0.5;
  vec2 at = lens(centred, 0.16);
  float rim = dot(centred, centred);

  vec3 colour;
  colour.g = texture(uSceneColour, at).g;
  vec2 fringe = centred * rim * 0.006;
  colour.r = texture(uSceneColour, at - fringe).r;
  colour.b = texture(uSceneColour, at + fringe).b;

  vec2 o = uVolumeTexel;
  colour += 0.25 * (
    texture(uVolume, at + vec2(-0.5, -0.5) * o).rgb + texture(uVolume, at + vec2(0.5, -0.5) * o).rgb +
    texture(uVolume, at + vec2(0.5, 0.5) * o).rgb + texture(uVolume, at + vec2(-0.5, 0.5) * o).rgb);
  colour += texture(uGlare, at).rgb * 0.11;

  colour *= 1.0 - 0.95 * rim;
  colour = film(colour) * uFade;
  colour = mix(12.92 * colour, 1.055 * pow(colour, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, colour));

  vec2 seed = gl_FragCoord.xy + 61.7 * mod(uFrame, 64.0);
  float grain = hash(seed) + hash(seed + 17.3) - 1.0;
  vec3 tinted = vec3(hash(seed + 3.1), hash(seed + 7.7), hash(seed + 11.9)) - 0.5;
  float luma = dot(colour, vec3(0.3, 0.59, 0.11));
  float level = mix(0.010, 0.030, uNoiseLevel) * (1.0 - 0.55 * luma);
  colour += (grain * 0.75 + tinted * 0.8) * level;
  // Sensors never reach pure black.
  colour = colour * 0.985 + vec3(0.006, 0.008, 0.011) * uFade;
  gl_FragColor = vec4(colour, 1.0);
}
`

export interface Picture {
  /**
   * Compiles shaders without blocking the page, so nothing freezes later: those
   * of the whole scene and the camera picture, or of one thing about to join it.
   */
  prepare(what: Object3D, camera: PerspectiveCamera, joins?: Scene): Promise<void>
  setSize(width: number, height: number): void
  render(scene: Scene, camera: PerspectiveCamera, view: PictureSettings): void
  dispose(): void
}

export interface PictureSettings {
  shafts: number
  noise: number
  fade: number
  keyLight: SpotLight
}

export function createPicture(renderer: WebGLRenderer, water: WaterUniforms, lamps: LampUniforms): Picture {
  const gl = renderer.getContext()
  const canHoldLight =
    gl.getExtension('EXT_color_buffer_float') !== null || gl.getExtension('EXT_color_buffer_half_float') !== null
  const type = canHoldLight ? HalfFloatType : UnsignedByteType

  const target = (samples = 0): WebGLRenderTarget =>
    new WebGLRenderTarget(4, 4, { type, samples, depthBuffer: samples > 0, minFilter: LinearFilter, magFilter: LinearFilter })

  const main = target(4)
  main.depthTexture = new DepthTexture(4, 4)
  main.depthTexture.minFilter = NearestFilter
  main.depthTexture.magFilter = NearestFilter
  const volume = target()
  const smooth = target()
  const down = [target(), target(), target(), target()]
  const up = [target(), target(), target()]

  const screen = new BufferGeometry()
  screen.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const stage = new Scene()
  const pass = (fragmentShader: string, uniforms: Record<string, IUniform>): ShaderMaterial =>
    new ShaderMaterial({ vertexShader: SCREEN_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending })

  const volumePass = pass(VOLUME_FRAGMENT, {
    ...water,
    ...lamps,
    uSceneDepth: { value: main.depthTexture },
    uUnproject: { value: new Matrix4() },
    uCameraWorld: { value: new Matrix4() },
    uNearFar: { value: new Vector2(0.1, 100) },
    uShafts: { value: 0 },
    uScatter: { value: 0.005 },
    uShadowMap: { value: null },
    uShadowMatrix: { value: new Matrix4() },
    uShadowed: { value: 0 },
  })
  const smoothPass = pass(SMOOTH_FRAGMENT, { uSource: { value: volume.texture }, uTexel: { value: new Vector2() } })
  const glarePass = pass(GLARE_FRAGMENT, { uSource: { value: null }, uTexel: { value: new Vector2() }, uFirst: { value: 0 } })
  const glareUpPass = pass(GLARE_UP_FRAGMENT, { uSource: { value: null }, uFiner: { value: null }, uTexel: { value: new Vector2() } })
  const picturePass = pass(PICTURE_FRAGMENT, {
    uSceneColour: { value: main.texture },
    uVolume: { value: smooth.texture },
    uGlare: { value: up[0].texture },
    uVolumeTexel: { value: new Vector2() },
    uAspect: { value: 1 },
    uFrame: { value: 0 },
    uNoiseLevel: { value: 0 },
    uFade: { value: 1 },
  })
  const quad = new Mesh(screen, picturePass)
  quad.frustumCulled = false
  stage.add(quad)

  const run = (material: ShaderMaterial, to: WebGLRenderTarget | null): void => {
    quad.material = material
    renderer.setRenderTarget(to)
    renderer.render(stage, flat)
  }

  let frame = 0
  const all = [main, volume, smooth, ...down, ...up]

  const passes: readonly (readonly [ShaderMaterial, WebGLRenderTarget | null])[] = [
    [volumePass, volume],
    [smoothPass, smooth],
    [glarePass, down[0]],
    [glareUpPass, up[0]],
    [picturePass, null],
  ]

  return {
    async prepare(what, camera, joins) {
      // Shaders differ by where they draw to, so the target has to be set while compiling.
      const compile = (object: Object3D, through: PerspectiveCamera | OrthographicCamera, to: WebGLRenderTarget | null, into?: Scene): Promise<unknown> => {
        renderer.setRenderTarget(to)
        const done = renderer.compileAsync(object, through, into)
        renderer.setRenderTarget(null)
        return done
      }
      if (joins) {
        await compile(what, camera, main, joins)
        return
      }
      const waiting = [compile(what, camera, main)]
      for (const [material, to] of passes) {
        quad.material = material
        waiting.push(compile(stage, flat, to))
      }
      await Promise.all(waiting)
    },
    setSize(width, height) {
      main.setSize(width, height)
      const half = [Math.ceil(width / 2), Math.ceil(height / 2)] as const
      volume.setSize(half[0], half[1])
      smooth.setSize(half[0], half[1])
      ;(smoothPass.uniforms.uTexel.value as Vector2).set(1 / half[0], 1 / half[1])
      ;(picturePass.uniforms.uVolumeTexel.value as Vector2).set(1 / half[0], 1 / half[1])
      picturePass.uniforms.uAspect.value = width / height
      down.forEach((step, i) => step.setSize(Math.max(2, width >> (i + 2)), Math.max(2, height >> (i + 2))))
      up.forEach((step, i) => step.setSize(Math.max(2, width >> (i + 2)), Math.max(2, height >> (i + 2))))
    },
    render(scene, camera, view) {
      frame += 1
      renderer.setRenderTarget(main)
      renderer.clear()
      renderer.render(scene, camera)

      const v = volumePass.uniforms
      ;(v.uUnproject.value as Matrix4).copy(camera.projectionMatrixInverse)
      ;(v.uCameraWorld.value as Matrix4).copy(camera.matrixWorld)
      ;(v.uNearFar.value as Vector2).set(camera.near, camera.far)
      v.uShafts.value = view.shafts
      const shadow = view.keyLight.shadow
      v.uShadowMap.value = shadow.map?.depthTexture ?? null
      ;(v.uShadowMatrix.value as Matrix4).copy(shadow.matrix)
      v.uShadowed.value = shadow.map ? 1 : 0
      run(volumePass, volume)
      run(smoothPass, smooth)

      const g = glarePass.uniforms
      down.forEach((step, i) => {
        const source = i === 0 ? main : down[i - 1]
        g.uSource.value = source.texture
        ;(g.uTexel.value as Vector2).set(1 / source.width, 1 / source.height)
        g.uFirst.value = i === 0 ? 1 : 0
        run(glarePass, step)
      })
      const h = glareUpPass.uniforms
      for (let i = up.length - 1; i >= 0; i -= 1) {
        const source = i === up.length - 1 ? down[i + 1] : up[i + 1]
        h.uSource.value = source.texture
        h.uFiner.value = down[i].texture
        ;(h.uTexel.value as Vector2).set(1 / source.width, 1 / source.height)
        run(glareUpPass, up[i])
      }

      const p = picturePass.uniforms
      p.uFrame.value = frame
      p.uNoiseLevel.value = view.noise
      p.uFade.value = view.fade
      run(picturePass, null)
    },
    dispose() {
      all.forEach((item) => item.dispose())
      passes.forEach(([material]) => material.dispose())
      screen.dispose()
    },
  }
}

