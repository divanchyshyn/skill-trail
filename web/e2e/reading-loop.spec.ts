import { readFile } from 'node:fs/promises'

import { expect, test, type Page } from '@playwright/test'

const ADULT_PASSWORD = process.env.E2E_ADULT_PASSWORD ?? 'SkillTrailAdult!2026'
const CHILD_PASSWORD = process.env.E2E_CHILD_PASSWORD ?? 'SkillTrailChild!2026'

test.describe.configure({ mode: 'serial' })

async function signInAdult(page: Page) {
  await page.goto('/')
  await page.getByLabel('Voksen').check()
  await page.getByLabel('Passord').fill(ADULT_PASSWORD)
  await page.getByRole('button', { name: 'Logg inn' }).click()
  await expect(page.getByRole('heading', { name: 'Reading log' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Books' })).toBeVisible()
}

async function signInChild(page: Page) {
  await page.getByLabel('Barn').check()
  await page.getByLabel('Passord').fill(CHILD_PASSWORD)
  await page.getByRole('button', { name: 'Logg inn' }).click()
  await expect(page.getByRole('heading', { name: /^(Hei|Hi), Testleser$/ })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: /^(Framgang i lesing|Reading progress)$/ }),
  ).toBeVisible()
}

function stat(page: Page, label: string) {
  return page.locator('.stat-card').filter({ hasText: label }).locator('.stat-value')
}

async function todayFromServer(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const response = await fetch('/api/progress')
    const data = (await response.json()) as { today: string }
    return data.today
  })
}

function shiftDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

async function addBook(page: Page, title: string) {
  await page.getByLabel('Book title').fill(title)
  await page.getByRole('button', { name: 'Add book' }).click()
  await expect(page.getByText('Book added.', { exact: true })).toBeVisible()
}

async function addManualReading(
  page: Page,
  values: { book: string; date: string; pages: number; minutes: number; seconds: number },
) {
  const manual = page.getByRole('article', { name: 'Enter a past reading' })
  await manual.getByLabel('Book').selectOption({ label: values.book })
  await manual.getByLabel('Date').fill(values.date)
  await manual.getByLabel('Whole pages').fill(String(values.pages))
  await manual.getByLabel('Minutes').fill(String(values.minutes))
  await manual.getByLabel('Seconds').fill(String(values.seconds))
  await manual.getByRole('button', { name: 'Save reading' }).click()
  await expect(manual.getByText('Reading saved.', { exact: true })).toBeVisible()
}

async function expectNoHorizontalOverflow(page: Page) {
  const layout = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
  }))
  expect(layout.documentWidth, 'the page should not scroll sideways').toBeLessThanOrEqual(
    layout.viewportWidth,
  )
}

async function expectTouchTargets(page: Page) {
  const tooSmall = await page
    .locator(
      'button:visible, input:not([type="radio"]):not([type="checkbox"]):visible, select:visible, .role-option:visible',
    )
    .evaluateAll((elements) =>
      elements
        .map((element) => {
          const rect = element.getBoundingClientRect()
          return { height: rect.height, label: element.getAttribute('aria-label') ?? element.id }
        })
        .filter(({ height }) => height < 44),
    )
  expect(tooSmall).toEqual([])
}

test('signed-out access is only a private gate; the adult can add a book', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Hvem vil inn?' })).toBeVisible()
  await expect(page.locator('.stat-card')).toHaveCount(0)
  await expect(page.getByText('Månebok')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /create|sign up|opprett/i })).toHaveCount(0)
  await expectTouchTargets(page)

  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Who is signing in?' })).toBeVisible()
  await page.getByLabel('Grown-up').check()
  await page.getByLabel('Password').fill(ADULT_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()

  await expect(page.getByRole('heading', { name: 'Reading log' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Books' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'English' })).toBeVisible()
  await addBook(page, 'Månebok')
  await expect(
    page.getByRole('article', { name: 'Enter a past reading' }).getByLabel('Book'),
  ).toContainText('Månebok')
})

test('the adult language choice changes the whole workspace and persists', async ({ page }) => {
  await signInAdult(page)
  await page.getByRole('button', { name: 'Norsk', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Leselogg' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Bøker' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Legg til bok' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Reading log' })).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Leselogg' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Bøker' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible()

  await page.getByRole('button', { name: 'English', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Reading log' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Books' })).toBeVisible()
})

