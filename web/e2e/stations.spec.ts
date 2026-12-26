import { expect, test, type Page } from '@playwright/test'

import {
  call,
  depth,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  metres,
  shiftDate,
  startWith,
} from './helpers'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const station = (page: Page, name: RegExp) => page.getByRole('heading', { level: 1, name })

test('a finished book gets its station, which can be undone, visited and moved', async ({ page }) => {
  const title = `Stasjonsbok ${Date.now()}`
  const { bookId, today } = await startWith(page, title, (date) => [
    { activityDate: shiftDate(date, -2), pages: 2, activeSeconds: 480 },
    { activityDate: shiftDate(date, -1), pages: 1, activeSeconds: 240 },
  ])
  await expect(depth(page)).toHaveText(metres(3))

  const finish = async () => {
    await button(page, `Change book: ${title}`).click()
    await button(page, 'Finished the book').click()
    await expect(station(page, /New research station 30 m/)).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible()
  }
  await finish()
  await button(page, 'Undo').click()
  await expect(button(page, `Change book: ${title}`)).toBeVisible()

  await finish()
  for (const [width, height] of [[320, 568], [412, 915], [844, 390], [1280, 800]]) {
    await page.setViewportSize({ width, height })
    await expect(button(page, 'Continue')).toBeInViewport({ ratio: 1 })
    await expect(button(page, 'Undo')).toBeInViewport({ ratio: 1 })
    await expectNoHorizontalOverflow(page)
    await expectTouchTargets(page)
  }
  await page.setViewportSize({ width: 360, height: 740 })
  await button(page, 'Continue').click()
  await expect(depth(page)).toBeVisible()

  // Another book takes the boat further down, and the station stays.
  const other = await call<{ id: number }>(page, 'POST', '/api/books', { title: `${title} to` })
  await call(page, 'POST', '/api/readings', {
    bookId: other.id,
    activityDate: today,
    pages: 2,
    activeSeconds: 480,
  })
  await page.reload()
  await page.goto('/#/logbook')
  const mark = button(page, new RegExp(`Research station ${title}$`))
  await expect(mark).toContainText('30 m')
  await expectNoHorizontalOverflow(page)
  await mark.click()
  await expect(station(page, /^Research station 30 m/)).toBeVisible()
  await page.goBack()
  await expect(mark).toBeVisible()

  // A page that turns out not to have been read moves it up.
  const { readings } = await call<{ readings: { id: number; bookId: number; pages: number }[] }>(
    page,
    'GET',
    '/api/progress',
  )
  const last = readings.find((reading) => reading.bookId === bookId && reading.pages === 1)!
  await call(page, 'DELETE', `/api/readings/${last.id}`)
  await page.reload()
  await expect(mark).toContainText('20 m')

  // A grown-up can take the finish back later as well.
  await call(page, 'DELETE', `/api/books/${bookId}/finish`)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Logbook' })).toBeVisible()
  await expect(mark).toHaveCount(0)
})
