import { expect, type Page } from '@playwright/test'

import { osloDate } from '../src/useOsloDate'

export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@example.test'
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'three blue whales'

const MAIL_URL = process.env.E2E_MAIL_URL ?? 'http://127.0.0.1:18091'

/** The newest link that was sent to this address. */
export async function linkSentTo(email: string): Promise<string> {
  const letters = (await (await fetch(`${MAIL_URL}/letters`)).json()) as { to: string; text: string }[]
  const links = letters
    .filter((letter) => letter.to === email)
    .flatMap((letter) => letter.text.match(/https?:\S+#\/(join|new-password|new-email)\/\S+/)?.[0] ?? [])
  const link = links.at(-1)
  if (!link) throw new Error(`No link was sent to ${email}.`)
  return link
}

export interface SeededReading {
  bookId: number
  activityDate: string
  pages: number
  activeSeconds: number
}

/** Calls the API with the page's own session. */
export async function call<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(
    async ({ method, path, body }) => {
      const response = await fetch(path, {
        method,
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`)
      return (response.status === 204 ? null : await response.json()) as T
    },
    { method, path, body },
  )
}

export async function signIn(page: Page, password = ADMIN_PASSWORD, email = ADMIN_EMAIL) {
  await page.goto('/')
  await page.getByLabel('E-post').fill(email)
  await page.getByLabel('Passord', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Logg inn' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /Depth|Dybde/ })).toBeVisible()
}

interface Progress {
  today: string
  readings: { id: number; bookId: number; pages: number; activeSeconds: number }[]
  submarine: { name: string | null; parts: string[]; waiting: number; offer: string[] }
}

export const progress = (page: Page) => call<Progress>(page, 'GET', '/api/progress')

/**
 * Signs in to an app in English with one book to read and only these readings.
 * Parts on the submarine stay from test to test, so tests that need a choice count from there.
 */
export async function startWith(
  page: Page,
  title: string,
  readings: (today: string, mounted: number) => Omit<SeededReading, 'bookId'>[] = () => [],
): Promise<{ bookId: number; today: string; mounted: string[] }> {
  await signIn(page)
  await call(page, 'PATCH', '/api/settings/language', { language: 'en' })
  const { readings: old, submarine } = await progress(page)
  // The day in the page, which dates the pages read there. The server can already be at the next
  // one: many tests set the clock in the page back, and that crosses midnight just after it.
  const today = osloDate(new Date(await page.evaluate(() => Date.now())))
  for (const reading of old) await call(page, 'DELETE', `/api/readings/${reading.id}`)
  const books = await call<{ id: number; title: string; finishedOn: string | null }[]>(
    page,
    'GET',
    '/api/books',
  )
  let bookId = books.find((book) => book.title === title)?.id
  bookId ??= (await call<{ id: number }>(page, 'POST', '/api/books', { title })).id
  for (const reading of readings(today, submarine.parts.length)) {
    await call(page, 'POST', '/api/readings', { bookId, ...reading })
  }
  // Away from the app first. A page that is still loading would write its depth back.
  await page.goto('/api/health')
  await page.evaluate((chosen) => {
    localStorage.clear()
    localStorage.setItem('skill-trail.book', JSON.stringify(chosen))
  }, { bookId, after: { activityDate: today, id: Number.MAX_SAFE_INTEGER } })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible()
  return { bookId, today, mounted: submarine.parts }
}

export const depth = (page: Page) => page.locator('.dive-depth')

/** The depth after this many pages, as the app writes it in English. */
export const metres = (pages: number) => `${(10 * pages).toLocaleString('en')} m`

/** The find that comes up after a descent, before anything else can be pressed. */
export const find = (page: Page) => page.getByRole('dialog').filter({ hasText: 'New find' })

export const closeFind = (page: Page) => find(page).getByRole('button', { name: 'Continue' }).click()

/** Opens a page of the grown-up area from wherever the app is. */
export async function openPage(page: Page, name: string | RegExp) {
  const grownUps = page.getByRole('button', { name: /^(For grown-ups|For voksne)$/ })
  const menu = page.locator('nav.area-menu')
  await expect(grownUps.or(menu)).toBeVisible()
  if (await grownUps.isVisible()) await grownUps.click()
  await menu.getByRole('link', { name, exact: true }).click()
}

export function shiftDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

export async function expectNoHorizontalOverflow(page: Page) {
  const layout = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
  }))
  expect(layout.documentWidth, 'the page should not scroll sideways').toBeLessThanOrEqual(
    layout.viewportWidth,
  )
}

export async function expectTouchTargets(page: Page) {
  const tooSmall = await page
    .locator(
      'button:visible, input:not([type="radio"]):not([type="checkbox"]):visible, select:visible, .area-menu a:visible',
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
