import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat } from 'three'
import type { Texture } from 'three'
import type { Breathe } from './breathe'
import { canvasTexture, normalsFromHeight, randomFrom } from './textures'

/**
 * Paint, panel gaps, fasteners, stencils and wear for the main body.
 *
 * The body is unwrapped with its length along the canvas and its girth down it:
 * the starboard side is the lower half (upright), the port side the upper half
 * (upside down), and the top deck runs through the middle.
 */

/** The colours of the boat. */
export interface Livery {
  hull: string
  /** Below the waterline stripe. */
  keel: string
  /** Waterline stripe, tail band, tail fins. */
  accent: string
  sail: string
  sailNumber: string
  lettering: string
  tanks: string
  /** A wide and a narrow slanted stripe across the bow. */
  stripes: readonly [wide: string, narrow: string] | null
}

const WHITE: Livery = {
  hull: '#dedbd2',
  keel: '#33393d',
  accent: '#c4511c',
  sail: '#c4511c',
  sailNumber: '#ece8dd',
  lettering: '#23282b',
  tanks: '#dedbd2',
  stripes: null,
}
const YELLOW: Livery = {
  hull: '#dc9c0e',
  keel: '#1f2325',
  accent: '#1f2325',
  sail: '#dc9c0e',
  sailNumber: '#1f2325',
  lettering: '#1f2325',
  tanks: '#dc9c0e',
  stripes: null,
}

export function liveryOf({ yellow, striped }: { yellow: boolean; striped: boolean }): Livery {
  const coat = yellow ? YELLOW : WHITE
  if (!striped) return coat
  return { ...coat, stripes: yellow ? ['#1f2325', '#e6e1d4'] : ['#c4511c', '#23282b'] }
}

const LETTERS = '"Helvetica Neue", Arial, sans-serif'
const CALL_SIGN = 'DYP 01'

type Paint = CanvasRenderingContext2D

function context(width: number, height: number): Paint | null {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d', { willReadFrequently: false })
}

/** Runs the same drawing for both sides of the boat, so lettering reads correctly on each. */
function bothSides(paint: Paint, width: number, height: number, draw: (port: boolean) => void): void {
  paint.save()
  paint.translate(0, height / 2)
  draw(false)
  paint.restore()
  paint.save()
  paint.translate(width, height / 2)
  paint.rotate(Math.PI)
  draw(true)
  paint.restore()
}

/** Shading relief from a grey drawing: dark is cut in, light stands out. */
async function reliefTexture(relief: Paint, width: number, rows: number, strength: number, breathe: Breathe): Promise<Texture> {
  const pixels = relief.getImageData(0, 0, width, rows).data
  const height = new Float32Array(width * rows)
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < width; column += 1) {
      // Canvas rows run downwards, texture rows upwards.
      height[(rows - 1 - row) * width + column] = pixels[(row * width + column) * 4] / 255
    }
    if (row % 64 === 0) await breathe()
  }
  const normals = normalsFromHeight(height, width, rows, strength)
  await breathe()
  const normal = new DataTexture(normals, width, rows, RGBAFormat)
  normal.magFilter = LinearFilter
  normal.minFilter = LinearMipmapLinearFilter
  normal.generateMipmaps = true
  normal.anisotropy = 8
  normal.needsUpdate = true
  return normal
}

/** The fairing around the hatch, unrolled: aft edge in the middle, port to the left of it, starboard to the right. */
const SAIL = { width: 2048, rows: 384 }

function sailPanels(paint: Paint, gap: string, screw: string): void {
  const { width, rows } = SAIL
  paint.strokeStyle = gap
  paint.lineWidth = rows * 0.011
  for (const side of [0.12, 0.36, 0.64, 0.88]) {
    paint.beginPath()
    paint.moveTo(width * side, rows * 0.14)
    paint.lineTo(width * side, rows)
    paint.stroke()
    for (let i = 0; i < 9; i += 1) {
      paint.fillStyle = screw
      paint.beginPath()
      paint.arc(width * side + rows * 0.035, rows * (0.22 + i * 0.08), rows * 0.009, 0, Math.PI * 2)
      paint.fill()
    }
  }
  paint.fillStyle = gap
  for (let i = 0; i < 5; i += 1) {
    for (const side of [0.4, 0.545]) {
      paint.beginPath()
      paint.roundRect(width * side, rows * (0.38 + i * 0.075), width * 0.055, rows * 0.03, rows * 0.015)
      paint.fill()
    }
  }
}

