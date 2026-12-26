import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from '../App'
import '../styles.css'
import '../reader.css'
import { osloDate } from '../useOsloDate'
import { MADE_UP_EDITIONS } from './editions'
import { FakeServer, newBook } from './fakeServer'

/**
 * The whole app with made-up records and no server, to try on a phone before a
 * release. Nothing is saved: a reload starts over. The address can say how many
 * pages have been read, such as ?pages=120.
 */
// One page above a find, so that the first page read brings one up.
const pages = Number(new URLSearchParams(location.search).get('pages') ?? 41)
const server = new FakeServer()
const today = Date.now()
server.language = 'nb'
server.today = osloDate(new Date(today))
server.books.push(newBook(2, 'Boka om broer'), newBook(3, 'Skogens spor'))
server.editions = MADE_UP_EDITIONS
/** Pages on each day back from yesterday, so that some days have none. */
const PAGES_A_DAY = [3, 2, 4, 1, 2, 0, 3, 2, 2, 0, 0, 1, 3, 2]
const madeUp: [bookId: number, daysAgo: number, seconds: number][] = []
for (let daysAgo = 1; madeUp.length < pages; daysAgo += 1) {
  for (let left = PAGES_A_DAY[(daysAgo - 1) % PAGES_A_DAY.length]; left > 0; left -= 1) {
    if (madeUp.length === pages) break
    const page = madeUp.length
    const book = page < pages * 0.4 ? 2 : 1
    madeUp.push([book, daysAgo, Math.round(196 + page * 1.7 + ((page * page * 17 + page * 29) % 61))])
  }
}
for (const [book, daysAgo, seconds] of madeUp.reverse()) {
  server.read(book, osloDate(new Date(today - daysAgo * 86_400_000)), seconds)
}
const lastInFirstBook = server.readings.filter((reading) => reading.bookId === 1).at(-1)
if (lastInFirstBook) server.books[0].finishedOn = lastInFirstBook.activityDate
for (const book of server.books.slice(0, 2)) {
  const edition = MADE_UP_EDITIONS.find(({ title }) => title === book.title)
  if (edition) Object.assign(book, { cover: edition.preview, pages: edition.pages })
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
