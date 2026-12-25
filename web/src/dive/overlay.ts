import { STOPS } from './descent'
import type { FrameRate } from './frameRate'
import type { DiveReading } from './scene'

/** Instruments and controls on top of the picture. Plain DOM, so it can be read, tested and reused without the 3D scene. */

export interface OverlayActions {
  onDive(): void
  onHalt(): void
  onJump(depth: number): void
  onLamps(on: boolean): void
}

export interface Overlay {
  show(reading: DiveReading): void
  showFrameRate(rate: FrameRate, pixels: { width: number; height: number }): void
  showMessage(title: string, detail: string): void
  hideMessage(): void
  dispose(): void
}

const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = text
  return node
}

export const headingText = (degrees: number): string => `${String(((Math.round(degrees) % 360) + 360) % 360).padStart(3, '0')}°`

export function createOverlay(container: HTMLElement, actions: OverlayActions): Overlay {
  const root = element('div', 'dive-overlay')

  const readings = element('div', 'dive-readings')
  const instrument = (label: string, className: string): { box: HTMLElement; value: HTMLElement } => {
    const box = element('div', `dive-reading ${className}`)
    const value = element('span', 'dive-value')
    box.append(element('span', 'dive-label', label), value)
    readings.append(box)
    return { box, value }
  }
  const depth = instrument('Dybde', 'dive-depth')
  const metres = element('span', 'dive-unit', 'm')
  depth.box.append(metres)
  const heading = instrument('Kurs', 'dive-heading')

  const frameRate = element('p', 'dive-rate')
  frameRate.setAttribute('aria-hidden', 'true')

  const controls = element('div', 'dive-controls')
  const stops = element('div', 'dive-stops')
  stops.setAttribute('role', 'group')
  stops.setAttribute('aria-label', 'Velg dybde')
  const buttons = STOPS.map((stop) => {
    const button = element('button', 'dive-stop', `${stop} m`)
    button.type = 'button'
    button.addEventListener('click', () => actions.onJump(stop))
    stops.append(button)
    return { stop, button }
  })
  const row = element('div', 'dive-row')
  const lamps = element('button', 'dive-button dive-lamps')
  lamps.type = 'button'
  const lampDot = element('span', 'dive-lamp-dot')
  const lampText = element('span', '')
  lamps.append(lampDot, lampText)
  const go = element('button', 'dive-button dive-go', 'Start dykk')
  go.type = 'button'
  row.append(lamps, go)
  controls.append(stops, row)

  const message = element('div', 'dive-message')
  const messageTitle = element('p', 'dive-message-title')
  const messageDetail = element('p', 'dive-message-detail')
  message.append(messageTitle, messageDetail)
  message.setAttribute('role', 'status')
  message.hidden = true

  let current: DiveReading | null = null
  lamps.addEventListener('click', () => actions.onLamps(!current?.lampsOn))
  go.addEventListener('click', () => (current?.diving ? actions.onHalt() : actions.onDive()))

  root.append(readings, frameRate, controls, message)
  container.append(root)

  return {
    show(reading) {
      current = reading
      depth.value.textContent = String(reading.depth)
      heading.value.textContent = headingText(reading.heading)
      lampText.textContent = reading.lampsOn ? 'Lys på' : 'Lys av'
      lamps.setAttribute('aria-pressed', String(reading.lampsOn))
      go.textContent = reading.diving ? 'Stopp' : 'Start dykk'
      for (const { stop, button } of buttons) {
        button.setAttribute('aria-pressed', String(!reading.diving && stop === reading.depth))
      }
    },
    showFrameRate(rate, pixels) {
      const lowest = rate.lowest === null ? '' : ` · lavest ${rate.lowest}`
      frameRate.textContent = `${rate.current} bilder/s${lowest} · ${pixels.width}×${pixels.height}`
    },
    showMessage(title, detail) {
      messageTitle.textContent = title
      messageDetail.textContent = detail
      message.hidden = false
      root.classList.add('dive-overlay-message')
    },
    hideMessage() {
      message.hidden = true
      root.classList.remove('dive-overlay-message')
    },
    dispose() {
      root.remove()
    },
  }
}