export async function sailRelief(breathe: Breathe): Promise<Texture | null> {
  const { width, rows } = SAIL
  const relief = context(width / 2, rows / 2)
  if (!relief) return null
  relief.fillStyle = 'rgb(150,150,150)'
  relief.fillRect(0, 0, width / 2, rows / 2)
  relief.scale(0.5, 0.5)
  sailPanels(relief, 'rgb(45,45,45)', 'rgb(185,185,185)')
  return reliefTexture(relief, width / 2, rows / 2, 2, breathe)
}

export function sailPaint(livery: Livery): Texture | null {
  const { width, rows } = SAIL
  const colour = context(width, rows)
  if (!colour) return null
  const random = randomFrom(733)
  colour.fillStyle = livery.sail
  colour.fillRect(0, 0, width, rows)
  // Dark top so the crew are not dazzled when the hatch is open.
  colour.fillStyle = '#26292b'
  colour.fillRect(0, 0, width, rows * 0.07)

  colour.fillStyle = livery.sailNumber
  colour.textAlign = 'center'
  colour.textBaseline = 'middle'
  colour.font = `700 ${Math.round(rows * 0.36)}px ${LETTERS}`
  for (const side of [0.245, 0.755]) colour.fillText('01', width * side, rows * 0.42)

  sailPanels(colour, 'rgba(24,14,8,0.8)', 'rgba(60,40,30,0.8)')
  for (let i = 0; i < 150; i += 1) {
    const from = random() < 0.5 ? 0.14 : random() * 0.7
    const length = 0.1 + random() * 0.6
    const streak = colour.createLinearGradient(0, rows * from, 0, rows * (from + length))
    streak.addColorStop(0, `rgba(48,34,26,${0.05 + random() * 0.14})`)
    streak.addColorStop(1, 'rgba(48,34,26,0)')
    colour.fillStyle = streak
    colour.fillRect(random() * width, rows * from, 2 + random() * 11, rows * length)
  }
  return canvasTexture(colour.canvas, true)
}

const SIZE = 2048

/** Below, all measures are fractions: x from tail (0) to bow (1), y from deck (0) to keel (1). */
function sides(paint: Paint, draw: (x: (f: number) => number, y: (f: number) => number, port: boolean) => void): void {
  bothSides(paint, SIZE, SIZE, (port) => {
    // The port side is drawn rotated, so its x axis has to be turned back towards the bow.
    draw((f) => (port ? 1 - f : f) * SIZE, (f) => (f * SIZE) / 2, port)
  })
}

const PANELS = [
  { x: 0.235, y: 0.2, w: 0.09, h: 0.17, screws: 4 },
  { x: 0.4, y: 0.24, w: 0.12, h: 0.2, screws: 5 },
  { x: 0.6, y: 0.165, w: 0.1, h: 0.12, screws: 4 },
  { x: 0.72, y: 0.165, w: 0.08, h: 0.12, screws: 4 },
  { x: 0.6, y: 0.575, w: 0.15, h: 0.095, screws: 5 },
  { x: 0.838, y: 0.27, w: 0.09, h: 0.16, screws: 4 },
]
const SEAMS = [0.135, 0.205, 0.34, 0.545, 0.815, 0.955]

