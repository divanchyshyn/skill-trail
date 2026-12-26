import { Color, Group, Matrix4, Object3D, PCFShadowMap, Scene, SpotLight, Vector2, Vector3, WebGLRenderer } from 'three'
import { CameraRig } from './cameraRig'
import { createBreathe } from './breathe'
import { apparentSpeed, depthAt, isComplete, planDescent } from './descent'
import type { Descent } from './descent'
import { createCompany } from './company'
import type { Company } from './company'
import { FrameMeter, nextRenderScale, pixelRatio } from './frameRate'
import { habitat } from './habitat'
import { createOpenWater } from './openWater'
import { createSnow } from './particles'
import { FITTINGS, NAME_VIEW } from './parts'
import type { PartId } from './parts'
import { createPasser } from './passer'
import type { Passer } from './passer'
import { createPicture } from './pipeline'
import { createSeabed, SEABED_DEPTH } from './seabed'
import type { Seabed } from './seabed'
import { createStationInWater } from './stationInWater'
import type { BookStation } from './stationInWater'
import { createSubmarine } from './submarine'
import type { Look } from './submarine'
import { causticTexture, noiseTexture } from './textures'
import { clamp, lampsNeeded, smoothstep, waterAt } from './water'
import { CHASE_LAMP, createLampUniforms, createWaterUniforms } from './waterShader'

export interface DiveOptions {
  /** Where the boat is when the picture appears, in metres. */
  depth: number
  look?: Look
  reducedMotion?: boolean
  /** Called for every whole metre on the way. */
  onDepth?: (depth: number) => void
  /** The boat has come to rest at the depth it was sent to. */
  onArrive?: (depth: number) => void
  /** The animal with this id comes into the picture, or null when it has left. */
  onPass?: (id: string | null) => void
  /** Those of the company that can be seen now, each time that changes. */
  onCompany?: (ids: readonly string[]) => void
  /** The graphics context was lost and could not be used any more. */
  onFailure?: () => void
}

export interface DiveFocus {
  on: PartId | 'name' | 'station' | null
  lift: number
}

export interface Dive {
  /** Travels there. */
  sailTo(depth: number): void
  /** Cuts to it. */
  placeAt(depth: number): void
  /** Who swims by from time to time, or nobody. */
  setPasser(passer: Passer | null): void
  /** Who stays around the boat at this depth. */
  setCompany(company: Company): void
  /** The research station at this depth, or none. */
  setStation(station: BookStation | null): void
  /** Stands still, and costs nothing, while something else is on the screen. */
  setActive(active: boolean): void
  setReducedMotion(reduced: boolean): void
  /** Changes parts, paint and name. Resolves when they are in the picture; if it is asked again meanwhile, only the last look counts. */
  setLook(look: Look): Promise<void>
  /** Turns the camera to a part, the name, the station or the whole boat (null). Without a focus the view is the usual one. */
  setFocus(focus: DiveFocus | null): void
  /** The picture as it is now, as a small image in a data address. */
  snapshot(width: number): string
  dispose(): void
}

const FADE_OUT = 0.25
const FADE_IN = 0.7
/** Between these depths the one shadow-casting light turns from sun into the lamp of the filming vehicle. */
const NO_SUN_DEPTH = 70
/** The boat and the camera need water above them, and the bottom below them. */
const SHALLOWEST = 5
const DEEPEST = SEABED_DEPTH - 2.9

const LED = new Color(1, 0.965, 0.9)

/** This browser or device cannot draw 3D graphics. */
export class WebglUnavailable extends Error {}

/**
 * Builds everything, compiles the shaders and draws the first picture before it
 * resolves. Aborting the signal stops the work and clears up after it.
 */
export async function createDive(container: HTMLElement, options: DiveOptions, signal: AbortSignal): Promise<Dive> {
  const breathe = createBreathe(signal)
  const cleanUp: (() => void)[] = []
  try {
    return await assemble(container, options, breathe, cleanUp)
  } catch (error) {
    cleanUp.reverse().forEach((undo) => undo())
    throw error
  }
}

