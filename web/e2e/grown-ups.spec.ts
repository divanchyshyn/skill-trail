import { readFile } from 'node:fs/promises'

import { expect, test, type Page } from '@playwright/test'

import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  openPage,
  progress,
  shiftDate,
  signIn,
  startWith,
} from './helpers'

test.describe.configure({ mode: 'serial' })

function stat(page: Page, label: string) {
  return page.locator('.numbers div').filter({ hasText: label }).locator('dd')
}

const todayFromServer = async (page: Page) => (await progress(page)).today

async function addBook(page: Page, title: string) {
  await openPage(page, 'Books')
  await expect(page.getByRole('heading', { level: 1, name: 'Books' })).toBeVisible()
  await page.getByLabel('Book title').fill(title)
  await page.getByRole('button', { name: 'Add book' }).click()
  await expect(page.getByText('Book added.', { exact: true })).toBeVisible()
}

async function addManualReading(
  page: Page,
  values: { book: string; date: string; pages: number; minutes: number; seconds: number },
) {
  await openPage(page, 'History')
  await page.getByRole('button', { name: 'From the notebook' }).click()
  await page.getByLabel('Book', { exact: true }).selectOption({ label: values.book })
  await page.getByLabel('Date, line 1').fill(values.date)
  await page.getByLabel('Pages, line 1').fill(String(values.pages))
  await page.getByLabel('Minutes, line 1').fill(String(values.minutes))
  await page.getByLabel('Seconds, line 1').fill(String(values.seconds))
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/^\d+ pages? added\.$/)).toBeVisible()
  await openPage(page, 'History')
}

test('signed-out access is only a private gate', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Velkommen tilbake' })).toBeVisible()
  await expect(page.locator('.numbers, .dive-home')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /create|sign up|opprett/i })).toHaveCount(0)
  await expectTouchTargets(page)

  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByLabel('Email').fill(ADMIN_EMAIL)
  await page.getByLabel('Password', { exact: true }).fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.locator('.dive-home')).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
})

test('the grown-up area is one small button away, with the same dark look', async ({ page }) => {
  await startWith(page, 'Månebok')
  await openPage(page, 'History')
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link')).toHaveCount(4)
  await expect(page.getByText('No readings yet.')).toBeVisible()
  const background = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
  expect(await background()).toBe('rgb(5, 11, 16)')
  await page.getByRole('button', { name: /To the dive/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: /Depth/ })).toBeFocused()
  expect(await background()).toBe('rgb(5, 11, 16)')
})

