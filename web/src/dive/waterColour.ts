import { waterAt } from './water'

/** The dive's own colour of the water at a depth, for the screen. A lower light makes it darker. */
export function waterColour(metres: number, light = 1): string {
  const channels = waterAt(metres).ambient.map((part) =>
    Math.round(255 * Math.min(1, part * light) ** (1 / 2.2)),
  )
  return `rgb(${channels.join(' ')})`
}

/** Water behind words: darker than in the dive, and without the grey just below the surface. */
export const waterBehindWords = (metres: number): string => waterColour(Math.max(14, metres), 0.42)
