import { expect, test } from '@playwright/test'

import { call, closeFind, depth, find, metres, progress, startWith } from './helpers'

test('the 3D dive loads after signing in, plays a page from another device and tries on a part', async ({ page }) => {
  const threeDFiles: string[] = []
  page.on('request', (request) => {
    // Their names from the development server, and from the built app.
    if (/three|\/dive\/index|\/assets\/dive-/.test(request.url())) threeDFiles.push(request.url())
  })
  await page.goto('/')
  await expect(page.getByLabel('Passord', { exact: true })).toBeVisible()
  expect(threeDFiles, 'the sign-in page must not download the 3D code').toEqual([])

  const { bookId, today, mounted } = await startWith(page, 'Dykkebok', (date, parts) => [
    { activityDate: date, pages: 10 * parts + 9, activeSeconds: 1800 },
  ])
  const pages = 10 * mounted.length + 9
  await expect(page.locator('.dive-ready canvas')).toBeVisible({ timeout: 45_000 })
  await expect(depth(page)).toHaveText(metres(pages))
  expect(threeDFiles.length).toBeGreaterThan(0)

  await call(page, 'POST', '/api/readings', {
    bookId,
    activityDate: today,
    pages: 1,
    activeSeconds: 200,
  })
  await page.reload()
  await expect(depth(page)).toHaveText(metres(pages))
  await expect(depth(page)).toHaveText(metres(pages + 1), { timeout: 45_000 })

  await expect(find(page)).toBeVisible({ timeout: 45_000 })
  await closeFind(page)
  await page.getByRole('button', { name: 'New part for the submarine' }).click({ timeout: 45_000 })
  await page.getByRole('list', { name: 'Choose a part' }).getByRole('button').first().click()
  await page.getByRole('button', { name: 'Mount it' }).click()
  await expect(page.getByText('Mounted on the submarine.')).toBeVisible({ timeout: 20_000 })
  expect((await progress(page)).submarine.parts).toHaveLength(mounted.length + 1)
  await expect(page.locator('.dive-ready canvas')).toBeVisible()
})