test('the user language choice changes the whole workspace and persists', async ({ page }) => {
  await signIn(page)
  await openPage(page, 'Settings')
  await page.getByRole('button', { name: 'Norsk', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Innstillinger' })).toBeVisible()
  await page.getByRole('button', { name: /Til dykket/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: /Dybde/ })).toBeVisible()
  await openPage(page, 'Bøker')
  await expect(page.getByRole('heading', { level: 1, name: 'Bøker' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Legg til bok' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Bøker' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Legg til bok' })).toBeVisible()

  await openPage(page, 'Innstillinger')
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
})

test('manual readings persist and the summary uses aggregate arithmetic', async ({ page }) => {
  await signIn(page)
  const today = await todayFromServer(page)

  await addManualReading(page, {
    book: 'Månebok',
    date: today,
    pages: 1,
    minutes: 10,
    seconds: 0,
  })
  await openPage(page, 'Progress')
  await expect(stat(page, 'Time spent reading')).toHaveText('10 min')
  await expect(stat(page, 'Pages read')).toHaveText('1')
  await expect(stat(page, 'Time per page')).toHaveText('10:00')
  await expect(stat(page, 'Days in a row')).toHaveText('1')

  await addManualReading(page, {
    book: 'Månebok',
    date: today,
    pages: 2,
    minutes: 8,
    seconds: 0,
  })
  await openPage(page, 'Progress')
  await expect(stat(page, 'Time spent reading')).toHaveText('18 min')
  await expect(stat(page, 'Pages read')).toHaveText('3')
  await expect(stat(page, 'Time per page')).toHaveText('6:00')
  await expect(stat(page, 'Days in a row')).toHaveText('1')
  await openPage(page, 'History')
  await expect(page.locator('.reading-row')).toHaveCount(2)
  await expect(page.locator('.reading-row').filter({ hasText: '10:00 per page' })).toHaveCount(1)
  await expect(page.locator('.reading-row').filter({ hasText: '4:00 per page' })).toHaveCount(1)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible()
  await openPage(page, 'Progress')
  await expect(stat(page, 'Time spent reading')).toHaveText('18 min')
  await openPage(page, 'History')
  const firstReading = page.locator('.reading-row').filter({ hasText: '10:00 per page' })
  await expect(firstReading).toContainText('Månebok')
  await expect(firstReading).toContainText('1 page')
  await expect(page.locator('.way-down-day').filter({ has: firstReading }).locator('time')).toHaveAttribute(
    'datetime',
    today,
  )
})

test('a streak counts each day once and historical entries can extend it', async ({ page }) => {
  await signIn(page)
  const today = await todayFromServer(page)

  await addManualReading(page, {
    book: 'Månebok',
    date: shiftDate(today, -1),
    pages: 1,
    minutes: 1,
    seconds: 0,
  })
  await openPage(page, 'Progress')
  await expect(stat(page, 'Days in a row')).toHaveText('2')

  await addManualReading(page, {
    book: 'Månebok',
    date: shiftDate(today, -2),
    pages: 1,
    minutes: 1,
    seconds: 0,
  })
  await openPage(page, 'Progress')
  await expect(stat(page, 'Days in a row')).toHaveText('3')
  await expect(stat(page, 'Time spent reading')).toHaveText('20 min')
  await expect(stat(page, 'Pages read')).toHaveText('5')
  await expect(stat(page, 'Time per page')).toHaveText('4:00')
})

test('the complete path works at phone, tablet and desktop widths', async ({ page }) => {
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Velkommen tilbake' })).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await signIn(page)
    const today = await todayFromServer(page)
    const title = `Bred bok ${width}`
    await addBook(page, title)
    await addManualReading(page, {
      book: title,
      date: today,
      pages: 1,
      minutes: 1,
      seconds: 0,
    })
    await expect(page.locator('.reading-row').filter({ hasText: title })).toHaveCount(1)
    await expectNoHorizontalOverflow(page)
    await expectTouchTargets(page)
    await openPage(page, 'Progress')
    await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await expectTouchTargets(page)
    await expect(page.getByRole('img', { name: `Time per page: ${title}` })).toBeVisible()
    const chartLabelHeights = await page
      .locator('.book-pace text')
      .evaluateAll((elements) =>
        elements.map((element) => element.getBoundingClientRect().height),
      )
    expect(chartLabelHeights.length).toBeGreaterThan(0)
    expect(Math.min(...chartLabelHeights)).toBeGreaterThanOrEqual(13)

    await openPage(page, 'Settings')
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  }
})

test('the user can correct a book and reading, then delete the reading', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await signIn(page)
  const today = await todayFromServer(page)
  const originalTitle = 'Endrebok'
  const correctedTitle = 'Endrebok, rettet'

  await addBook(page, originalTitle)
  const bookList = page.getByRole('list', { name: 'Book list' })
  await bookList
    .getByRole('listitem')
    .filter({ hasText: originalTitle })
    .getByRole('button', { name: 'Edit title' })
    .click()
  await page.getByLabel('New book title').fill(correctedTitle)
  await page.getByRole('button', { name: 'Save title' }).click()
  await expect(page.getByText('Book title updated.', { exact: true })).toBeVisible()
  await expect(bookList.getByText(correctedTitle, { exact: true })).toBeVisible()

  await addManualReading(page, {
    book: correctedTitle,
    date: today,
    pages: 1,
    minutes: 5,
    seconds: 0,
  })
  const reading = page.locator('.reading-row').filter({ hasText: correctedTitle })
  await expect(reading).toHaveCount(1)
  await reading.click()

  const editRow = page.getByRole('dialog')
  await expect(editRow.getByRole('heading', { name: 'Edit reading' })).toBeVisible()
  await expect(editRow.getByLabel('Whole pages')).toHaveValue('1')
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
  await editRow.getByLabel('Whole pages').fill('3')
  await editRow.getByLabel('Minutes').fill('9')
  await editRow.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Reading updated.', { exact: true })).toBeVisible()
  await expect(reading).toContainText('3 pages')
  await expect(reading).toContainText('3:00 per page')
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('Delete this reading?')
    await dialog.accept()
  })
  await reading.click()
  await editRow.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Reading deleted.', { exact: true })).toBeVisible()
  await expect(page.locator('.reading-row').filter({ hasText: correctedTitle })).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.reading-row').filter({ hasText: correctedTitle })).toHaveCount(0)
})

