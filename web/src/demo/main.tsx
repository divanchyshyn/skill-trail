import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from '../App'
import '../styles.css'
import '../reader.css'
import { osloDate } from '../useOsloDate'
import { FakeServer } from './fakeServer'

/**
 * The whole app with made-up records and no server, to try on a phone before a
 * release. Nothing is saved: a reload starts over. The address can say how many
 * pages have been read, such as ?pages=120.
 */
const pages = Number(new URLSearchParams(location.search).get('pages') ?? 37)
const server = new FakeServer()
const today = Date.now()
server.language = 'nb'
server.today = osloDate(new Date(today))
server.books.push({ id: 2, title: 'Boka om broer', finishedOn: null })
for (let page = 0; page < pages; page += 1) {
  const daysAgo = Math.floor((pages - 1 - page) / 2) + 1
  server.read(1, osloDate(new Date(today - daysAgo * 86_400_000)), 200 + ((page * 37) % 90))
}
window.fetch = server.answer

/** Shows how long the first 3D picture took, which only a real phone can tell. */
const note = document.getElementById('demo-note')
const watcher = new MutationObserver(() => {
  if (!note || !document.querySelector('.dive-ready')) return
  watcher.disconnect()
  note.textContent = `Prøveversjon · 3D klar på ${(performance.now() / 1000).toFixed(1)} s`
  window.setTimeout(() => note.remove(), 12_000)
})
watcher.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
