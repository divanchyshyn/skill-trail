/** Frame-rate measurement and the one decision taken from it: how sharp to render. */

const WINDOW_MS = 1000
/** A longer gap than this is a pause (hidden page, phone call), not a slow frame. */
const PAUSE_MS = 500

export interface FrameRate {
  current: number
  lowest: number | null
}

export class FrameMeter {
  private times: number[] = []
  private windowsSeen = 0
  private windowStart: number | null = null
  private lowest: number | null = null

  reset(): void {
    this.times = []
    this.windowsSeen = 0
    this.windowStart = null
    this.lowest = null
  }

  push(now: number): void {
    const last = this.times.at(-1)
    if (last !== undefined && now - last > PAUSE_MS) {
      this.times = []
      this.windowStart = null
    }
    this.times.push(now)
    while (now - this.times[0] > WINDOW_MS) this.times.shift()

    this.windowStart ??= now
    if (now - this.windowStart >= WINDOW_MS) {
      this.windowsSeen += 1
      this.windowStart = now
      const rate = this.rate()
      // The first two seconds contain shader warm-up and say nothing about the scene.
      if (this.windowsSeen > 2) this.lowest = Math.min(this.lowest ?? rate, rate)
    }
  }

  read(): FrameRate {
    return { current: Math.round(this.rate()), lowest: this.lowest === null ? null : Math.round(this.lowest) }
  }

  private rate(): number {
    if (this.times.length < 2) return 0
    const span = this.times[this.times.length - 1] - this.times[0]
    return span > 0 ? ((this.times.length - 1) * 1000) / span : 0
  }
}

export const RENDER_SCALES = [1, 0.85, 0.7, 0.55] as const
const COMFORTABLE_RATE = 45

/** Step down one level when the frame rate is short of comfortable. It never steps back up, so the picture does not flicker between two levels. */
export function nextRenderScale(scale: number, rate: number): number {
  if (rate <= 0 || rate >= COMFORTABLE_RATE) return scale
  return RENDER_SCALES.find((candidate) => candidate < scale) ?? scale
}

export function pixelRatio(devicePixelRatio: number, scale: number, cap = 1.75): number {
  return Math.min(Math.max(1, devicePixelRatio), cap) * scale
}
