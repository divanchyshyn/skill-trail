import { expect, test } from '@playwright/test'

import { call, depth, startWith } from './helpers'

test('the 3D dive loads after signing in and plays pages from another device', async ({ page }) => {
  const threeDFiles: string[] = []
  page.on('request', (request) => {
    // Their names from the development server, and from the built app.
    if (/three|\/dive\/index|\/assets\/dive-/.test(request.url())) threeDFiles.push(request.url())
  })
  await page.goto('/')
  await expect(page.getByLabel('Passord')).toBeVisible()
  expect(threeDFiles, 'the sign-in page must not download the 3D code').toEqual([])

  const { bookId, today } = await startWith(page, 'Dykkebok', (date) => [
    { activityDate: date, pages: 3, activeSeconds: 600 },
  ])
  await expect(page.locator('.dive-ready canvas')).toBeVisible({ timeout: 45_000 })
  await expect(depth(page)).toHaveText('30 m')
  expect(threeDFiles.length).toBeGreaterThan(0)

  await call(page, 'POST', '/api/readings', {
    bookId,
    activityDate: today,
    pages: 1,
    activeSeconds: 200,
  })
  await page.reload()
  await expect(depth(page)).toHaveText('30 m')
  await expect(depth(page)).toHaveText('40 m', { timeout: 45_000 })
})

test('a part is tried on and mounted with the 3D picture running', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const mounted = async () => (await call<{ submarine: { parts: string[] } }>(page, 'GET', '/api/progress')).submarine.parts
  const before = await startWith(page, 'Dykkebok').then(mounted)
  await startWith(page, 'Dykkebok', (date) => [
    { activityDate: date, pages: 10 * before.length + 10, activeSeconds: 6000 },
  ])
  await page.goto('/#/workshop')
  await expect(page.locator('.dive-ready canvas')).toBeVisible({ timeout: 45_000 })

  await page.getByRole('list', { name: 'Choose a part' }).getByRole('button').first().click()
  await page.getByRole('button', { name: 'Mount it' }).click()
  await expect(page.getByText('Mounted on the submarine.')).toBeVisible({ timeout: 20_000 })
  expect(await mounted()).toHaveLength(before.length + 1)
  await expect(page.locator('.dive-ready canvas')).toBeVisible()
  expect(errors).toEqual([])
})
