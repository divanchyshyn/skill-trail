import { Color, Group, Matrix4, Object3D, PCFShadowMap, Scene, SpotLight, Vector2, Vector3, WebGLRenderer } from 'three'
import { CameraRig } from './cameraRig'
import { apparentSpeed, depthAt, isComplete, planDescent, STOPS } from './descent'
import type { DescentPlan } from './descent'
import { FrameMeter, nextRenderScale, pixelRatio } from './frameRate'
import type { FrameRate } from './frameRate'
import { createOpenWater } from './openWater'
import { createSnow } from './particles'
import { createPicture } from './pipeline'
import { createSeabed, SEABED_DEPTH } from './seabed'
import { createSubmarine } from './submarine'
import { causticTexture, noiseTexture } from './textures'
import { lampsNeeded, smoothstep, waterAt } from './water'
import { createLampUniforms, createWaterUniforms } from './waterShader'

/** What the instruments show. */
export interface DiveReading {
  depth: number
  heading: number
  lampsOn: boolean
  diving: boolean
}

export interface DiveOptions {
  reducedMotion?: boolean
  onReading?: (reading: DiveReading) => void
  onFrameRate?: (rate: FrameRate, pixels: { width: number; height: number }) => void
  /** The graphics context was lost and could not be used any more. */
  onFailure?: () => void
}

export interface Dive {
  /** Compiles the shaders; the first picture is shown after this. */
  start(): Promise<void>
  dive(): void
  halt(): void
  jumpTo(depth: number): void
  setLamps(on: boolean): void
  setReducedMotion(reduced: boolean): void
  dispose(): void
}

const FADE_OUT = 0.25
const FADE_IN = 0.7
/** Between these depths the one shadow-casting light turns from sun into the lamp of the filming vehicle. */
const NO_SUN_DEPTH = 112
const HEADING = 42

const LED = new Color(1, 0.965, 0.9)

/** This browser or device cannot draw 3D graphics. */
export class WebglUnavailable extends Error {}

