import { expect, test, type Page } from '@playwright/test'

import {
  depth,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  openPage,
  progress,
  startWith,
} from './helpers'

const BOOK = 'Lesebok'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

/** Time in the page can jump. It starts half an hour back, so no jump ends in tomorrow. */
async function useFastClock(page: Page) {
  await page.clock.install({ time: Date.now() - 30 * 60_000 })
}

test('a page from Start to the new depth, with a reload in the middle', async ({ page }) => {
  await useFastClock(page)
  // From the surface to 10 m there is no find. One would cover Start before the second tap below.
  await startWith(page, BOOK)
  await expect(depth(page)).toHaveText('0 m')

  await button(page, 'Start').click()
  await expect(page.getByRole('heading', { level: 1, name: BOOK })).toBeVisible()
  await page.clock.fastForward('02:00')
  await page.reload()
  await expect(page.getByRole('timer')).toHaveText(/^2:0\d$/)
  await page.clock.fastForward('01:30')
  await expect(page.getByRole('timer')).toHaveText(/^3:3\d$/)

  // Time stands still, so the second tap comes at once: it must not start the next page.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000)
  await button(page, 'Page done').click()
  await button(page, 'Start').click({ force: true })
  await expect(page.getByRole('timer')).toHaveCount(0)
  await expect(page.locator('.recent-pages li')).toHaveText([/^3:3\d$/])
  await page.clock.resume()
  await expect(depth(page)).toHaveText('10 m')
  await expect(page.locator('.week-lamp-lit')).toHaveCount(1)
  await page.reload()
  await expect(depth(page)).toHaveText('10 m')
  await expect(page.getByRole('timer')).toHaveCount(0)

  // The next page begins by hand.
  await button(page, 'Start').click()
  await expect(page.getByRole('timer')).toHaveText(/^0:0\d$/)
  await page.clock.fastForward('00:05')
  await button(page, 'Pause').click()
  await button(page, 'Done for today').click()
  await expect(button(page, 'Start')).toBeVisible()
  expect((await progress(page)).readings).toHaveLength(1)

  // A page can be corrected afterwards, and the dive follows.
  await openPage(page, 'History')
  await expect(page.locator('.reading-row')).toHaveCount(1)
  await page.locator('.reading-row').filter({ hasText: /3:3\d per page/ }).click()
  const editor = page.getByRole('dialog')
  await editor.getByLabel('Whole pages').fill('3')
  await editor.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Reading updated.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /To the dive/ }).click()
  await expect(depth(page)).toHaveText('30 m')
})

test('pages wait on the device until the connection is back', async ({ page, context }) => {
  await useFastClock(page)
  await startWith(page, BOOK)
  await button(page, 'Start').click()
  await page.clock.fastForward('01:00')

  await context.setOffline(true)
  await button(page, 'Page done').click()
  await expect(page.getByText(/^1 page has not been sent yet/)).toBeVisible()
  await button(page, 'Start').click()
  await page.clock.fastForward('01:00')
  await button(page, 'Page done').click()
  // The second page reaches a find, also without a connection.
  await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText(/^2 pages have not been sent yet/)).toBeVisible()
  await expect(depth(page)).toHaveText('20 m')

  await context.setOffline(false)
  await expect(page.getByText(/not been sent/)).toBeHidden({ timeout: 20_000 })
  await expect(depth(page)).toHaveText('20 m')
  expect((await progress(page)).readings).toHaveLength(2)
})

test('a page is stored once when only the answer was lost', async ({ page }) => {
  await useFastClock(page)
  await startWith(page, BOOK)
  let attempts = 0
  await page.route('**/api/readings', async (route) => {
    attempts += 1
    const answer = await route.fetch()
    if (attempts === 1) await route.abort('connectionreset')
    else await route.fulfill({ response: answer })
  })
  await button(page, 'Start').click()
  await page.clock.fastForward('01:00')
  await button(page, 'Page done').click()
  await expect(page.getByText(/^1 page has not been sent yet/)).toBeVisible()
  await button(page, 'Try now').click()
  await expect(page.getByText(/not been sent/)).toBeHidden()
  expect(attempts).toBe(2)
  expect((await progress(page)).readings).toHaveLength(1)
})

test('the back button pauses, and stopping there asks about the open page', async ({
  page,
}) => {
  await useFastClock(page)
  await startWith(page, BOOK)
  await button(page, 'Start').click()
  await page.clock.fastForward('00:40')
  await page.goBack()
  await expect(button(page, 'Continue')).toBeVisible()
  await expect(page).toHaveURL(/#\/$|\/$/)
  await page.clock.fastForward('10:00')
  await button(page, 'Continue').click()
  await expect(page.getByRole('timer')).toHaveText(/^0:4\d$/)

  await button(page, 'Pause').click()
  await button(page, 'Done for today').click()
  await expect(page.getByRole('heading', { name: 'Did you finish the page?' })).toBeVisible()
  await button(page, 'Yes, save the page').click()
  await expect(depth(page)).toHaveText('10 m')
  await expect(button(page, 'Start')).toBeVisible()
})

test('a book added from the dive is the one to read next', async ({ page }) => {
  await startWith(page, BOOK)
  const title = `Ny bok ${Date.now()}`
  await button(page, `Change book: ${BOOK}`).click()
  await button(page, 'Add a book').click()
  const field = page.getByLabel('What is the book called?')
  await expect(field).toBeFocused()
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  await field.fill(BOOK)
  await field.press('Enter')
  await expect(page.getByRole('alert')).toContainText('already exists')
  await field.fill(title)
  await field.press('Enter')
  await expect(button(page, `Change book: ${title}`)).toBeVisible()
  await button(page, 'Start').click()
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
})

test('one switch hides the clock', async ({ page }) => {
  await startWith(page, BOOK)
  await openPage(page, 'Settings')
  await page.getByRole('switch', { name: 'Show the time while reading' }).uncheck()
  await page.reload()
  await page.getByRole('button', { name: /To the dive/ }).click()
  await button(page, 'Start').click()
  await expect(page.getByText('The clock is running')).toBeVisible()
  await expect(page.getByRole('timer')).toHaveCount(0)
})

test('the reader’s screens fit phones, tablets and computers', async ({ page }) => {
  await startWith(page, 'En bok med en lang tittel som ikke får plass på en smal telefon')
  for (const viewport of [
    { width: 360, height: 640 },
    { width: 844, height: 390 },
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    await expect(button(page, 'Start')).toBeInViewport({ ratio: 1 })
    await expectNoHorizontalOverflow(page)
    await expectTouchTargets(page)
    await button(page, 'Start').click()
    for (const name of ['Page done', 'Pause']) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 })
    }
    await expect(page.getByRole('timer')).toBeInViewport({ ratio: 1 })
    await expectNoHorizontalOverflow(page)
    await expectTouchTargets(page)
    await button(page, 'Pause').click()
    await button(page, 'Done for today').click()
  }
})
