import { Color, ShaderChunk, Vector2, Vector3 } from 'three'
import type { IUniform, MeshStandardMaterial, Texture } from 'three'

/**
 * One description of the water, shared by every shader in the scene: hull,
 * seabed, particles, light beams and the open water behind them. Sharing the
 * uniform objects keeps them in step without copying values around.
 */
export interface WaterUniforms {
  [name: string]: IUniform
  uTime: IUniform<number>
  uDepth: IUniform<number>
  uAmbient: IUniform<Color>
  uFillTint: IUniform<Vector3>
  uExtinction: IUniform<Vector3>
  uSunDirection: IUniform<Vector3>
  uSunGlow: IUniform<number>
  uCaustics: IUniform<Texture | null>
  uNoise: IUniform<Texture | null>
  uBeamCentre: IUniform<Vector3>
  uBeamGlow: IUniform<Color>
}

export function createWaterUniforms(): WaterUniforms {
  return {
    uTime: { value: 0 },
    uDepth: { value: 15 },
    uAmbient: { value: new Color(0, 0, 0) },
    uFillTint: { value: new Vector3(1, 1, 1) },
    uExtinction: { value: new Vector3(0.1, 0.06, 0.05) },
    uSunDirection: { value: new Vector3(-0.34, 0.84, 0.4).normalize() },
    uSunGlow: { value: 0 },
    uCaustics: { value: null },
    uNoise: { value: null },
    uBeamCentre: { value: new Vector3(4, -0.4, 0) },
    uBeamGlow: { value: new Color(0, 0, 0) },
  }
}

/** The scene keeps the submarine at the origin, so the surface is at y = uDepth. */
export const WATER_GLSL = /* glsl */ `
uniform float uTime;
uniform float uDepth;
uniform vec3 uAmbient;
uniform vec3 uExtinction;
uniform vec3 uSunDirection;
uniform float uSunGlow;
uniform sampler2D uCaustics;

// Light arriving from open water in a direction: bright from above, dark from below.
vec3 waterRadiance(vec3 dir) {
  float up = dir.y;
  vec3 tint = mix(vec3(0.55, 0.80, 1.0), vec3(1.25, 1.12, 1.0), smoothstep(-0.7, 0.9, up));
  float towardsSun = max(dot(dir, uSunDirection), 0.0);
  float lobe = 0.55 * pow(towardsSun, 5.0) + 1.1 * pow(towardsSun, 28.0);
  // The blue that stays in the deep comes from all around, more than daylight does.
  float fall = mix(1.55, 0.9, smoothstep(40.0, 160.0, uDepth));
  return uAmbient * tint * (exp(fall * up - 0.1) + uSunGlow * lobe);
}

vec3 throughWater(vec3 colour, vec3 dir, float dist) {
  vec3 kept = exp(-uExtinction * dist);
  return colour * kept + waterRadiance(dir) * (1.0 - kept);
}

vec2 surfacePoint(vec3 p) {
  return p.xz + uSunDirection.xz * ((uDepth - p.y) / uSunDirection.y);
}

float caustics(vec3 p) {
  vec2 at = surfacePoint(p) * 0.42;
  float a = texture(uCaustics, at + vec2(0.021, 0.013) * uTime).r;
  float b = texture(uCaustics, at * 1.13 + vec2(0.37, 0.11) - vec2(0.017, 0.019) * uTime).r;
  return min(a, b) * 6.0;
}
`

export interface WaterMaterialOptions {
  /** Geometry carries `ao` and `surf` attributes from the submarine builder. */
  baked?: boolean
  /** Extra GLSL run after the base colour is known; may change diffuseColor and grime. */
  colour?: string
  /** Extra GLSL that may change the shading normal. */
  relief?: string
  /** Extra GLSL that may add to the light that falls on it: irradiance and radiance. */
  light?: string
  /** Extra GLSL that may change the finished picture. */
  finish?: string
  /** Declarations needed by `colour` and `relief`. */
  declarations?: string
  uniforms?: Record<string, IUniform>
  key: string
}

/**
 * Puts a standard physically based material under water: ambient light comes
 * from the water itself instead of an environment map, lamp light loses colour
 * on the way to the surface it hits, the sun is broken up by the waves, and the
 * result is seen through the water between it and the camera.
 */
