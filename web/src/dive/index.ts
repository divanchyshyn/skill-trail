import './dive.css'
import { createOverlay } from './overlay'
import { createDive, WebglUnavailable } from './scene'
import type { Dive } from './scene'

export interface MountedDive {
  dispose(): void
}

/** Puts the dive, picture and instruments, into an element that has a size. Framework-free: a component only has to call this and dispose of it. */
export function mountDive(host: HTMLElement): MountedDive {
  const root = document.createElement('div')
  root.className = 'dive'
  host.append(root)

  let dive: Dive | null = null
  const overlay = createOverlay(root, {
    onDive: () => dive?.dive(),
    onHalt: () => dive?.halt(),
    onJump: (depth) => dive?.jumpTo(depth),
    onLamps: (on) => dive?.setLamps(on),
  })
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const onMotion = (): void => dive?.setReducedMotion(motion.matches)
  motion.addEventListener('change', onMotion)

  const fail = (title: string, detail: string): void => {
    dive?.dispose()
    dive = null
    overlay.showMessage(title, detail)
  }

  let disposed = false
  overlay.showMessage('Gjør klar ubåten', 'Dette tar noen sekunder.')
  // Let the message reach the screen before the heavy start-up work blocks it.
  requestAnimationFrame(() => setTimeout(() => void begin(), 30))

  async function begin(): Promise<void> {
    if (disposed) return
    try {
      dive = createDive(root, {
        reducedMotion: motion.matches,
        onReading: (reading) => overlay.show(reading),
        onFrameRate: (rate, pixels) => overlay.showFrameRate(rate, pixels),
        onFailure: () => fail('3D-bildet stoppet', 'Last siden på nytt for å prøve igjen.'),
      })
      await dive.start()
      if (dive) overlay.hideMessage()
    } catch (error) {
      if (error instanceof WebglUnavailable) {
        fail('Kan ikke vise 3D', 'Nettleseren mangler WebGL. Prøv en oppdatert Chrome.')
      } else {
        console.error(error)
        fail('Kan ikke vise 3D', 'Noe gikk galt med grafikken på denne enheten.')
      }
    }
  }

  return {
    dispose() {
      disposed = true
      motion.removeEventListener('change', onMotion)
      dive?.dispose()
      overlay.dispose()
      root.remove()
    },
  }
}
