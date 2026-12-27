import { createHmac } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { expect, test, type Page } from '@playwright/test'

import {
  ADMIN_PASSWORD,
  call,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  linkSentTo,
  openPage,
  progress,
  signIn,
} from './helpers'

const GUEST = 'guest@example.test'
const NEW_ADDRESS = 'new-address@example.test'
const PASSWORD = 'nine orange crabs'
const NEW_PASSWORD = 'seven quiet lanterns'

/** Looks at the page as it is on a phone, a tablet and a computer. */
async function fitsEverywhere(page: Page) {
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await expectNoHorizontalOverflow(page)
    await expectTouchTargets(page)
  }
}

/** What an authenticator app shows for this key (RFC 6238). */
function codeFor(key: string, when = Date.now()): string {
  const bits = [...key.replaceAll(' ', '')]
    .map((letter) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5, '0'))
    .join('')
  const secret = Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)))
  const step = Buffer.alloc(8)
  step.writeBigInt64BE(BigInt(Math.floor(when / 30_000)))
  const digest = createHmac('sha1', secret).update(step).digest()
  const number = digest.readUInt32BE(digest[19] & 15) & 0x7fffffff
  return String(number % 1_000_000).padStart(6, '0')
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

// One story, because the authenticator app is added once and every code works once.
test('somebody is invited, has an account of their own, and can be blocked', async ({ browser }) => {
  test.setTimeout(120_000)
  let key = ''
  const admin = await (await browser.newContext()).newPage()
  const guest = await (await browser.newContext()).newPage()

  await test.step('the administrator adds the authenticator app', async () => {
    await admin.goto('/')
    await signIn(admin)
    await call(admin, 'PATCH', '/api/settings/language', { language: 'en' })
    await admin.reload()
    await openPage(admin, 'Settings')
    await button(admin, 'Manage accounts').click()
    await admin.getByLabel('Your password').fill(ADMIN_PASSWORD)
    await fitsEverywhere(admin)
    await button(admin, 'Add the app').click()
    key = await admin.locator('.setup-key').innerText()
    await fitsEverywhere(admin)
    await admin.getByLabel('Code from the app').fill(codeFor(key))
    await button(admin, 'Open').click()
    await expect(admin.getByRole('heading', { name: 'Invite somebody' })).toBeVisible()
  })

  await test.step('an invitation becomes an account with nothing in it', async () => {
    await admin.getByLabel('Email', { exact: true }).fill(GUEST)
    await button(admin, 'Send invitation').click()
    await expect(admin.getByText(`The invitation is on its way to ${GUEST}.`)).toBeVisible()
    await expect(button(admin, 'Cancel the invitation')).toBeVisible()

    await guest.goto(await linkSentTo(GUEST))
    await expect(guest.getByRole('heading', { name: 'Welcome aboard' })).toBeVisible()
    await guest.getByRole('link', { name: 'Privacy' }).click()
    await expect(guest.getByRole('heading', { name: 'What is stored' })).toBeVisible()
    await fitsEverywhere(guest)
    await button(guest, 'Back').click()
    await guest.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await fitsEverywhere(guest)
    await button(guest, 'Join').click()
    await expect(button(guest, 'For grown-ups')).toBeVisible()
    await expect(guest).toHaveURL(/#\/$/)
    expect((await progress(guest)).readings).toEqual([])
    const { id: bookId } = await call<{ id: number }>(guest, 'POST', '/api/books', { title: 'Guest book' })
    const { today } = await progress(guest)
    await call(guest, 'POST', '/api/readings', { bookId, activityDate: today, pages: 1, activeSeconds: 200 })
    expect((await progress(guest)).readings).toHaveLength(1)
    const titles = (await call<{ title: string }[]>(admin, 'GET', '/api/books')).map(({ title }) => title)
    expect(titles).not.toContain('Guest book')
  })

  await test.step('they move to another address', async () => {
    await guest.reload()
    await openPage(guest, 'Settings')
    await button(guest, 'Manage the account').click()
    await fitsEverywhere(guest)
    await button(guest, 'Change address').click()
    await guest.getByLabel('New email address').fill(NEW_ADDRESS)
    await guest.getByLabel('Your password').fill(PASSWORD)
    await fitsEverywhere(guest)
    await guest.locator('button[type=submit]').click()
    await expect(guest.getByText(NEW_ADDRESS)).toBeVisible()
    await guest.goto(await linkSentTo(NEW_ADDRESS))
    await button(guest, 'Use this address').click()
    await expect(guest.getByText(`You sign in with ${NEW_ADDRESS} from now on.`)).toBeVisible()
    await button(guest, 'To the dive').click()
  })

  await test.step('they forget the password and choose another one', async () => {
    await openPage(guest, 'Settings')
    await button(guest, 'Sign out').click()
    await button(guest, 'Forgot your password?').click()
    await guest.getByLabel('Email', { exact: true }).fill(NEW_ADDRESS)
    await fitsEverywhere(guest)
    await button(guest, 'Send link').click()
    await expect(guest.getByRole('status')).toContainText(`If ${NEW_ADDRESS} has an account`)
    await guest.goto(await linkSentTo(NEW_ADDRESS))
    await guest.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
    await fitsEverywhere(guest)
    await button(guest, 'Save password').click()
    await expect(guest.getByText('Your new password is saved. Sign in with it.')).toBeVisible()
    await expect(guest).toHaveURL(/#\/$/)
    await signIn(guest, NEW_PASSWORD, NEW_ADDRESS)
  })

  const theirs = admin.locator('li').filter({ hasText: NEW_ADDRESS }).filter({ has: admin.getByRole('button') })
  const act = (name: string) => theirs.getByRole('button', { name, exact: true }).click()

  await test.step('the administrator blocks them, and lets them in again', async () => {
    await button(admin, 'Close now').click()
    await admin.getByLabel('Your password').fill(ADMIN_PASSWORD)
    // The one after the current one. The current one may have been used already.
    await admin.getByLabel('Code from the app').fill(codeFor(key, Date.now() + 30_000))
    await fitsEverywhere(admin)
    await button(admin, 'Open').click()
    await act('Block')
    await expect(theirs.getByText('Blocked', { exact: true })).toBeVisible()
    await fitsEverywhere(admin)

    await guest.reload()
    await expect(guest.getByRole('button', { name: 'Logg inn' })).toBeVisible()
    await guest.getByLabel('E-post').fill(NEW_ADDRESS)
    await guest.getByLabel('Passord', { exact: true }).fill(NEW_PASSWORD)
    await guest.getByRole('button', { name: 'Logg inn' }).click()
    await expect(guest.getByRole('alert')).toHaveText('Denne kontoen er sperret.')

    await act('Unblock')
    await expect(admin.getByText(`${NEW_ADDRESS} can sign in again.`)).toBeVisible()
    await signIn(guest, NEW_PASSWORD, NEW_ADDRESS)
    expect((await progress(guest)).readings).toHaveLength(1)
  })

  await test.step('they delete the account', async () => {
    await openPage(guest, 'Settings')
    await button(guest, 'Manage the account').click()
    await button(guest, 'Delete the account').click()
    await guest.getByLabel('Your password').fill(NEW_PASSWORD)
    await fitsEverywhere(guest)
    await button(guest, 'Delete everything').click()
    await expect(guest.getByRole('status')).toHaveText(/^(The account is deleted|Kontoen er slettet)\.$/)
    await act('Sign out everywhere')
    await expect(admin.getByRole('alert')).toHaveText('That account is blocked or gone.')
    await expect(theirs).toHaveCount(0)
    await expect(admin.getByText('Deleted their own account')).toBeVisible()
  })
})

test('a link that does not exist says so', async ({ page }) => {
  await page.goto('/#/join/made-up')
  await expect(page.getByRole('heading', { name: 'Denne lenka virker ikke' })).toBeVisible()
  await page.getByRole('button', { name: 'Til starten' }).click()
  await expect(page.getByRole('heading', { name: 'Velkommen tilbake' })).toBeVisible()
})