test('manual readings persist and the summary uses aggregate arithmetic', async ({ page }) => {
  await signInAdult(page)
  const today = await todayFromServer(page)

  await addManualReading(page, {
    book: 'Månebok',
    date: today,
    pages: 1,
    minutes: 10,
    seconds: 0,
  })
  await expect(stat(page, 'Time spent reading')).toHaveText('10:00')
  await expect(stat(page, 'Pages read')).toHaveText('1')
  await expect(stat(page, 'Time per page')).toHaveText('10:00')
  await expect(stat(page, 'Days in a row')).toHaveText('1 day')

  await addManualReading(page, {
    book: 'Månebok',
    date: today,
    pages: 2,
    minutes: 8,
    seconds: 0,
  })
  await expect(stat(page, 'Time spent reading')).toHaveText('18:00')
  await expect(stat(page, 'Pages read')).toHaveText('3')
  await expect(stat(page, 'Time per page')).toHaveText('6:00')
  await expect(stat(page, 'Days in a row')).toHaveText('1 day')
  await expect(page.locator('.reading-row')).toHaveCount(2)
  await expect(page.locator('.reading-row').filter({ hasText: '10:00 per page' })).toHaveCount(1)
  await expect(page.locator('.reading-row').filter({ hasText: '4:00 per page' })).toHaveCount(1)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Reading log' })).toBeVisible()
  await expect(stat(page, 'Time spent reading')).toHaveText('18:00')
  const firstReading = page.locator('.reading-row').filter({ hasText: '10:00 per page' })
  await expect(firstReading).toContainText('Månebok')
  await expect(firstReading).toContainText('1 page')
  await expect(firstReading.locator('time')).toHaveAttribute('datetime', today)

  const manual = page.getByRole('article', { name: 'Enter a past reading' })
  await manual.getByLabel('Date').fill(today)
  await manual.getByLabel('Whole pages').fill('1.5')
  await manual.getByLabel('Minutes').fill('1')
  await manual.getByLabel('Seconds').fill('0')
  await manual.getByRole('button', { name: 'Save reading' }).click()
  await expect(manual.getByRole('alert')).toHaveText(
    'Pages must be a positive whole number.',
  )
  await expect(page.locator('.reading-row')).toHaveCount(2)
})

test('a streak counts each day once and historical entries can extend it', async ({ page }) => {
  await signInAdult(page)
  const today = await todayFromServer(page)

  await addManualReading(page, {
    book: 'Månebok',
    date: shiftDate(today, -1),
    pages: 1,
    minutes: 1,
    seconds: 0,
  })
  await expect(stat(page, 'Days in a row')).toHaveText('2 days')

  await addManualReading(page, {
    book: 'Månebok',
    date: shiftDate(today, -2),
    pages: 1,
    minutes: 1,
    seconds: 0,
  })
  await expect(stat(page, 'Days in a row')).toHaveText('3 days')
  await expect(stat(page, 'Time spent reading')).toHaveText('20:00')
  await expect(stat(page, 'Pages read')).toHaveText('5')
  await expect(stat(page, 'Time per page')).toHaveText('4:00')
})

