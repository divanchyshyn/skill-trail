import { expect, test, type Page } from '@playwright/test'

import {
  call,
  depth,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  progress,
  startWith,
} from './helpers'

const BOOK = 'Funnbok'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const find = (page: Page, name: string) => page.getByRole('dialog', { name })
const logbook = (page: Page) => page.getByRole('button', { name: /^Logbook/ })
const passed = (page: Page) => page.locator('.find-log li')

/** So many pages on the day before, and the clock half an hour back so that it can jump. */
async function startAfter(page: Page, pages: number) {
  await page.clock.install({ time: Date.now() - 30 * 60_000 })
  await startWith(page, BOOK, (today) =>
    pages > 0 ? [{ activityDate: today, pages, activeSeconds: 200 * pages }] : [],
  )
  await expect(depth(page)).toHaveText(`${pages * 10} m`)
}

async function readPage(page: Page) {
  await button(page, 'Start').click()
  await page.clock.fastForward('01:00')
  await button(page, 'Page done').click()
}

async function expectPhoto(page: Page) {
  const photo = page.locator('.find-photo img')
  await expect
    .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(300)
}

test('a find comes up once, closes with one tap and stays in the logbook', async ({ page }) => {
  await startAfter(page, 5)
  await expect(page.getByText('10 m below')).toBeVisible()
  await expect(find(page, 'Atlantic puffin')).toHaveCount(0)

  await readPage(page)
  await expect(find(page, 'Atlantic puffin')).toBeVisible()
  await expect(page.getByText('It can carry more than ten fish in its bill at once.')).toBeVisible()
  await expectPhoto(page)
  await button(page, 'Continue').click()
  await expect(find(page, 'Atlantic puffin')).toHaveCount(0)
  await expect(button(page, 'Start')).toBeEnabled()

  await page.reload()
  await expect(depth(page)).toHaveText('60 m')
  await expect(find(page, 'Atlantic puffin')).toHaveCount(0)

  // The two passed on other days were never shown on this device.
  await logbook(page).click()
  await expect(page).toHaveURL(/#\/logbook$/)
  await expect(passed(page)).toHaveCount(3)
  await expect(passed(page).getByText('New', { exact: true })).toHaveCount(2)
  await passed(page).filter({ hasText: 'Vasa' }).getByRole('button').click()
  await expect(find(page, 'Vasa')).toBeVisible()
  await expectPhoto(page)
  await page.keyboard.press('Escape')
  await expect(find(page, 'Vasa')).toHaveCount(0)
  await expect(passed(page).getByText('New', { exact: true })).toHaveCount(1)
  await page.goBack()
  await expect(button(page, 'Start')).toBeVisible()
})

test('a corrected page takes its find back, and reading it again does not repeat it', async ({
  page,
}) => {
  await startAfter(page, 5)
  await readPage(page)
  await button(page, 'Continue').click()

  const { readings } = await progress(page)
  await call(page, 'DELETE', `/api/readings/${readings.find((reading) => reading.pages === 1)!.id}`)
  await page.reload()
  await expect(depth(page)).toHaveText('50 m')
  await logbook(page).click()
  await expect(passed(page)).toHaveCount(2)
  await page.goBack()

  await readPage(page)
  await expect(depth(page)).toHaveText('60 m')
  await expect(button(page, 'Start')).toBeVisible()
  await expect(find(page, 'Atlantic puffin')).toHaveCount(0)
})

test('the find and the logbook fit phones, tablets and computers', async ({ page }) => {
  await startAfter(page, 30)
  await readPage(page)
  await expect(find(page, 'Troll A')).toBeVisible()
  const sizes = [
    { width: 360, height: 640 },
    { width: 844, height: 390 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
  ]
  for (const size of sizes) {
    await page.setViewportSize(size)
    await expect(button(page, 'Continue')).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('heading', { name: 'Troll A' })).toBeInViewport({ ratio: 1 })
    await expect(page.getByText('The platform is 472 meters tall')).toBeInViewport({ ratio: 1 })
    await expectNoHorizontalOverflow(page)
  }
  await button(page, 'Continue').click()
  await logbook(page).click()
  for (const size of sizes) {
    await page.setViewportSize(size)
    await expect(button(page, 'To the dive')).toBeInViewport({ ratio: 1 })
    await expectNoHorizontalOverflow(page)
    await expectTouchTargets(page)
  }
})