export function createDive(container: HTMLElement, options: DiveOptions = {}): Dive {
  const canvas = document.createElement('canvas')
  const attributes: WebGLContextAttributes = { antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' }
  const context = canvas.getContext('webgl2', attributes)
  if (!context) throw new WebglUnavailable()
  const renderer = new WebGLRenderer({ canvas, context, ...attributes })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.autoClear = false
  container.prepend(canvas)

  const water = createWaterUniforms()
  water.uNoise.value = noiseTexture()
  water.uCaustics.value = causticTexture()
  const lamps = createLampUniforms()

  const scene = new Scene()
  const rig = new CameraRig(canvas)
  const camera = rig.camera

  const openWater = createOpenWater(water, { value: camera.projectionMatrixInverse }, { value: camera.matrixWorld })
  scene.add(openWater.mesh)
  const submarine = createSubmarine(water)
  const boat = new Group()
  boat.add(submarine.group)
  scene.add(boat)
  const seabed = createSeabed(water)
  scene.add(seabed.group)
  const snow = createSnow(water, lamps)
  scene.add(snow.points)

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

  let reducedMotion = options.reducedMotion ?? false
  let depth: number = STOPS[0]
  let plan: DescentPlan | null = null
  let planMs = 0
  let lampChoice: boolean | null = null
  let lampPower = 0
  let fade = 0
  let pendingDepth: number | null = null
  let speed = 0
  let time = 0
  let last: number | null = null
  let frameRequest = 0
  let frames = 0
  let scale = 1
  let slowSince: number | null = null
  let disposed = false
  let started = false
  let reading = ''
  const meter = new FrameMeter()
  const size = new Vector2()

  const lampsOn = (): boolean => lampChoice ?? lampsNeeded(pendingDepth ?? depth)

  const resize = (): void => {
    const width = Math.max(1, container.clientWidth)
    const height = Math.max(1, container.clientHeight)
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
    const optics = waterAt(depth)
    water.uTime.value = time
    water.uDepth.value = depth
    water.uAmbient.value.setRGB(...optics.ambient)
    water.uExtinction.value.set(...optics.extinction)
    water.uFillTint.value.set(...optics.fillTint)
    water.uSunGlow.value = optics.sun * 1.7
    openWater.sky.value = depth < 60 ? 4.6 * smoothstep(60, 30, depth) : 0

    const calm = reducedMotion ? 0 : 1
    const pitch = -0.055 * smoothstep(0.3, 3, speed) + 0.012 * Math.sin(time * 0.31) * calm
    boat.position.set(0.05 * Math.sin(time * 0.21) * calm, 0.05 * Math.sin(time * 0.37 + 1) * calm, 0)
    boat.rotation.set(0.014 * Math.sin(time * 0.27 + 2) * calm, 0.012 * Math.sin(time * 0.13) * calm, pitch)
    boat.updateMatrixWorld()
    submarine.turnPropellers(seconds * 3.2 * calm, seconds * (1.5 + 12 * smoothstep(0, 3, Math.abs(speed))) * calm)

    rig.update(depth, seconds, time, calm)

    seabed.group.visible = depth > SEABED_DEPTH - 42
    seabed.group.position.y = depth - SEABED_DEPTH

    // Lamps warm up and die down like real ones instead of switching between frames.
    lampPower += ((lampsOn() ? 1 : 0) - lampPower) * (1 - Math.exp(-seconds * 7))
    if (lampPower < 0.002) lampPower = 0
    const lampLight = lampPower * optics.lampGain
    submarine.beams.forEach(({ from, towards }, i) => {
      const position = lamps.uLampPosition.value[i].copy(from).applyMatrix4(boat.matrixWorld)
      const direction = lamps.uLampDirection.value[i].copy(towards).transformDirection(boat.matrixWorld)
      const upper = i < beams.length
      lamps.uLampColour.value[i].copy(LED).multiplyScalar((upper ? 130 : 70) * lampLight)
      lamps.uLampCone.value[i].set(Math.cos(upper ? 0.6 : 0.5), Math.cos(0.1))
      if (!upper) return
      const light = beams[i]
      light.position.copy(position)
      light.target.position.copy(position).add(direction)
      light.target.updateMatrixWorld()
      light.intensity = 430 * lampLight
      light.color.copy(LED)
    })
    water.uBeamCentre.value.set(3.6, 0.1, 0).applyMatrix4(boat.matrixWorld)
    water.uBeamGlow.value.copy(LED).multiplyScalar(1.5 * lampLight)
    submarine.setLamps(work.colour.copy(LED).multiplyScalar(15 * lampPower * (0.35 + 0.65 * optics.lampGain)))

    const chase = lamps.uLampColour.value.length - 1
    if (depth < NO_SUN_DEPTH) {
      key.decay = 0
      key.angle = 0.17
      key.position.copy(water.uSunDirection.value).multiplyScalar(34)
      key.target.position.set(-0.6, -0.4, 0)
      key.shadow.camera.near = 20
      key.shadow.camera.far = 48
      key.color.setRGB(...optics.ambient)
      key.color.r *= optics.fillTint[0]
      key.intensity = 30 * optics.sun
      lamps.uLampColour.value[chase].setRGB(0, 0, 0)
    } else {
      // The filming vehicle carries its lamp up and to the left of the lens, so shadows fall away from the viewer.
      const arrival = smoothstep(NO_SUN_DEPTH, 260, depth)
      work.position.set(-2.9, 2.6, 0.4).applyMatrix4(camera.matrixWorld)
      key.decay = 2
      key.angle = 0.46
      key.position.copy(work.position)
      key.target.position.set(0.1, -0.3, 0)
      key.shadow.camera.near = 2
      key.shadow.camera.far = 30
      key.color.copy(LED)
      const away = key.position.length()
      key.intensity = 2.5 * away * away * arrival
      work.direction.copy(key.target.position).sub(key.position).normalize()
      lamps.uLampPosition.value[chase].copy(key.position)
      lamps.uLampDirection.value[chase].copy(work.direction)
      lamps.uLampColour.value[chase].copy(LED).multiplyScalar(key.intensity * 0.12)
      lamps.uLampCone.value[chase].set(Math.cos(0.46), Math.cos(0.2))
    }
    key.target.updateMatrixWorld()
    work.direction.copy(key.position).sub(key.target.position).normalize()
    submarine.setKeyLight(work.direction, work.colour.copy(key.color).multiplyScalar(Math.min(3, key.intensity)))
    if (frames % 2 === 0) key.shadow.needsUpdate = true

    const shown = apparentSpeed(speed)
    const drift = reducedMotion ? 0.12 : 1
    snow.drift(-0.045 * seconds * drift, (shown - 0.018 * drift) * seconds, 0.02 * seconds * drift)
    camera.getWorldDirection(work.direction)
    work.boxCentre.copy(camera.position).addScaledVector(work.direction, 6.5)
    const pixelsPerRadian = size.y / (2 * Math.tan((camera.fov * Math.PI) / 360))
    snow.update(work.boxCentre, pixelsPerRadian, shown / 48, camera.position.distanceTo(rig.target))
  }

  const report = (): void => {
    const heading = (HEADING + 3 * Math.sin(time * 0.13) * (reducedMotion ? 0 : 1) + 360) % 360
    const next: DiveReading = {
      depth: Math.round(depth),
      heading: Math.round(heading),
      lampsOn: lampsOn(),
      diving: plan !== null,
    }
    const signature = JSON.stringify(next)
    if (signature !== reading) {
      reading = signature
      options.onReading?.(next)
    }
  }

  const advance = (seconds: number): void => {
    const before = depth
    if (plan) {
      planMs += seconds * 1000
      const wanted = depthAt(plan, planMs)
      if (reducedMotion) {
        if (wanted !== depth && pendingDepth === null) pendingDepth = wanted
      } else {
        depth = wanted
      }
      if (isComplete(plan, planMs) && pendingDepth === null) plan = null
    }
    speed = seconds > 0 && pendingDepth === null ? (depth - before) / seconds : 0

    if (pendingDepth !== null) {
      fade -= seconds / FADE_OUT
      if (fade <= 0) {
        fade = 0
        depth = pendingDepth
        pendingDepth = null
        speed = 0
        lampPower = lampsOn() ? 1 : 0
      }
    } else if (fade < 1) {
      fade = Math.min(1, fade + seconds / FADE_IN)
    }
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
    picture.render(scene, camera, {
      shafts: waterAt(depth).shafts,
      noise: waterAt(depth).noise,
      fade: smoothstep(0, 1, fade),
      exposure: 1,
      keyLight: key,
    })
    report()

    if (frames % 30 === 0) {
      const rate = meter.read()
      options.onFrameRate?.(rate, { width: size.x, height: size.y })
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
    if (disposed || !started || document.hidden || frameRequest !== 0) return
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
  resize()

  return {
    async start() {
      // Everything the dive will need is compiled now, so nothing stutters on the way down.
      seabed.group.visible = true
      arrange(0)
      seabed.group.visible = true
      await picture.prepare(scene, camera)
      if (disposed) return
      started = true
      report()
      run()
    },
    dive() {
      const from = depth >= STOPS[STOPS.length - 1] ? STOPS[0] : depth
      plan = planDescent(from, STOPS[STOPS.length - 1], { reducedMotion })
      planMs = 0
      lampChoice = null
      if (from !== depth) pendingDepth = from
    },
    halt() {
      plan = null
    },
    jumpTo(next) {
      plan = null
      lampChoice = null
      pendingDepth = next
    },
    setLamps(on) {
      lampChoice = on
    },
    setReducedMotion(reduced) {
      reducedMotion = reduced
      plan = null
    },
    dispose() {
      disposed = true
      pause()
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('webglcontextlost', onLost)
      rig.dispose()
      submarine.dispose()
      seabed.dispose()
      snow.dispose()
      openWater.dispose()
      picture.dispose()
      water.uNoise.value?.dispose()
      water.uCaustics.value?.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}
