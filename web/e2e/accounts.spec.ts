import { expect, test, type Page } from '@playwright/test'

import { ADMIN_EMAIL, ADMIN_PASSWORD, expectNoHorizontalOverflow, expectTouchTargets, linkSentTo, openPage, signIn } from './helpers'

const NEW_PASSWORD = 'nine orange crabs'

const widths = [360, 768, 1280]

/** Looks at the page as it is on a phone, a tablet and a computer. */
async function fitsEverywhere(page: Page) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 })
    await expectNoHorizontalOverflow(page)
    await expectTouchTargets(page)
  }
}

test('a forgotten password is replaced by a link from an email', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Glemt passordet?' }).click()
  await page.getByLabel('E-post').fill(ADMIN_EMAIL)
  await fitsEverywhere(page)
  await page.getByRole('button', { name: 'Send lenke' }).click()
  await expect(page.getByRole('status')).toContainText(`Hvis ${ADMIN_EMAIL} har en konto`)

  await page.goto(await linkSentTo(ADMIN_EMAIL))
  await page.locator('#link-password').fill(NEW_PASSWORD)
  await fitsEverywhere(page)
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('status')).toContainText(/passordet er lagret|password is saved/)
  await expect(page).toHaveURL(/#\/$/)

  // With the new one it works, and the old one comes back in the account page.
  await signIn(page, NEW_PASSWORD)
  await openPage(page, /Settings|Innstillinger/)
  await page.getByRole('button', { name: /Manage the account|Endre kontoen/ }).click()
  await page.getByRole('button', { name: /Change password|Endre passord/ }).click()
  await fitsEverywhere(page)
  await page.locator('#account-old-password').fill(NEW_PASSWORD)
  await page.locator('#account-new-password').fill(ADMIN_PASSWORD)
  await page.getByRole('button', { name: /Save password|Lagre passord/ }).click()
  await expect(page.getByText(/password is changed|Passordet er endret/)).toBeVisible()
})

test('a link that does not exist says so', async ({ page }) => {
  await page.goto('/#/join/made-up')
  await expect(page.getByRole('heading', { name: 'Denne lenka virker ikke' })).toBeVisible()
  await page.getByRole('button', { name: 'Til starten' }).click()
  await expect(page.getByRole('heading', { name: 'Velkommen tilbake' })).toBeVisible()
})
