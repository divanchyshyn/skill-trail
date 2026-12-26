import { expect, test, type Locator, type Page } from '@playwright/test'

import {
  expectNoHorizontalOverflow,
  expectTouchTargets,
  openPage,
  startWith,
} from './helpers'

/** The browser has really drawn the picture, so the security policy lets it through. */
const expectDrawn = (picture: Locator) =>
  expect
    .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalHeight))
    .toBe(200)

const row = (page: Page, title: string) => page.locator('.book-row').filter({ hasText: title })

test('a new book gets its cover, which can be changed and removed', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const elsewhere: string[] = []
  page.on('request', (request) => {
    const { origin, protocol } = new URL(request.url())
    if (origin !== baseURL && protocol !== 'data:') elsewhere.push(origin)
  })
  await startWith(page, 'E2E covers')
  // No title is exactly like this one, so the server has to look for similar ones.
  const title = `Boka om broer ${Date.now()}`
  await page.getByRole('button', { name: /^Change book/ }).click()
  await page.getByRole('button', { name: 'Add a book' }).click()
  await page.getByLabel('What is the book called?').fill(title)
  await page.getByRole('button', { name: 'Add book' }).click()

  const choice = page.getByRole('button', { name: 'Boka om broer 2019 · 64 pages' })
  await expectDrawn(choice.locator('img'))
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
  await choice.click()
  await expect(page.getByRole('button', { name: `Change book: ${title}` })).toBeVisible()

  await openPage(page, 'Books')
  const slot = page.getByRole('button', { name: `Change cover: ${title}` })
  await expectDrawn(slot.locator('img'))
  await expect(row(page, title)).toContainText('0 of 64 pages read')
  await expectNoHorizontalOverflow(page)

  await slot.click()
  await page.getByLabel('Title to look for').fill('Fyret ved havet')
  await page.getByRole('button', { name: 'Search' }).click()
  await page.getByRole('button', { name: /^Fyret ved havet/ }).click()
  await expect(row(page, title)).toContainText('0 of 96 pages read')
  await expectDrawn(slot.locator('img'))

  await slot.click()
  await page.getByRole('button', { name: 'Remove the cover' }).click()
  await expect(page.getByRole('button', { name: `Find cover: ${title}` })).toBeVisible()
  await expect(row(page, title)).not.toContainText('pages read')
  expect(elsewhere, 'pictures come from our own server only').toEqual([])
})
