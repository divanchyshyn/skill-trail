import { waterAt } from './water'

/** The dive's own colour of the water at a depth, for the screen. A lower light makes it darker. */
export function waterColour(metres: number, light = 1): string {
  const channels = waterAt(metres).ambient.map((part) =>
    Math.round(255 * Math.min(1, part * light) ** (1 / 2.2)),
  )
  return `rgb(${channels.join(' ')})`
}
