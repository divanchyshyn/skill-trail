import { readFile } from 'node:fs/promises'

import { expect, test, type Page } from '@playwright/test'

const ADULT_PASSWORD = process.env.E2E_ADULT_PASSWORD ?? 'SkillTrailAdult!2026'
const CHILD_PASSWORD = process.env.E2E_CHILD_PASSWORD ?? 'SkillTrailChild!2026'

const blueTheme = {
  canvas: 'rgb(243, 247, 252)',
  surface: 'rgb(255, 255, 255)',
  ink: 'rgb(20, 36, 58)',
  accent: 'rgb(23, 99, 198)',
  accentStrong: 'rgb(15, 79, 163)',
  accentSoft: 'rgb(232, 241, 251)',
  focus: 'rgb(11, 87, 208)',
} as const

const legacyThemeRgb: string[] = [
  '31,90,74',
  '22,69,54',
  '220,233,223',
  '143,79,44',
  '244,223,207',
  '245,240,229',
  '255,250,240',
  '236,228,212',
  '216,207,188',
  '32,51,43',
  '83,100,91',
  '30,88,70',
  '226,238,229',
  '20,108,67',
  '231,245,237',
  '126,136,127',
  '255,253,247',
  '244,239,228',
  '11,114,133',
  '227,244,248',
  '18,103,142',
  '138,43,35',
  '251,233,228',
  '37,52,42',
]

test.describe.configure({ mode: 'serial' })

async function signInAdult(page: Page) {
  await page.goto('/')
  await page.getByLabel('Voksen').check()
  await page.getByLabel('Passord').fill(ADULT_PASSWORD)
  await page.getByRole('button', { name: 'Logg inn' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Record a reading' }),
  ).toBeVisible()
}

async function openPage(page: Page, name: string) {
  await page.locator('nav.adult-nav').getByRole('link', { name, exact: true }).click()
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
  const manual = page.getByRole('article', { name: 'Enter a past reading' })
  if (!(await manual.isVisible())) {
    await page.getByRole('button', { name: 'Add a past reading' }).click()
  }
  await expect(manual).toBeVisible()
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
      'button:visible, input:not([type="radio"]):not([type="checkbox"]):visible, select:visible, .role-option:visible, .adult-nav-link:visible, .range-option:visible, .chart-data summary:visible',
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

async function expectBlueFoundation(page: Page) {
  await expect(page.locator('html')).toHaveCSS('background-color', blueTheme.canvas)
  await expect(page.locator('body')).toHaveCSS('background-color', blueTheme.canvas)
  await expect(page.locator('body')).toHaveCSS('color', blueTheme.ink)
  await expect(page.locator('.brand-mark')).toHaveCSS('background-color', blueTheme.accent)
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f3f7fc')
}

async function expectNoLegacyTheme(page: Page) {
  const matches = await page.locator('body, body *').evaluateAll((elements, legacy) => {
    const banned = new Set(legacy)
    const properties = [
      'color',
      'background-color',
      'background-image',
      'border-top-color',
      'border-right-color',
      'border-bottom-color',
      'border-left-color',
      'box-shadow',
      'outline-color',
      'text-decoration-color',
      'accent-color',
      'fill',
      'stroke',
    ]
    const found = new Set<string>()

    for (const element of elements) {
      if (element.getClientRects().length === 0) continue
      const style = getComputedStyle(element)
      for (const property of properties) {
        const value = style.getPropertyValue(property)
        for (const match of value.matchAll(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/g)) {
          const rgb = `${match[1]},${match[2]},${match[3]}`
          if (!banned.has(rgb)) continue
          const className =
            typeof element.className === 'string' && element.className
              ? `.${element.className.trim().replace(/\s+/g, '.')}`
              : ''
          found.add(`${element.tagName.toLowerCase()}${className} ${property}: ${match[0]}`)
        }
      }
    }

    return [...found].slice(0, 20)
  }, legacyThemeRgb)

  expect(matches, 'the removed warm, green and terracotta palette should not return').toEqual([])
}

test('signed-out access is only a private gate; the adult can add a book', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Hvem vil inn?' })).toBeVisible()
  await expectBlueFoundation(page)
  await expectNoLegacyTheme(page)
  await expect(page.locator('.stat-card')).toHaveCount(0)
  await expect(page.getByText('Månebok')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /create|sign up|opprett/i })).toHaveCount(0)
  await expectTouchTargets(page)

  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Who is signing in?' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expectNoLegacyTheme(page)
  await page.getByLabel('Grown-up').check()
  await expect(page.locator('.role-option:has(input:checked)')).toHaveCSS(
    'background-color',
    blueTheme.accentSoft,
  )
  await expect(page.getByLabel('Grown-up')).toHaveCSS('accent-color', blueTheme.accent)
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCSS(
    'background-color',
    blueTheme.accent,
  )
  await expectNoLegacyTheme(page)
  await page.getByLabel('Password').fill(ADULT_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()

  await expect(
    page.getByRole('heading', { level: 1, name: 'Record a reading' }),
  ).toBeVisible()
  await expectBlueFoundation(page)
  await expectNoLegacyTheme(page)
  await expect(page.locator('.brand-mark')).toHaveCSS('background-color', 'rgb(23, 99, 198)')
  await expect(page.getByRole('navigation', { name: 'Adult sections' }).getByRole('link')).toHaveCount(5)
  await expect(page.locator('.stat-card')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'English' })).toBeVisible()
  await openPage(page, 'History')
  await expect(page.locator('.empty-card')).toBeVisible()
  await expect(page.locator('.empty-card')).toHaveCSS(
    'background-color',
    'rgba(255, 255, 255, 0.55)',
  )
  await expectNoLegacyTheme(page)
  await addBook(page, 'Månebok')
  await openPage(page, 'History')
  await page.getByRole('button', { name: 'Add a past reading' }).click()
  await expect(
    page.getByRole('article', { name: 'Enter a past reading' }).getByLabel('Book'),
  ).toContainText('Månebok')
})

