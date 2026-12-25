import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
} from 'three'
import type { Texture } from 'three'
import type { Breathe } from './breathe'

/** Everything here is computed once at start-up; nothing is downloaded. */

export function randomFrom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Smooth noise that repeats without a seam, summed over octaves, scaled to 0..1. */
export function tilingNoise(size: number, cells: number, octaves: number, seed: number, ridged = false): Float32Array {
  const out = new Float32Array(size * size)
  const random = randomFrom(seed)
  let amplitude = 1
  for (let octave = 0; octave < octaves; octave += 1) {
    const grid = cells << octave
    if (grid > size) break
    const lattice = Float32Array.from({ length: grid * grid }, () => random())
    for (let y = 0; y < size; y += 1) {
      const gy = (y / size) * grid
      const y0 = Math.floor(gy)
      const fy = gy - y0
      const sy = fy * fy * (3 - 2 * fy)
      const row0 = y0 * grid
      const row1 = ((y0 + 1) % grid) * grid
      for (let x = 0; x < size; x += 1) {
        const gx = (x / size) * grid
        const x0 = Math.floor(gx)
        const fx = gx - x0
        const sx = fx * fx * (3 - 2 * fx)
        const x1 = (x0 + 1) % grid
        const top = lattice[row0 + x0] * (1 - sx) + lattice[row0 + x1] * sx
        const bottom = lattice[row1 + x0] * (1 - sx) + lattice[row1 + x1] * sx
        const value = top * (1 - sy) + bottom * sy
        out[y * size + x] += amplitude * (ridged ? 1 - Math.abs(value * 2 - 1) : value)
      }
    }
    amplitude *= 0.5
  }
  let min = Infinity
  let max = -Infinity
  for (const value of out) {
    if (value < min) min = value
    if (value > max) max = value
  }
  for (let i = 0; i < out.length; i += 1) out[i] = (out[i] - min) / (max - min)
  return out
}

function tiling(data: Uint8Array<ArrayBuffer>, size: number): DataTexture {
  const texture = new DataTexture(data, size, size, RGBAFormat)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

/** Four unrelated noises, one per channel, from broad to fine. */
export async function noiseTexture(breathe: Breathe, size = 256): Promise<DataTexture> {
  const layers: Float32Array[] = []
  for (const [cells, octaves, seed, ridged] of [[4, 6, 11], [6, 6, 23, true], [32, 3, 37], [3, 4, 41]] as const) {
    layers.push(tilingNoise(size, cells, octaves, seed, ridged))
    await breathe()
  }
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i += 1) {
    for (let channel = 0; channel < 4; channel += 1) data[i * 4 + channel] = layers[channel][i] * 255
  }
  return tiling(data, size)
}

/**
 * The light pattern waves throw on whatever is below them. Computed the way it
 * happens: a grid of light rays is bent by a wavy surface and counted where it
 * lands.
 */
export async function causticTexture(breathe: Breathe, size = 256): Promise<DataTexture> {
  const random = randomFrom(5)
  const rays = size * 2
  const waves = Array.from({ length: 11 }, () => {
    const angle = random() * Math.PI * 2
    const frequency = 2 + random() * 5
    const kx = Math.round(Math.cos(angle) * frequency)
    const ky = Math.round(Math.sin(angle) * frequency)
    const k = Math.hypot(kx, ky) || 1
    const phase = random() * Math.PI * 2
    const bend = 0.03 / Math.pow(k, 0.55)
    // Whole waves fit the texture, so the slope repeats and can be looked up.
    const slope = Float32Array.from({ length: rays }, (_, i) => (Math.cos((i / rays) * Math.PI * 2 + phase) * bend) / 3.2)
    return { kx, ky, slope }
  })
  const energy = new Float32Array(size * size)
  const alongX = new Float32Array(rays)
  const alongY = new Float32Array(rays)
  for (let ry = 0; ry < rays; ry += 1) {
    alongX.fill(0)
    alongY.fill(0)
    for (const { kx, ky, slope } of waves) {
      const step = (kx + rays) % rays
      let at = (((ky * ry) % rays) + rays) % rays
      for (let rx = 0; rx < rays; rx += 1) {
        alongX[rx] += slope[at] * kx
        alongY[rx] += slope[at] * ky
        at += step
        if (at >= rays) at -= rays
      }
    }
    for (let rx = 0; rx < rays; rx += 1) {
      const x = rx / rays + alongX[rx]
      const y = ry / rays + alongY[rx]
      const px = (((x % 1) + 1) % 1) * size
      const py = (((y % 1) + 1) % 1) * size
      const x0 = Math.floor(px) % size
      const y0 = Math.floor(py) % size
      const fx = px - Math.floor(px)
      const fy = py - Math.floor(py)
      const x1 = (x0 + 1) % size
      const y1 = (y0 + 1) % size
      energy[y0 * size + x0] += (1 - fx) * (1 - fy)
      energy[y0 * size + x1] += fx * (1 - fy)
      energy[y1 * size + x0] += (1 - fx) * fy
      energy[y1 * size + x1] += fx * fy
    }
    if (ry % 16 === 0) await breathe()
  }
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i += 1) {
    const value = Math.min(255, (energy[i] / 4) * 56)
    data[i * 4] = value
    data[i * 4 + 1] = value
    data[i * 4 + 2] = value
    data[i * 4 + 3] = 255
  }
  return tiling(data, size)
}

