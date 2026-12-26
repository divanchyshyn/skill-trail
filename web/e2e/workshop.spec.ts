import { expect, test, type Page } from '@playwright/test'

import {
  closeFind,
  depth,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  find,
  metres,
  openPage,
  progress,
  startWith,
} from './helpers'

const BOOK = 'Verkstedbok'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const newPart = (page: Page) => button(page, 'New part for the submarine')
const offer = (page: Page) => page.getByRole('list', { name: 'Choose a part' }).getByRole('button')

/** Starts with this many pages since the last choice. */
async function startWithPages(page: Page, sinceLastChoice: number) {
  const { mounted } = await startWith(page, BOOK, (today, parts) => {
    const pages = 10 * parts + sinceLastChoice
    return [{ activityDate: today, pages, activeSeconds: 60 * pages }]
  })
  const pages = 10 * mounted.length + sinceLastChoice
  await expect(depth(page)).toHaveText(metres(pages))
  return { mounted, pages }
}

/** Reads one page, from Start until the boat is at the depth of this many. */
async function readPage(page: Page, pages: number) {
  await button(page, 'Start').click()
  await page.clock.fastForward('02:00')
  await button(page, 'Page done').click()
  await expect(depth(page)).toHaveText(metres(pages))
}

test('the tenth page brings a choice, and what is chosen stays through a correction', async ({ page }) => {
  await page.clock.install({ time: Date.now() - 30 * 60_000 })
  const { mounted, pages } = await startWithPages(page, 9)
  await expect(newPart(page)).toHaveCount(0)

  // First the boat sinks, then the find comes up, and only after that is there a choice.
  await readPage(page, pages + 1)
  await expect(find(page)).toBeVisible()
  await expect(newPart(page)).toHaveCount(0)
  await closeFind(page)
  await expect(newPart(page)).toBeVisible()
  // The next pages may bring more finds.
  await page.addLocatorHandler(find(page), () => closeFind(page))

  // Nobody has to choose now: reading goes on as always.
  await readPage(page, pages + 2)
  await page.clock.fastForward('00:03')
  await newPart(page).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Choose a part' })).toBeVisible()
  await expect(offer(page)).toHaveCount(3)
  await expect(button(page, 'Mount it')).toHaveCount(0)

  // Looking at a part, and leaving, chooses nothing.
  await offer(page).nth(0).click()
  await button(page, 'Later').click()
  await expect(button(page, 'Start')).toBeVisible()
  expect((await progress(page)).submarine.parts).toEqual(mounted)

  await newPart(page).click()
  await offer(page).nth(1).click()
  const [title] = (await offer(page).nth(1).innerText()).split('\n')
  await button(page, 'Mount it').click()
  await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible()
  const { submarine } = await progress(page)
  expect(submarine.parts).toHaveLength(mounted.length + 1)
  expect(submarine).toMatchObject({ waiting: 0, offer: [] })
  await button(page, 'To the dive').click()
  await expect(newPart(page)).toHaveCount(0)

  // Two pages turn out not to have been read. The part stays, and no page is paid for twice.
  await openPage(page, 'History')
  for (let left = 2; left > 0; left -= 1) {
    page.once('dialog', (dialog) => void dialog.accept())
    await page.locator('.reading-row').last().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.locator('.reading-row')).toHaveCount(left)
  }
  expect((await progress(page)).submarine).toMatchObject({ parts: submarine.parts, waiting: 0 })
  await page.getByRole('button', { name: /To the dive/ }).click()
  await expect(depth(page)).toHaveText(metres(pages))
  await readPage(page, pages + 1)
  await expect(newPart(page)).toHaveCount(0)
  expect((await progress(page)).submarine).toMatchObject({ parts: submarine.parts, waiting: 0 })
})

test('several choices come one after another, and the submarine gets a name', async ({ page }) => {
  const { mounted } = await startWithPages(page, 25)
  await newPart(page).click()
  await expect(page.getByText('2 choices are waiting')).toBeVisible()
  const first = await offer(page).allInnerTexts()
  await offer(page).first().click()
  await button(page, 'Mount it').click()
  await button(page, 'Next part').click()
  await expect(offer(page)).toHaveCount(3)
  expect(await offer(page).allInnerTexts(), 'other parts than the first time').not.toEqual(first)
  await expect(page.getByText(/choices are waiting/)).toHaveCount(0)
  await offer(page).last().click()
  await button(page, 'Mount it').click()
  await expect(button(page, 'Next part')).toHaveCount(0)

  await page.getByRole('button', { name: /^(Name the submarine|Change the name)$/ }).click()
  const field = page.getByLabel('What is the submarine called?')
  await expect(field).toBeFocused()
  await field.fill(' Nautilus ')
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { level: 2, name: 'Nautilus' })).toBeVisible()

  await page.reload()
  await expect(page.getByText(/^The next part comes at/)).toBeVisible()
  const { submarine } = await progress(page)
  expect(submarine.name).toBe('Nautilus')
  expect(submarine.parts).toHaveLength(mounted.length + 2)
})

test('the Workshop fits every screen', async ({ page }) => {
  await startWithPages(page, 10)
  await newPart(page).click()
  for (const [width, height] of [[320, 568], [412, 915], [844, 390], [820, 1180], [1280, 800]]) {
    await page.setViewportSize({ width, height })
    for (const option of await offer(page).all()) {
      await option.click()
      await expect(button(page, 'Mount it')).toBeInViewport({ ratio: 1 })
      await expect(button(page, 'Later')).toBeInViewport({ ratio: 1 })
      await expectNoHorizontalOverflow(page)
      await expectTouchTargets(page)
    }
  }
})
