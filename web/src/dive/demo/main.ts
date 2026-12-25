import { mountDive } from '../index'

/**
 * A page for working on the picture alone. The address says where the boat is,
 * such as #370, and the button takes it one page deeper.
 */
const host = document.getElementById('dive')
const status = document.getElementById('status')
const deeper = document.getElementById('deeper')

if (host && status && deeper) {
  let depth = Number(location.hash.slice(1)) || 0
  let startUp = ''
  const show = (now: number): void => {
    status.textContent = `${now} m${startUp}`
  }
  const dive = mountDive(host, depth, {
    onReady: () => {
      startUp = ` · klar på ${(performance.now() / 1000).toFixed(1)} s`
      show(depth)
    },
    onDepth: show,
    onFailure: () => (status.textContent = 'Ingen 3D her'),
  })
  show(depth)
  deeper.addEventListener('click', () => {
    depth += 10
    dive.sailTo(depth)
  })
  window.addEventListener('hashchange', () => {
    depth = Number(location.hash.slice(1)) || 0
    dive.placeAt(depth)
  })
}