/** Turns heights into surface normals. Wraps at the edges when the height field tiles. */
export function normalsFromHeight(height: Float32Array, width: number, rows: number, strength: number): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(width * rows * 4)
  for (let y = 0; y < rows; y += 1) {
    const above = ((y + 1) % rows) * width
    const below = ((y - 1 + rows) % rows) * width
    for (let x = 0; x < width; x += 1) {
      const right = y * width + ((x + 1) % width)
      const left = y * width + ((x - 1 + width) % width)
      const nx = (height[left] - height[right]) * strength
      const ny = (height[below + x] - height[above + x]) * strength
      const scale = 127.5 / Math.sqrt(nx * nx + ny * ny + 1)
      const at = (y * width + x) * 4
      data[at] = nx * scale + 127.5
      data[at + 1] = ny * scale + 127.5
      data[at + 2] = scale + 127.5
      data[at + 3] = 255
    }
  }
  return data
}

/** Silt with faint current ripples and small pits: normal in rgb, tone in alpha. */
export function siltTexture(size = 512): DataTexture {
  const broad = tilingNoise(size, 4, 7, 71)
  const pits = tilingNoise(size, 40, 3, 83)
  const fine = tilingNoise(size, 64, 3, 89)
  const height = new Float32Array(size * size)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = y * size + x
      const ripple = Math.sin(((x * 9 + y * 3) / size) * Math.PI * 2 + broad[i] * 9)
      height[i] = broad[i] * 0.8 + ripple * 0.012 + Math.pow(fine[i], 6) * 0.16 - Math.pow(pits[i], 5) * 0.4
    }
  }
  const data = normalsFromHeight(height, size, size, 26)
  for (let i = 0; i < size * size; i += 1) data[i * 4 + 3] = 255 * (0.35 + 0.65 * broad[i] - 0.35 * Math.pow(pits[i], 4) + 0.2 * Math.pow(fine[i], 6))
  return tiling(data, size)
}

/** Soft specks and torn flakes of marine snow, four variants side by side. */
export function snowTexture(cell = 64): Texture {
  const random = randomFrom(97)
  const canvas = document.createElement('canvas')
  canvas.width = cell * 4
  canvas.height = cell
  const paint = canvas.getContext('2d')
  if (paint) {
    paint.globalCompositeOperation = 'lighter'
    for (let variant = 0; variant < 4; variant += 1) {
      const blobs = [1, 5, 9, 7][variant]
      paint.save()
      paint.beginPath()
      paint.rect(variant * cell, 0, cell, cell)
      paint.clip()
      for (let i = 0; i < blobs; i += 1) {
        const spread = variant === 0 ? 0 : cell * 0.17
        const along = variant === 3 ? (i / blobs - 0.5) * cell * 0.5 : (random() - 0.5) * 2 * spread
        const x = variant * cell + cell / 2 + along
        const y = cell / 2 + (random() - 0.5) * 2 * spread * (variant === 3 ? 0.35 : 1)
        const radius = variant === 0 ? cell * 0.46 : cell * (0.1 + random() * 0.16)
        const glow = paint.createRadialGradient(x, y, 0, x, y, radius)
        const strength = variant === 0 ? 1 : 0.35 + random() * 0.4
        glow.addColorStop(0, `rgba(255,255,255,${strength})`)
        glow.addColorStop(0.45, `rgba(255,255,255,${strength * 0.45})`)
        glow.addColorStop(1, 'rgba(255,255,255,0)')
        paint.fillStyle = glow
        paint.fillRect(variant * cell, 0, cell, cell)
      }
      paint.restore()
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  return texture
}

export function canvasTexture(canvas: HTMLCanvasElement, colour: boolean): CanvasTexture {
  const texture = new CanvasTexture(canvas)
  if (colour) texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  texture.minFilter = LinearMipmapLinearFilter
  return texture
}