export function submerge(
  material: MeshStandardMaterial,
  water: WaterUniforms,
  options: WaterMaterialOptions,
): void {
  if (options.baked) material.defines = { ...material.defines, BAKED: '' }

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, water, options.uniforms)

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vWorld;
        varying vec3 vLocal;
        varying vec3 vLocalNormal;
        varying vec3 vWorldNormal;
        #ifdef BAKED
          attribute float ao;
          attribute vec2 surf;
          varying float vAo;
          varying vec2 vSurf;
        #endif`,
      )
      .replace(
        '#include <fog_vertex>',
        /* glsl */ `
        #ifdef USE_INSTANCING
          vec4 submerged = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          vWorldNormal = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal;
        #else
          vec4 submerged = modelMatrix * vec4(transformed, 1.0);
          vWorldNormal = mat3(modelMatrix) * objectNormal;
        #endif
        vWorld = submerged.xyz;
        vLocal = transformed;
        vLocalNormal = objectNormal;
        #ifdef BAKED
          vAo = ao;
          vSurf = surf;
        #endif`,
      )

    const lights = ShaderChunk.lights_pars_begin.replace(
      'light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );',
      /* glsl */ `
      light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );
      if (spotLight.decay > 0.0) light.color *= exp(-uExtinction * lightDistance);
      else light.color *= caustics(vWorld);`,
    )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vWorld;
        varying vec3 vLocal;
        varying vec3 vLocalNormal;
        varying vec3 vWorldNormal;
        #ifdef BAKED
          varying float vAo;
          varying vec2 vSurf;
        #endif
        uniform sampler2D uNoise;
        uniform vec3 uBeamCentre;
        uniform vec3 uBeamGlow;
        uniform vec3 uFillTint;
        ${WATER_GLSL}
        ${options.declarations ?? ''}`,
      )
      .replace('#include <lights_pars_begin>', lights)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float occlusion = 1.0;
        float roughShift = 0.0;
        vec3 indoors = vec3(0.0);
        #ifdef BAKED
          occlusion = clamp(vAo, 0.0, 1.0);
        #endif
        ${options.colour ?? ''}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
        #ifdef BAKED
          roughnessFactor *= vSurf.x;
        #endif
        roughnessFactor = clamp(roughnessFactor + roughShift, 0.08, 1.0);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        /* glsl */ `#include <metalnessmap_fragment>
        #ifdef BAKED
          metalnessFactor *= vSurf.y;
        #endif`,
      )
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${options.relief ?? ''}`)
      .replace(
        '#include <lights_fragment_maps>',
        /* glsl */ `
        vec3 worldNormal = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix);
        vec3 worldView = normalize(cameraPosition - vWorld);
        vec3 mirrored = reflect(-worldView, worldNormal);
        vec3 fill = waterRadiance(worldNormal * 0.8) * uFillTint;
        irradiance += PI * fill * occlusion + indoors;

        // Lamp light scattered back from the water in front of the bow.
        vec3 toBeam = uBeamCentre - vWorld;
        float beamDistance = dot(toBeam, toBeam);
        float facing = dot(worldNormal, toBeam * inversesqrt(beamDistance));
        irradiance += uBeamGlow * occlusion * smoothstep(-0.7, 1.0, facing) / (1.0 + beamDistance);

        float gloss = 1.0 - material.roughness;
        float horizon = mix(1.0, occlusion, 0.8);
        vec3 seen = mix(fill, waterRadiance(mirrored), gloss * gloss);
        radiance += seen * horizon;
        vec3 lobe = normalize(toBeam);
        radiance += uBeamGlow * 0.5 * pow(max(dot(mirrored, lobe), 0.0), 2.0 + 14.0 * gloss) * horizon / (1.0 + beamDistance);
        ${options.light ?? ''}`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `#include <opaque_fragment>
        vec3 sightLine = vWorld - cameraPosition;
        float sightDistance = length(sightLine);
        gl_FragColor.rgb = throughWater(gl_FragColor.rgb, sightLine / sightDistance, sightDistance);
        ${options.finish ?? ''}`,
      )
      .replace('#include <fog_fragment>', '')
  }
  material.customProgramCacheKey = () => `dive-${options.key}`
}

/** Wear and grime that needs no unwrapping: two projections of a tiling noise. */
export const GRIME_GLSL = /* glsl */ `
  vec4 sideNoise = texture(uNoise, vLocal.xy * 0.37);
  vec4 topNoise = texture(uNoise, vLocal.xz * 0.41);
  vec4 wear = mix(sideNoise, topNoise, smoothstep(0.5, 0.8, abs(vLocalNormal.y)));
  vec4 fine = texture(uNoise, (vLocal.xy + vLocal.zz) * 2.3);
  float dirt = smoothstep(0.45, 0.85, wear.r * 0.75 + fine.g * 0.35);
  diffuseColor.rgb *= 1.0 - 0.34 * dirt - 0.10 * fine.b;
  roughShift += 0.20 * dirt + 0.10 * (fine.r - 0.5);
`

/** Four lamps on the bow and room for three on parts, the one on the filming vehicle, then the floodlights along the boat. */
export const CHASE_LAMP = 7
export const LAMP_COUNT = 11

export interface LampUniforms {
  [name: string]: IUniform
  uLampPosition: IUniform<Vector3[]>
  uLampDirection: IUniform<Vector3[]>
  uLampColour: IUniform<Color[]>
  /** Cosines of the outer and inner cone angle. */
  uLampCone: IUniform<Vector2[]>
}

export function createLampUniforms(): LampUniforms {
  const each = <T,>(make: () => T): T[] => Array.from({ length: LAMP_COUNT }, make)
  return {
    uLampPosition: { value: each(() => new Vector3()) },
    uLampDirection: { value: each(() => new Vector3(1, 0, 0)) },
    uLampColour: { value: each(() => new Color(0, 0, 0)) },
    uLampCone: { value: each(() => new Vector2(0.8, 0.9)) },
  }
}

export const LAMP_GLSL = /* glsl */ `
#define LAMP_COUNT ${LAMP_COUNT}
#define CHASE_LAMP ${CHASE_LAMP}
uniform vec3 uLampPosition[LAMP_COUNT];
uniform vec3 uLampDirection[LAMP_COUNT];
uniform vec3 uLampColour[LAMP_COUNT];
uniform vec2 uLampCone[LAMP_COUNT];

float lampCone(int index, vec3 towards) {
  return smoothstep(uLampCone[index].x, uLampCone[index].y, dot(towards, uLampDirection[index]));
}
`