test('the user can download the export archive', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await signIn(page)
  await openPage(page, 'Settings')
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download export' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('skill-trail-export.zip')
  const archivePath = await download.path()
  expect(archivePath).toBeTruthy()
  const bytes = await readFile(archivePath!)
  expect(bytes.length).toBeGreaterThan(100)
  expect(bytes.subarray(0, 2).toString()).toBe('PK')
  await expect(page.getByText('Export download started.', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
})

test('the numbers and History stay readable with many readings', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await signIn(page)
  const today = await todayFromServer(page)
  const bookId = await page.evaluate(async () => {
    const response = await fetch('/api/books')
    const books = (await response.json()) as Array<{ id: number }>
    return books[0].id
  })
  const seeded = Array.from({ length: 26 }, (_, index) => ({
    bookId,
    activityDate: shiftDate(today, -index),
    pages: 1,
    activeSeconds: 60,
  }))
  await page.evaluate(async (readings) => {
    for (const reading of readings) {
      const response = await fetch('/api/readings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reading),
      })
      if (!response.ok) throw new Error(`Could not seed a reading: ${response.status}`)
    }
  }, seeded)

  await page.reload()
  // The boat passes many finds on its way down, and only the deepest comes up.
  await page.getByRole('dialog').getByRole('button', { name: 'Continue' }).click()
  await openPage(page, 'Progress')
  const progressHeading = page.getByRole('heading', { level: 1, name: 'Progress' })
  await expect(progressHeading).toBeVisible()
  await page.locator('.skip-link').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('main#main')).toBeFocused()
  await expect(progressHeading).toBeVisible()
  await expect(page).toHaveURL(/#\/progress$/)
  const chart = page.getByRole('img', { name: /^Time per page/ }).first()
  await expect(chart.locator('.pace-trend')).toHaveCount(1)
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
  await chart.click()
  await expect(page.locator('.book-pace').first().locator('strong')).toHaveText(/^\d+:\d\d$/)

  await openPage(page, 'History')
  const historyHeading = page.getByRole('heading', { level: 1, name: 'History' })
  await expect(historyHeading).toBeVisible()
  await page.goBack()
  await expect(progressHeading).toBeVisible()
  await expect(progressHeading).toBeFocused()
  await expect(page).toHaveURL(/#\/progress$/)
  await page.goForward()
  await expect(historyHeading).toBeVisible()
  await expect(historyHeading).toBeFocused()
  await expect(chart).toHaveCount(0)
  // The whole way down in one page, opened at the newest reading.
  expect(await page.locator('.reading-row').count()).toBeGreaterThan(26)
  await expect(page.locator('.reading-row').last()).toBeInViewport()
  await expect(page.locator('.reading-row').first()).not.toBeInViewport()
  await expect(historyHeading).toBeInViewport()
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
  await page.reload()
  await expect(page.locator('.reading-row').last()).toBeInViewport()
})

test('a book can be marked finished, corrected and cleared without a reading', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await signIn(page)
  const today = await todayFromServer(page)
  const yesterday = shiftDate(today, -1)
  const title = 'Ferdig bok'
  await addBook(page, title)

  const list = page.getByRole('list', { name: 'Book list' })
  const row = list.getByRole('listitem').filter({ hasText: title })
  await row.getByRole('button', { name: 'Mark as finished' }).click()
  const date = row.getByLabel('Finish date')
  await expect(date).toHaveValue(today)
  await expect(date).toHaveAttribute('max', today)
  await date.fill(yesterday)
  await row.getByRole('button', { name: 'Mark as finished' }).click()
  await expect(page.getByText('Book marked as finished.', { exact: true })).toBeVisible()
  await expect(row.locator('time')).toHaveAttribute('datetime', yesterday)
  await expect(row.locator('.book-finished')).toContainText('Finished')

  await openPage(page, 'Progress')
  await expect(stat(page, 'Books finished')).toHaveText('1')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible()
  await expect(stat(page, 'Books finished')).toHaveText('1')

  await openPage(page, 'Books')
  await row.getByRole('button', { name: 'Change date' }).click()
  await expect(row.getByLabel('Finish date')).toHaveValue(yesterday)
  await row.getByLabel('Finish date').fill(today)
  await row.getByRole('button', { name: 'Save finish date' }).click()
  await expect(page.getByText('Finish date updated.', { exact: true })).toBeVisible()
  await expect(row.locator('time')).toHaveAttribute('datetime', today)

  await openPage(page, 'Progress')
  await expect(stat(page, 'Books finished')).toHaveText('1')
  await openPage(page, 'Books')
  await row.getByRole('button', { name: 'Mark as unfinished' }).click()
  await expect(page.getByText('Book marked as unfinished.', { exact: true })).toBeVisible()
  await expect(row.locator('time')).toHaveCount(0)
  await openPage(page, 'Progress')
  await expect(stat(page, 'Books finished')).toHaveText('0')
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
})

test('pages from a paper notebook are typed many lines in one go', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const { today } = await startWith(page, 'Månebok')
  // Only a device that has seen the boat at the surface can show it going down.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('skill-trail.seen-depth')))
    .toBe('0')
  await openPage(page, 'History')
  await page.getByRole('button', { name: 'From the notebook' }).click()
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  await page.getByLabel('Date, line 1').fill(shiftDate(today, -3))
  await page.getByLabel('Minutes, line 1').click()
  await page.keyboard.type('4')
  await page.keyboard.press('Enter')
  await page.keyboard.type('10')
  await page.keyboard.press('Enter')
  await page.keyboard.type('3')
  await page.keyboard.press('Enter')
  await page.keyboard.type('50')
  await page.keyboard.press('Enter')
  await page.keyboard.type('2')
  await page.reload()
  await expect(page.getByLabel('Seconds, line 2')).toHaveValue('50')
  await page.getByLabel('Seconds, line 3').fill('70')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toHaveText(/^Line 3: Seconds/)
  await page.getByLabel('Seconds, line 3').fill('30')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('3 pages added.')).toBeVisible()

  await openPage(page, 'History')
  await expect(page.locator('.reading-row')).toHaveCount(3)
  await expect(page.locator(`time[datetime="${shiftDate(today, -3)}"]`)).toHaveCount(1)
  await page.getByRole('button', { name: /To the dive/ }).click()
  await page.getByRole('dialog', { name: 'Aquarius' }).getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /Depth/ })).toContainText('30')
})