test('the adult language choice changes the whole workspace and persists', async ({ page }) => {
  await signInAdult(page)
  await page.getByRole('button', { name: 'Norsk', exact: true }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Registrer en lesing' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Reading log' })).toHaveCount(0)
  await openPage(page, 'Bøker')
  await expect(page.getByRole('heading', { level: 1, name: 'Bøker' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Legg til bok' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Bøker' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Legg til bok' })).toBeVisible()

  await page.getByRole('button', { name: 'English', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Books' })).toBeVisible()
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
  await openPage(page, 'Progress')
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
  await openPage(page, 'Progress')
  await expect(stat(page, 'Time spent reading')).toHaveText('18:00')
  await expect(stat(page, 'Pages read')).toHaveText('3')
  await expect(stat(page, 'Time per page')).toHaveText('6:00')
  await expect(stat(page, 'Days in a row')).toHaveText('1 day')
  await openPage(page, 'History')
  await expect(page.locator('.reading-row')).toHaveCount(2)
  await expect(page.locator('.reading-row').filter({ hasText: '10:00 per page' })).toHaveCount(1)
  await expect(page.locator('.reading-row').filter({ hasText: '4:00 per page' })).toHaveCount(1)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Reading history' })).toBeVisible()
  await openPage(page, 'Progress')
  await expect(stat(page, 'Time spent reading')).toHaveText('18:00')
  await openPage(page, 'History')
  const firstReading = page.locator('.reading-row').filter({ hasText: '10:00 per page' })
  await expect(firstReading).toContainText('Månebok')
  await expect(firstReading).toContainText('1 page')
  await expect(firstReading.locator('time')).toHaveAttribute('datetime', today)

  await page.getByRole('button', { name: 'Add a past reading' }).click()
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
  await openPage(page, 'Progress')
  await expect(stat(page, 'Days in a row')).toHaveText('2 days')

  await addManualReading(page, {
    book: 'Månebok',
    date: shiftDate(today, -2),
    pages: 1,
    minutes: 1,
    seconds: 0,
  })
  await openPage(page, 'Progress')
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
  await openPage(page, 'Record')
  const stopwatch = page.getByRole('article', { name: 'Use the stopwatch' })

  await stopwatch.getByRole('button', { name: 'Start' }).click()
  await page.waitForTimeout(500)
  await openPage(page, 'Progress')
  await expect(page.getByText('Stopwatch running')).toBeVisible()
  await page.waitForTimeout(500)
  await page.getByRole('link', { name: 'Return to stopwatch' }).click()
  await expect(stopwatch.getByRole('button', { name: 'Stop' })).toBeVisible()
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
  await expect(page.getByRole('heading', { level: 1, name: 'Record a reading' })).toBeVisible()
  await expect(stopwatch.getByRole('button', { name: 'Stop' })).toBeVisible()
  await page.waitForTimeout(600)
  await stopwatch.getByRole('button', { name: 'Stop' }).click()
  await expect(
    page.getByRole('heading', { name: 'Check the reading before saving' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('heading', { name: 'Use the stopwatch' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Use the stopwatch' })).toBeFocused()
  await openPage(page, 'Progress')
  await expect(stat(page, 'Time spent reading')).toHaveText('20:00')
  await openPage(page, 'History')
  await expect(page.locator('.reading-row')).toHaveCount(4)
  await openPage(page, 'Record')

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
  await openPage(page, 'Progress')
  await expect(stat(page, 'Time spent reading')).toHaveText('24:05')
  await expect(stat(page, 'Pages read')).toHaveText('6')
  await expect(stat(page, 'Time per page')).toHaveText('4:01')
  await openPage(page, 'History')
  await expect(page.locator('.reading-row')).toHaveCount(5)
  const stopwatchReading = page.locator('.reading-row').filter({ hasText: '4:05 per page' })
  await expect(stopwatchReading).toHaveCount(1)
  await expect(stopwatchReading).toContainText('Nattboken')
  await expect(stopwatchReading.locator('time')).toHaveAttribute(
    'datetime',
    shiftDate(today, -1),
  )

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Reading history' })).toBeVisible()
  await expect(page.locator('.reading-row')).toHaveCount(5)
  await openPage(page, 'Progress')
  await expect(stat(page, 'Time spent reading')).toHaveText('24:05')
  await expect(stat(page, 'Pages read')).toHaveText('6')

  await openPage(page, 'Record')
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
  await openPage(page, 'History')
  await expect(page.locator('.reading-row')).toHaveCount(5)
  await openPage(page, 'Progress')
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
  await expectBlueFoundation(page)
  await expect(page.locator('.adult-shell')).toHaveCount(0)
  await expect(page.locator('.stat-streak')).toHaveCSS('background-color', blueTheme.accent)
  await expect(page.locator('.chart-line')).toHaveCSS('stroke', blueTheme.accent)
  await expect(page.locator('.chart-point').first()).toHaveCSS('fill', blueTheme.accentStrong)
  await expect(page.getByRole('button', { name: 'Norsk', exact: true })).toHaveCSS(
    'background-color',
    blueTheme.accent,
  )
  await expectNoLegacyTheme(page)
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
    await openPage(page, 'Progress')
    await expect(page.getByRole('heading', { level: 1, name: 'Reading progress' })).toBeVisible()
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
  await expect(page.locator('.export-panel .form-success')).toHaveCSS(
    'background-color',
    blueTheme.accentSoft,
  )
  await expect(page.locator('.export-panel .form-success')).toHaveCSS(
    'color',
    blueTheme.accentStrong,
  )

  await page.getByRole('button', { name: 'Sign out' }).click()
  await signInChild(page)
  await expect(page.locator('.export-panel')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /^(Download export|Last ned eksport)$/ }),
  ).toHaveCount(0)
})

test('the blue theme covers the gate, child view and every adult page', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Hvem vil inn?' })).toBeVisible()
  await expectBlueFoundation(page)
  await expectNoLegacyTheme(page)
  await page.keyboard.press('Tab')
  await expect(page.locator(':focus')).toHaveCSS('outline-color', blueTheme.focus)

  await page.getByLabel('Voksen').check()
  await expect(page.locator('.role-option:has(input:checked)')).toHaveCSS(
    'background-color',
    blueTheme.accentSoft,
  )
  await expect(page.getByRole('button', { name: 'Logg inn' })).toHaveCSS(
    'background-color',
    blueTheme.accent,
  )
  await expectNoLegacyTheme(page)
  await page.getByLabel('Passord').fill(ADULT_PASSWORD)
  await page.getByRole('button', { name: 'Logg inn' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Record a reading' }),
  ).toBeVisible()

  for (const destination of ['Record', 'Progress', 'History', 'Books', 'Settings']) {
    await openPage(page, destination)
    await expect(page.locator('.adult-page-heading h1:visible')).toBeVisible()
    await expect(page.locator('.adult-nav-link[aria-current="page"]')).toHaveCSS(
      'background-color',
      blueTheme.accentSoft,
    )
    await expectBlueFoundation(page)
    await expectNoLegacyTheme(page)
  }

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(
    page.getByRole('heading', { name: /^(Hvem vil inn\?|Who is signing in\?)$/ }),
  ).toBeVisible()
  await expectBlueFoundation(page)
  await expectNoLegacyTheme(page)

  await page.locator('input[name="role"][value="child"]').check()
  await page.locator('#gate-password').fill(CHILD_PASSWORD)
  await page.locator('.gate-form .button-primary').click()
  await expect(page.getByRole('heading', { name: /^(Hei|Hi), Testleser$/ })).toBeVisible()
  await expectBlueFoundation(page)
  await expect(page.locator('.stat-streak')).toHaveCSS('background-color', blueTheme.accent)
  await expect(page.locator('.chart-line')).toHaveCSS('stroke', blueTheme.accent)
  await expect(page.locator('.language-option[aria-pressed="true"]')).toHaveCSS(
    'background-color',
    blueTheme.accent,
  )
  await expectNoLegacyTheme(page)
})

test('the adult can change the child display name and the child sees it after signing in', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await signInAdult(page)
  await openPage(page, 'Settings')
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
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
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

test('the chart and History stay navigable with many readings', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await signInAdult(page)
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
  await openPage(page, 'Progress')
  const progressHeading = page.getByRole('heading', { level: 1, name: 'Reading progress' })
  await expect(progressHeading).toBeVisible()
  await page.locator('.skip-link').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('main')).toBeFocused()
  await expect(progressHeading).toBeVisible()
  await expect(page).toHaveURL(/#\/progress$/)
  await expect(page.locator('.chart-point')).toHaveCount(12)
  await expect(page.locator('.pager-status')).toContainText('Page 1 of')
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
  await page.getByRole('button', { name: 'Older', exact: true }).click()
  await expect(page.locator('.pager-status')).not.toContainText('Page 1 of')
  await expect(page.locator('.chart-point')).toHaveCount(12)
  await page.getByRole('button', { name: '30 days', exact: true }).click()
  await expect(page.getByRole('button', { name: '30 days', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('.pager-status')).toContainText('Page 1 of')
  await expect(page.locator('.reading-row')).toHaveCount(0)

  await openPage(page, 'History')
  const historyHeading = page.getByRole('heading', { level: 1, name: 'Reading history' })
  await expect(historyHeading).toBeVisible()
  await page.goBack()
  await expect(progressHeading).toBeVisible()
  await expect(progressHeading).toBeFocused()
  await expect(page).toHaveURL(/#\/progress$/)
  await page.goForward()
  await expect(historyHeading).toBeVisible()
  await expect(historyHeading).toBeFocused()
  await expect(page.locator('.chart-point')).toHaveCount(0)
  await expect(page.locator('.reading-row')).toHaveCount(20)
  await expect(page.locator('.pager-status')).toContainText('Page 1 of')
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
  await page.getByRole('button', { name: 'Older', exact: true }).click()
  await expect(page.locator('.pager-status')).not.toContainText('Page 1 of')
  expect(await page.locator('.reading-row').count()).toBeLessThanOrEqual(20)
})