async function assemble(
  container: HTMLElement,
  options: DiveOptions,
  breathe: () => Promise<void>,
  cleanUp: (() => void)[],
): Promise<Dive> {
  const canvas = document.createElement('canvas')
  const attributes: WebGLContextAttributes = { antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' }
  const context = canvas.getContext('webgl2', attributes)
  if (!context) throw new WebglUnavailable()
  const renderer = new WebGLRenderer({ canvas, context, ...attributes })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.autoClear = false
  container.prepend(canvas)
  cleanUp.push(() => {
    renderer.dispose()
    canvas.remove()
  })
  await breathe()

  const water = createWaterUniforms()
  cleanUp.push(() => {
    water.uNoise.value?.dispose()
    water.uCaustics.value?.dispose()
  })
  water.uNoise.value = await noiseTexture(breathe)
  water.uCaustics.value = await causticTexture(breathe)
  const lamps = createLampUniforms()

  const scene = new Scene()
  const rig = new CameraRig(canvas)
  cleanUp.push(() => rig.dispose())
  const camera = rig.camera

  const openWater = createOpenWater(water, { value: camera.projectionMatrixInverse }, { value: camera.matrixWorld })
  cleanUp.push(() => openWater.dispose())
  scene.add(openWater.mesh)
  const submarine = await createSubmarine(water, breathe)
  cleanUp.push(() => submarine.dispose())
  let worn = options.look ?? { parts: [], name: null }
  // The shaders of everything on the boat are compiled together further down.
  await submarine.wear(worn, async () => undefined, breathe)
  const boat = new Group()
  boat.add(submarine.group)
  scene.add(boat)
  // The bottom is more than a thousand pages away, so it is built only for whoever gets there.
  let seabed: Seabed | null = null
  cleanUp.push(() => seabed?.dispose())
  const snow = createSnow(water, lamps)
  cleanUp.push(() => snow.dispose())
  scene.add(snow.points)
  const passer = createPasser(water, lamps)
  cleanUp.push(() => passer.dispose())
  scene.add(passer.mesh)
  const company = createCompany(water, lamps)
  cleanUp.push(() => company.dispose())
  scene.add(...company.objects)

  const station = createStationInWater(habitat, {
    water,
    breathe,
    keepOff: (metres) => clamp(metres, SHALLOWEST, DEEPEST),
    add: async (what) => {
      await picture.prepare(what, camera, scene)
      scene.add(what)
    },
  })
  cleanUp.push(() => station.dispose())

  // One shadow-casting light plays two parts: the sun near the surface, the
  // filming vehicle's lamp in the deep. In between it is off.
  const key = new SpotLight(0xffffff, 0, 0, 0.17, 0.8, 0)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.bias = -0.0006
  key.shadow.normalBias = 0.02
  key.shadow.radius = 1.6
  key.shadow.autoUpdate = false
  scene.add(key, key.target)

  // The upper pair lights surfaces; all four are visible as beams in the water.
  const beams = submarine.beams.slice(0, 2).map(() => {
    const light = new SpotLight(0xffffff, 0, 0, 0.66, 1, 2)
    scene.add(light, light.target)
    return light
  })

  const picture = createPicture(renderer, water, lamps)
  cleanUp.push(() => picture.dispose())

  let reducedMotion = options.reducedMotion ?? false
  /** Where the boat is said to be. `drawn` is the same, kept off the surface and the bottom. */
  let depth = options.depth
  let drawn = depth
  let plan: Descent | null = null
  let planMs = 0
  let lampPower = 0
  let fade = 1
  let pendingDepth: number | null = null
  let speed = 0
  let cut = false
  let time = 0
  let last: number | null = null
  let frameRequest = 0
  let frames = 0
  let scale = 1
  let slowSince: number | null = null
  let disposed = false
  let active = true
  let shownDepth = Math.round(depth)
  let passing: string | null = null
  let around = ''
  let focus: DiveFocus | null = null
  const meter = new FrameMeter()
  const size = new Vector2()

  const lampsOn = (): boolean => lampsNeeded(pendingDepth ?? depth)

  const resize = (): void => {
    const width = container.clientWidth
    const height = container.clientHeight
    // Hidden, for example while a page is being read.
    if (width === 0 || height === 0) return
    renderer.setPixelRatio(pixelRatio(window.devicePixelRatio, scale))
    renderer.setSize(width, height, false)
    renderer.getDrawingBufferSize(size)
    picture.setSize(size.x, size.y)
    rig.resize(width / height)
  }

  const work = {
    matrix: new Matrix4(),
    position: new Vector3(),
    direction: new Vector3(),
    boxCentre: new Vector3(),
    colour: new Color(),
    marker: new Object3D(),
  }

  /** Puts light, water and boat in the state that belongs to this depth and moment. */
  const arrange = (seconds: number): void => {
    drawn = clamp(depth, SHALLOWEST, DEEPEST)
    const optics = waterAt(drawn)
    water.uTime.value = time
    water.uDepth.value = drawn
    water.uAmbient.value.setRGB(...optics.ambient)
    water.uExtinction.value.set(...optics.extinction)
    water.uFillTint.value.set(...optics.fillTint)
    water.uSunGlow.value = optics.sun * 1.7
    openWater.sky.value = drawn < 60 ? 4.6 * smoothstep(60, 30, drawn) : 0

    const calm = reducedMotion ? 0 : 1
    const pitch = -0.055 * smoothstep(0.3, 3, speed) + 0.012 * Math.sin(time * 0.31) * calm
    boat.position.set(0.05 * Math.sin(time * 0.21) * calm, 0.05 * Math.sin(time * 0.37 + 1) * calm, 0)
    boat.rotation.set(0.014 * Math.sin(time * 0.27 + 2) * calm, 0.012 * Math.sin(time * 0.13) * calm, pitch)
    submarine.update({ time: time * calm, seconds: seconds * calm, sinking: speed, light: lampPower })
    boat.updateMatrixWorld()
    submarine.turnPropellers(seconds * 3.2 * calm, seconds * (1.5 + 12 * smoothstep(0, 3, Math.abs(speed))) * calm)

    rig.update(drawn, seconds, time, calm)

    if (drawn > SEABED_DEPTH - 42) {
      if (!seabed) {
        seabed = createSeabed(water)
        scene.add(seabed.group)
      }
      seabed.group.position.y = drawn - SEABED_DEPTH
    }
    if (seabed) seabed.group.visible = drawn > SEABED_DEPTH - 42

    // Lamps warm up and die down like real ones instead of switching between frames.
    lampPower += ((lampsOn() ? 1 : 0) - lampPower) * (1 - Math.exp(-seconds * 7))
    if (lampPower < 0.002) lampPower = 0
    const lampLight = lampPower * optics.lampGain
    // More lamps on the bow light up a wider and brighter field.
    const extra = submarine.beams.slice(4).reduce((sum, { power, colour }) => (colour ? sum : sum + power), 0)
    for (let i = 0; i < lamps.uLampColour.value.length; i += 1) {
      if (i === CHASE_LAMP) continue
      const beam = i < CHASE_LAMP ? submarine.beams.at(i) : submarine.floods.at(i - CHASE_LAMP - 1)
      if (!beam) {
        lamps.uLampColour.value[i].setRGB(0, 0, 0)
        continue
      }
      const position = lamps.uLampPosition.value[i].copy(beam.from).applyMatrix4(beam.on.matrixWorld)
      const direction = lamps.uLampDirection.value[i].copy(beam.towards).transformDirection(beam.on.matrixWorld)
      const glow = lamps.uLampColour.value[i]
      if (beam.colour) glow.setRGB(...beam.colour)
      else glow.copy(LED)
      glow.multiplyScalar((i < CHASE_LAMP ? 96 : 12) * beam.power * lampLight)
      lamps.uLampCone.value[i].set(Math.cos(beam.spread), Math.cos(beam.spread / 6))
      if (i >= beams.length) continue
      const light = beams[i]
      light.position.copy(position)
      light.target.position.copy(position).add(direction)
      light.target.updateMatrixWorld()
      light.angle = 0.66 + 0.14 * extra
      light.intensity = 430 * lampLight * (1 + 0.5 * extra)
      light.color.copy(LED)
    }
    water.uBeamCentre.value.set(3.6, 0.1, 0).applyMatrix4(boat.matrixWorld)
    water.uBeamGlow.value.copy(LED).multiplyScalar(1.5 * lampLight * (1 + 0.5 * extra))
    submarine.setHullLight(work.colour.copy(LED).multiplyScalar(2.6 * lampLight))
    submarine.setLamps(work.colour.copy(LED).multiplyScalar(15 * lampPower * (0.35 + 0.65 * optics.lampGain)))

    if (drawn < NO_SUN_DEPTH) {
      key.decay = 0
      key.angle = 0.17
      key.position.copy(water.uSunDirection.value).multiplyScalar(34)
      key.target.position.set(-0.6, -0.4, 0)
      key.shadow.camera.near = 20
      key.shadow.camera.far = 48
      key.color.setRGB(...optics.ambient)
      key.color.r *= optics.fillTint[0]
      key.intensity = 30 * optics.sun
      lamps.uLampColour.value[CHASE_LAMP].setRGB(0, 0, 0)
    } else {
      // The filming vehicle carries its lamp up and to the left of the lens, so shadows fall away from the viewer.
      const arrival = smoothstep(NO_SUN_DEPTH, 130, drawn)
      work.position.set(-2.9, 2.6, 0.4).applyMatrix4(camera.matrixWorld)
      key.decay = 2
      key.angle = 0.46
      key.position.copy(work.position)
      // It lights whatever the camera looks at.
      key.target.position.copy(rig.target)
      key.shadow.camera.near = 2
      key.shadow.camera.far = 30
      key.color.copy(LED)
      const away = key.position.length()
      key.intensity = 2.5 * away * away * arrival
      work.direction.copy(key.target.position).sub(key.position).normalize()
      lamps.uLampPosition.value[CHASE_LAMP].copy(key.position)
      lamps.uLampDirection.value[CHASE_LAMP].copy(work.direction)
      lamps.uLampColour.value[CHASE_LAMP].copy(LED).multiplyScalar(key.intensity * 0.07)
      lamps.uLampCone.value[CHASE_LAMP].set(Math.cos(0.46), Math.cos(0.2))
    }
    key.target.updateMatrixWorld()
    work.direction.copy(key.position).sub(key.target.position).normalize()
    submarine.setKeyLight(work.direction, work.colour.copy(key.color).multiplyScalar(Math.min(3, key.intensity)))
    if (frames % 2 === 0) key.shadow.needsUpdate = true

    const resting = plan === null && pendingDepth === null
    const shown = apparentSpeed(speed)
    // A cut to another depth leaves everybody behind.
    const moved = cut ? 1000 : shown * seconds
    cut = false
    station.update(drawn, seconds, resting, reducedMotion)
    const inView = passer.update(
      { camera, target: rig.target, depth: drawn, resting, still: reducedMotion },
      seconds,
    )
    const nearby = company.update(
      { camera, target: rig.target, depth: drawn, resting, rise: moved, still: reducedMotion },
      seconds,
    )
    // So close to a station, an animal would only be a blur in front of it.
    if (focus?.on === 'station') passer.mesh.visible = false
    company.setVisible(!focus)
    if (nearby.join() !== around) options.onCompany?.(nearby)
    around = nearby.join()
    if (inView !== passing) options.onPass?.(inView)
    passing = inView

    const drift = reducedMotion ? 0.12 : 1
    snow.drift(-0.045 * seconds * drift, (shown - 0.018 * drift) * seconds, 0.02 * seconds * drift)
    camera.getWorldDirection(work.direction)
    work.boxCentre.copy(camera.position).addScaledVector(work.direction, 6.5)
    const pixelsPerRadian = size.y / (2 * Math.tan((camera.fov * Math.PI) / 360))
    snow.update(work.boxCentre, pixelsPerRadian, shown / 48, camera.position.distanceTo(rig.target))
  }

  const report = (): void => {
    const next = Math.round(depth)
    if (next === shownDepth) return
    shownDepth = next
    options.onDepth?.(next)
  }

  const advance = (seconds: number): void => {
    const before = depth
    let arrived = false
    if (plan) {
      planMs += seconds * 1000
      const wanted = depthAt(plan, planMs)
      if (reducedMotion) {
        if (wanted !== depth && pendingDepth === null) pendingDepth = wanted
      } else {
        depth = wanted
      }
      if (isComplete(plan, planMs) && pendingDepth === null) {
        depth = plan.to
        plan = null
        arrived = true
      }
    }
    speed = seconds > 0 && pendingDepth === null ? (depth - before) / seconds : 0

    if (pendingDepth !== null) {
      fade -= seconds / FADE_OUT
      if (fade <= 0) {
        fade = 0
        cut = Math.abs(pendingDepth - depth) > 5
        depth = pendingDepth
        pendingDepth = null
        speed = 0
        lampPower = lampsOn() ? 1 : 0
      }
    } else if (fade < 1) {
      fade = Math.min(1, fade + seconds / FADE_IN)
    }
    report()
    if (arrived) options.onArrive?.(depth)
  }

  const draw = (): void => {
    const optics = waterAt(drawn)
    picture.render(scene, camera, {
      shafts: optics.shafts,
      noise: optics.noise,
      fade: smoothstep(0, 1, fade),
      keyLight: key,
    })
  }

  const tick = (now: number): void => {
    frameRequest = requestAnimationFrame(tick)
    const seconds = last === null ? 0 : Math.min(0.1, (now - last) / 1000)
    last = now
    time += seconds
    frames += 1
    meter.push(now)

    advance(seconds)
    arrange(seconds)
    draw()

    if (frames % 30 === 0) {
      const rate = meter.read()
      // Give the first seconds a pass; then three slow readings in a row lower the resolution.
      if (rate.lowest !== null && nextRenderScale(scale, rate.current) !== scale) {
        slowSince ??= now
        if (now - slowSince > 1500) {
          scale = nextRenderScale(scale, rate.current)
          slowSince = null
          resize()
        }
      } else {
        slowSince = null
      }
    }
  }

  const run = (): void => {
    if (disposed || !active || document.hidden || frameRequest !== 0) return
    last = null
    frameRequest = requestAnimationFrame(tick)
  }
  const pause = (): void => {
    cancelAnimationFrame(frameRequest)
    frameRequest = 0
  }
  const onVisibility = (): void => (document.hidden ? pause() : run())
  const onLost = (event: Event): void => {
    event.preventDefault()
    pause()
    options.onFailure?.()
  }
  document.addEventListener('visibilitychange', onVisibility)
  canvas.addEventListener('webglcontextlost', onLost)
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  cleanUp.push(() => {
    disposed = true
    pause()
    observer.disconnect()
    document.removeEventListener('visibilitychange', onVisibility)
    canvas.removeEventListener('webglcontextlost', onLost)
  })
  resize()

  // Everything a descent needs is compiled and sent to the graphics chip now, so nothing stutters on the way down.
  lampPower = lampsOn() ? 1 : 0
  arrange(0)
  await picture.prepare(scene, camera)
  await breathe()
  for (const texture of submarine.textures()) {
    renderer.initTexture(texture)
    await breathe()
  }
  draw()
  await breathe()
  run()

  const turn = (): void => {
    if (!focus) return rig.look(null)
    const { on, lift } = focus
    const view = on === 'station' ? station.view() : on === 'name' ? NAME_VIEW : on && FITTINGS[on].view
    rig.look({ view, lift })
  }

  let wanted = worn
  let dressing: Promise<void> | null = null

  return {
    sailTo(next) {
      plan = planDescent(pendingDepth ?? depth, next)
      planMs = 0
      if (reducedMotion) planMs = plan.durationMs
    },
    placeAt(next) {
      plan = null
      pendingDepth = next
    },
    setPasser(next) {
      passer.set(next)
    },
    setCompany(next) {
      company.set(next)
    },
    setStation(next) {
      station.set(next)
      if (focus?.on === 'station') turn()
    },
    setActive(next) {
      active = next
      if (active) {
        resize()
        run()
      } else {
        pause()
      }
    },
    setReducedMotion(reduced) {
      reducedMotion = reduced
      if (reduced && plan) planMs = plan.durationMs
    },
    setLook(look) {
      wanted = look
      dressing ??= (async () => {
        try {
          while (worn !== wanted) {
            const next = wanted
            await submarine.wear(next, (part) => picture.prepare(part, camera, scene), breathe)
            worn = next
          }
        } finally {
          dressing = null
        }
      })()
      return dressing
    },
    setFocus(next) {
      focus = next
      turn()
    },
    snapshot(width) {
      // A drawing buffer keeps its content only until the browser shows it, so draw and copy in one go.
      draw()
      const copy = document.createElement('canvas')
      copy.width = width
      copy.height = Math.max(1, Math.round((width * size.y) / size.x))
      copy.getContext('2d')?.drawImage(canvas, 0, 0, copy.width, copy.height)
      return copy.toDataURL('image/webp', 0.72)
    },
    dispose() {
      cleanUp.reverse().forEach((undo) => undo())
      cleanUp.length = 0
    },
  }
}