test('the stopwatch excludes pause time and saves exactly the confirmed edits', async ({
  page,
}) => {
  await signInAdult(page)
  const today = await todayFromServer(page)
  await addBook(page, 'Nattboken')
  const stopwatch = page.getByRole('article', { name: 'Use the stopwatch' })

  await stopwatch.getByRole('button', { name: 'Start' }).click()
  await page.waitForTimeout(500)
  const dialogPromise = page.waitForEvent('dialog').then(async (dialog) => {
    const type = dialog.type()
    const message = dialog.message()
    await dialog.dismiss()
    return { type, message }
  })
  await page.getByRole('button', { name: 'Sign out' }).click()
  const dialog = await dialogPromise
  expect(dialog.type).toBe('confirm')
  expect(dialog.message).toContain('stopwatch')
  await expect(page.getByRole('heading', { name: 'Reading log' })).toBeVisible()
  await expect(stopwatch.getByRole('button', { name: 'Stop' })).toBeVisible()
  await page.waitForTimeout(600)
  await stopwatch.getByRole('button', { name: 'Stop' }).click()
  await expect(
    page.getByRole('heading', { name: 'Check the reading before saving' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('heading', { name: 'Use the stopwatch' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Use the stopwatch' })).toBeFocused()
  await expect(page.locator('.reading-row')).toHaveCount(4)
  await expect(stat(page, 'Time spent reading')).toHaveText('20:00')

  await stopwatch.getByRole('button', { name: 'Start' }).click()
  await page.waitForTimeout(1_100)
  await stopwatch.getByRole('button', { name: 'Pause' }).click()
  const pausedTime = await stopwatch.getByLabel('Active time').innerText()
  expect(pausedTime).not.toBe('0:00')
  await page.waitForTimeout(1_200)
  await expect(stopwatch.getByLabel('Active time')).toHaveText(pausedTime)

  await stopwatch.getByRole('button', { name: 'Resume' }).click()
  await page.waitForTimeout(1_100)
  await stopwatch.getByRole('button', { name: 'Stop' }).click()
  const confirmation = page.getByRole('article', {
    name: 'Check the reading before saving',
  })
  await expect(confirmation).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Check the reading before saving' }),
  ).toBeFocused()
  const prefilledMinutes = Number(await confirmation.getByLabel('Minutes').inputValue())
  const prefilledSeconds = Number(await confirmation.getByLabel('Seconds').inputValue())
  expect(prefilledMinutes * 60 + prefilledSeconds).toBeGreaterThan(0)
  await confirmation.getByLabel('Minutes').fill('4')
  await confirmation.getByLabel('Seconds').fill('5')
  await confirmation.getByLabel('Whole pages').fill('1')
  await confirmation.getByLabel('Book').selectOption({ label: 'Nattboken' })
  await confirmation.getByLabel('Date').fill(shiftDate(today, -1))
  await confirmation.getByRole('button', { name: 'Confirm reading' }).click()

  await expect(page.getByText('Reading saved.', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Use the stopwatch' })).toBeFocused()
  await expect(stat(page, 'Time spent reading')).toHaveText('24:05')
  await expect(stat(page, 'Pages read')).toHaveText('6')
  await expect(stat(page, 'Time per page')).toHaveText('4:01')
  await expect(page.locator('.reading-row')).toHaveCount(5)
  const stopwatchReading = page.locator('.reading-row').filter({ hasText: '4:05 per page' })
  await expect(stopwatchReading).toHaveCount(1)
  await expect(stopwatchReading).toContainText('Nattboken')
  await expect(stopwatchReading.locator('time')).toHaveAttribute(
    'datetime',
    shiftDate(today, -1),
  )

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Reading log' })).toBeVisible()
  await expect(stat(page, 'Time spent reading')).toHaveText('24:05')
  await expect(stat(page, 'Pages read')).toHaveText('6')
  await expect(page.locator('.reading-row')).toHaveCount(5)

  await stopwatch.getByRole('button', { name: 'Start' }).click()
  await page.waitForTimeout(300)
  const acceptedDialog = page.waitForEvent('dialog').then(async (dialog) => {
    const type = dialog.type()
    await dialog.accept()
    return type
  })
  await page.getByRole('button', { name: 'Sign out' }).click()
  expect(await acceptedDialog).toBe('confirm')
  await expect(page.getByRole('heading', { name: 'Hvem vil inn?' })).toBeVisible()

  await signInAdult(page)
  await expect(page.locator('.reading-row')).toHaveCount(5)
  await expect(stat(page, 'Time spent reading')).toHaveText('24:05')
})

test('the child reads shared progress only and the language choice persists', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Hvem vil inn?' })).toBeVisible()
  await expect(page.locator('.stat-card')).toHaveCount(0)
  await expect(page.getByText('Månebok')).toHaveCount(0)

  await signInChild(page)
  await expect(stat(page, 'Tid med lesing')).toHaveText('24:05')
  await expect(stat(page, 'Sider lest')).toHaveText('6')
  await expect(stat(page, 'Dager på rad')).toHaveText('3 dager')
  await expect(page.locator('form')).toHaveCount(0)
  await expect(page.getByLabel('Boktittel')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Legg til bok' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Start' })).toHaveCount(0)
  await expectTouchTargets(page)

  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Hi, Testleser' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Reading progress' })).toBeVisible()
  await expect(page.getByText('Framgang i lesing')).toHaveCount(0)
  await expect(page.getByText('Dager på rad')).toHaveCount(0)
  await expect(stat(page, 'Time spent reading')).toHaveText('24:05')
  await expect(page.locator('.reading-row')).toHaveCount(5)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Hi, Testleser' })).toBeVisible()
  await expect(stat(page, 'Pages read')).toHaveText('6')

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Who is signing in?' })).toBeVisible()
  await expect(page.getByText('Månebok')).toHaveCount(0)
  await page.getByLabel('Child').check()
  await page.getByLabel('Password').fill(CHILD_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Hi, Testleser' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Reading progress' })).toBeVisible()
})

