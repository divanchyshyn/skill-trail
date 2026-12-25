import type { WaitingReading } from './readingSession'

export const METRES_PER_PAGE = 10

/** Every page read, stored on the server or still waiting here, is ten metres. */
export function depthOf(storedPages: number, waiting: readonly WaitingReading[]): number {
  return (storedPages + waiting.reduce((sum, item) => sum + item.pages, 0)) * METRES_PER_PAGE
}