/** Panel gaps, fasteners and flooding slots. */
function structure(paint: Paint, gap: string, screw: string, screwEdge: string, widthScale: number): void {
  const half = SIZE / 2
  sides(paint, (x, y) => {
    paint.strokeStyle = gap
    paint.lineWidth = half * 0.0042 * widthScale
    for (const seam of SEAMS) {
      paint.beginPath()
      paint.moveTo(x(seam), 0)
      paint.lineTo(x(seam), y(1))
      paint.stroke()
    }
    paint.beginPath()
    paint.moveTo(x(0.205), y(0.1))
    paint.lineTo(x(1), y(0.1))
    paint.moveTo(x(0), y(0.6))
    paint.lineTo(x(0.545), y(0.6))
    paint.stroke()

    const dot = (px: number, py: number, radius: number): void => {
      paint.fillStyle = screwEdge
      paint.beginPath()
      paint.arc(px, py, radius * 1.5, 0, Math.PI * 2)
      paint.fill()
      paint.fillStyle = screw
      paint.beginPath()
      paint.arc(px, py, radius, 0, Math.PI * 2)
      paint.fill()
    }
    for (const panel of PANELS) {
      const px = Math.min(x(panel.x), x(panel.x + panel.w))
      const pw = Math.abs(x(panel.x + panel.w) - x(panel.x))
      const py = y(panel.y)
      const ph = y(panel.h)
      paint.beginPath()
      paint.roundRect(px, py, pw, ph, half * 0.022)
      paint.stroke()
      const inset = half * 0.014
      for (let i = 0; i < panel.screws; i += 1) {
        const f = panel.screws === 1 ? 0.5 : i / (panel.screws - 1)
        const sx = px + inset * 1.4 + (pw - inset * 2.8) * f
        dot(sx, py + inset, half * 0.0036)
        dot(sx, py + ph - inset, half * 0.0036)
      }
      dot(px + inset, py + ph / 2, half * 0.0036)
      dot(px + pw - inset, py + ph / 2, half * 0.0036)
    }
    // Fasteners along the frames.
    for (const seam of [0.545, 0.815, 0.955]) {
      for (let i = 0; i < 22; i += 1) dot(x(seam) + half * 0.011, y(0.12 + i * 0.028), half * 0.0026)
    }
    // Flooding slots.
    paint.fillStyle = gap
    for (let i = 0; i < 7; i += 1) {
      paint.beginPath()
      paint.roundRect(x(0.245 + i * 0.012) - half * 0.004, y(0.44), half * 0.009, half * 0.075, half * 0.0045)
      paint.fill()
    }
    for (let i = 0; i < 9; i += 1) {
      paint.beginPath()
      paint.roundRect(x(0.36 + i * 0.026) - half * 0.02, y(0.775), half * 0.04, half * 0.016, half * 0.008)
      paint.fill()
    }
  })
}

export async function hullRelief(breathe: Breathe): Promise<Texture | null> {
  const half = SIZE / 2
  const relief = context(half, half)
  if (!relief) return null
  relief.fillStyle = 'rgb(150,150,150)'
  relief.fillRect(0, 0, half, half)
  relief.scale(0.5, 0.5)
  structure(relief, 'rgb(40,40,40)', 'rgb(178,178,178)', 'rgb(110,110,110)', 1.35)
  await breathe()
  return reliefTexture(relief, half, half, 2.4, breathe)
}