test('the complete path works at phone, tablet and desktop widths', async ({ page }) => {
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Hvem vil inn?' })).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await signInAdult(page)
    await expectNoHorizontalOverflow(page)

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
    const chartLabelHeights = await page
      .locator('.chart-scale span, .chart-dates span')
      .evaluateAll((elements) =>
        elements.map((element) => element.getBoundingClientRect().height),
      )
    expect(chartLabelHeights.length).toBeGreaterThan(0)
    expect(Math.min(...chartLabelHeights)).toBeGreaterThanOrEqual(13)

    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByRole('heading', { name: 'Hvem vil inn?' })).toBeVisible()
  }
})

test('a long child name wraps without sideways scrolling at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await page.goto('/')
  await page.getByLabel('Barn').check()
  await page.getByLabel('Passord').fill(CHILD_PASSWORD)
  await page.getByRole('button', { name: 'Logg inn' }).click()
  await page.locator('h1').filter({ hasText: 'Testleser' }).waitFor()

  const longName = 'MaximilianAlexanderTheGreatTheThird'
  await page.route('**/api/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ role: 'child', displayName: longName, language: 'en' }),
    })
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: `Hi, ${longName}` })).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  const chartLabelHeights = await page
    .locator('.chart-scale span, .chart-dates span')
    .evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().height),
    )
  expect(chartLabelHeights.length).toBeGreaterThan(0)
  expect(Math.min(...chartLabelHeights)).toBeGreaterThanOrEqual(13)
})

test('the adult can correct a book and reading, then delete the reading', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await signInAdult(page)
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
  await reading.getByRole('button', { name: 'Edit' }).click()

  const editRow = page.locator('.reading-row-editing')
  await expect(editRow.getByRole('heading', { name: 'Edit reading' })).toBeVisible()
  await expect(editRow.getByLabel('Whole pages')).toHaveValue('1')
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
  await reading.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Reading deleted.', { exact: true })).toBeVisible()
  await expect(page.locator('.reading-row').filter({ hasText: correctedTitle })).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.reading-row').filter({ hasText: correctedTitle })).toHaveCount(0)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await signInChild(page)
  await expect(page.locator('.reading-actions')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Edit|Delete|Endre|Slett/ })).toHaveCount(0)
  await expect(page.locator('.book-list')).toHaveCount(0)
})

test('the adult can download the export archive and the child cannot export', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await signInAdult(page)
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
  await signInChild(page)
  await expect(page.locator('.export-panel')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /^(Download export|Last ned eksport)$/ }),
  ).toHaveCount(0)
})

test('the adult can change the child display name and the child sees it after signing in', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await signInAdult(page)
  const profile = page.locator('.child-profile-panel')
  const nameInput = profile.getByLabel('Display name')
  const sixtyEmoji = '🙂'.repeat(60)
  const sixtyAs = 'a'.repeat(60)

  await expect(nameInput).toHaveValue('Testleser')
  await nameInput.fill('')
  await nameInput.pressSequentially(sixtyEmoji)
  await expect(nameInput).toHaveValue(sixtyEmoji)
  await profile.getByRole('button', { name: 'Save name' }).click()
  await expect(nameInput).toHaveValue(sixtyEmoji)

  await nameInput.fill('')
  await nameInput.pressSequentially(`  ${sixtyAs}  `)
  await expect(nameInput).toHaveValue(`  ${sixtyAs}  `)
  await profile.getByRole('button', { name: 'Save name' }).click()
  await expect(nameInput).toHaveValue(sixtyAs)

  await nameInput.fill('  Lise  ')
  await profile.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByText('Child name updated.', { exact: true })).toBeVisible()
  await expect(nameInput).toHaveValue('Lise')
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Reading log' })).toBeVisible()
  await expect(page.locator('.child-profile-panel').getByLabel('Display name')).toHaveValue('Lise')

  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByLabel('Barn').check()
  await page.getByLabel('Passord').fill(CHILD_PASSWORD)
  await page.getByRole('button', { name: 'Logg inn' }).click()
  await expect(page.getByRole('heading', { name: /^(Hei|Hi), Lise$/ })).toBeVisible()
  await expect(page.locator('.child-profile-panel')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /^(Save name|Lagre navn|Edit title|Endre tittel)$/ }),
  ).toHaveCount(0)
})