/** `name` is what the reader calls the boat. Without one it carries its call sign. */
export async function hullPaint(breathe: Breathe, livery: Livery, name: string | null): Promise<Texture | null> {
  const colour = context(SIZE, SIZE)
  if (!colour) return null
  const random = randomFrom(301)
  const w = SIZE
  const half = SIZE / 2
  colour.fillStyle = livery.hull
  colour.fillRect(0, 0, w, SIZE)

  sides(colour, (x, y, port) => {
    const span = (from: number, to: number) => Math.abs(x(to) - x(from))
    const left = (from: number, to: number) => Math.min(x(from), x(to))

    // Dark underside with a slightly uneven edge from masking tape.
    colour.fillStyle = livery.keel
    colour.fillRect(0, y(0.735), w, y(0.265))
    colour.fillStyle = livery.accent
    colour.fillRect(0, y(0.722), w, y(0.013))
    // Visibility band around the tail.
    colour.fillRect(left(0.135, 0.205), 0, span(0.135, 0.205), y(0.722))
    if (livery.stripes) {
      // Leaning forward, from the deck down to the waterline stripe.
      const slanted = (from: number, to: number, fill: string): void => {
        const lean = 0.075
        colour.fillStyle = fill
        colour.beginPath()
        colour.moveTo(x(from), 0)
        colour.lineTo(x(to), 0)
        colour.lineTo(x(to - lean), y(0.722))
        colour.lineTo(x(from - lean), y(0.722))
        colour.fill()
      }
      slanted(0.873, 0.943, livery.stripes[0])
      slanted(0.85, 0.863, livery.stripes[1])
    }
    // Walkway on deck.
    colour.fillStyle = '#4b5052'
    colour.fillRect(left(0.3, 0.52), 0, span(0.3, 0.52), y(0.085))

    colour.fillStyle = livery.lettering
    colour.textBaseline = 'alphabetic'
    colour.textAlign = 'center'
    // A long name gets smaller letters, so it always fits between two frames.
    const large = half * 0.135
    colour.font = `700 ${large}px ${LETTERS}`
    const fit = Math.min(1, (w * 0.262) / colour.measureText(name ?? CALL_SIGN).width)
    colour.font = `700 ${large * fit}px ${LETTERS}`
    colour.fillText(name ?? CALL_SIGN, x(0.682), y(0.43 - 0.045 * (1 - fit)))
    colour.font = `600 ${Math.round(half * 0.036)}px ${LETTERS}`
    colour.fillText(name ? `${CALL_SIGN}  FORSKNING` : 'FORSKNING', x(0.682), y(0.485))
    colour.font = `600 ${Math.round(half * 0.02)}px ${LETTERS}`
    colour.fillText('LØFTEPUNKT', x(0.735), y(0.13))
    colour.fillText('MAKS 1000 m', x(0.885), y(0.655))
    colour.fillText('NØDSLIPP', x(0.255), y(0.66))
    colour.fillStyle = livery.accent
    colour.fillRect(x(0.255) - half * 0.05, y(0.675), half * 0.1, half * 0.006)

    // Draught marks near the bow.
    colour.fillStyle = livery.lettering
    colour.font = `600 ${Math.round(half * 0.022)}px ${LETTERS}`
    for (let mark = 0; mark < 5; mark += 1) {
      const height = y(0.44 + mark * 0.055)
      colour.fillRect(x(0.945) - half * 0.018, height, half * 0.036, half * 0.004)
      if (mark % 2 === 0) colour.fillText(String(18 - mark), x(0.945) + (port ? -1 : 1) * half * 0.036, height + half * 0.008)
    }
  })
  await breathe()
  structure(colour, 'rgba(18,20,22,0.88)', 'rgba(105,108,108,0.95)', 'rgba(40,42,42,0.75)', 1)
  await breathe()

  // Streaks: water runs down from every edge and fastener and leaves a trace.
  sides(colour, (x, y) => {
    for (let i = 0; i < 260; i += 1) {
      const from = random()
      const start = random() < 0.4 ? 0.1 + random() * 0.05 : random() * 0.7
      const length = 0.03 + random() * random() * 0.3
      const brown = random() < 0.25
      const strength = 0.03 + random() * 0.09
      const tint = brown ? '92,62,34' : '58,64,58'
      const streak = colour.createLinearGradient(0, y(start), 0, y(start + length))
      streak.addColorStop(0, `rgba(${tint},${strength})`)
      streak.addColorStop(1, `rgba(${tint},0)`)
      colour.fillStyle = streak
      colour.fillRect(x(from), y(start), half * (0.002 + random() * 0.009), y(length))
    }
    // Scuffs and chipped paint.
    for (let i = 0; i < 90; i += 1) {
      const px = x(random())
      const py = y(0.1 + random() * 0.88)
      const long = half * (0.004 + random() * random() * 0.09)
      colour.strokeStyle = random() < 0.5 ? `rgba(70,72,70,${0.1 + random() * 0.25})` : `rgba(245,243,236,${0.15 + random() * 0.3})`
      colour.lineWidth = half * (0.0008 + random() * 0.0016)
      colour.beginPath()
      colour.moveTo(px, py)
      colour.lineTo(px + long, py + (random() - 0.5) * long * 0.35)
      colour.stroke()
    }
  })
  await breathe()
  return canvasTexture(colour.canvas, true)
}
