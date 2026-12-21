import type { Page } from '@playwright/test'

import { hrefFor } from '@/content'
import { PRIVACY_PATH, SESSION_API_PATH } from '@/lib/auth/shared'

import { expectNoAxeViolations } from './axe'
import { expect, gotoReady, test } from './fixtures'
import { tabTo } from './focus-ring'
import { freshEmail, signInInBrowser, workosStandInState } from './login'
import { ROUTES } from './routes'

// The Privacy page and direct WorkOS account deletion, as a user meets them in a browser.

const LOGIN_ON = ROUTES.some(({ path }) => path === hrefFor({ page: 'privacy' }))

test.skip(!LOGIN_ON, 'the login switch is off in this build')
test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'a deployed site has no local stand-in')

const header = (page: Page) => page.getByRole('banner')
const askButton = (page: Page) =>
  page.getByRole('button', { name: 'Delete my account', exact: true })
const confirmButton = (page: Page) => page.getByRole('button', { name: 'Yes, delete my account' })
const cancelButton = (page: Page) => page.getByRole('button', { name: 'Cancel' })

async function userSession(page: Page) {
  const response = await page.request.get(SESSION_API_PATH)
  return (await response.json()) as { user: { id: string; email: string } | null }
}

test.describe('the Privacy page', { tag: '@one-width' }, () => {
  test('is linked from the footer', async ({ page }) => {
    await gotoReady(page, '/')
    await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click()
    await expect(page).toHaveURL(PRIVACY_PATH)
    await expect(page.getByRole('heading', { name: 'Privacy', level: 1 })).toBeVisible()
  })

  test('names Vercel, WorkOS, and Neon (not removed providers) and marks the placeholder contact', async ({
    page,
  }) => {
    await gotoReady(page, PRIVACY_PATH)
    const body = await page.getByRole('main').innerText()
    expect(body).toContain('Vercel')
    expect(body).toContain('WorkOS')
    expect(body).toContain('Neon')
    expect(body).not.toContain('Cloudflare')
    expect(body).not.toContain('Brevo')
    await expect(page.getByText('[CONTACT ADDRESS TO BE ADDED]')).toBeVisible()
  })

  test('offers Delete my account to nobody who isn’t logged in', async ({ page }) => {
    await gotoReady(page, PRIVACY_PATH)
    await expect(askButton(page)).toHaveCount(0)
  })
})

test.describe('Delete my account', { tag: '@one-width' }, () => {
  test('confirms, deletes the WorkOS user, and ends the session', async ({ page }, info) => {
    const email = freshEmail(info)
    await signInInBrowser(page, email, { next: PRIVACY_PATH })
    await expect(page).toHaveURL(PRIVACY_PATH)

    const before = await userSession(page)
    expect(before.user?.email).toBe(email)
    const userId = before.user?.id ?? ''

    await askButton(page).click()
    await expect(confirmButton(page)).toBeVisible()
    await cancelButton(page).click()
    await expect(askButton(page)).toBeVisible()
    expect((await userSession(page)).user?.id, 'cancelling deletes nothing').toBe(userId)

    await askButton(page).click()
    await confirmButton(page).click()

    await expect(page.getByText('Your account has been deleted.')).toBeVisible()
    await expect(page).toHaveURL(`${PRIVACY_PATH}?account-deleted=1`)
    await expect(header(page).getByRole('link', { name: 'Log in' })).toBeVisible()
    expect((await userSession(page)).user).toBeNull()
    expect((await workosStandInState()).deletedUsers).toContain(userId)
  })

  test('asks WorkOS for fresh re-authentication when login is older than 5 minutes', async ({
    page,
  }, info) => {
    const email = freshEmail(info)
    // Simulate a session authenticated 10 minutes ago (past the 300s checkRecentAuth window).
    await signInInBrowser(page, email, { next: PRIVACY_PATH, authTimeOffsetSeconds: -600 })
    const userId = (await userSession(page)).user?.id ?? ''

    await askButton(page).click()
    await confirmButton(page).click()

    // Re-auth redirect completes via WorkOS stand-in with max_age=300 and returns to ?confirm-delete=1.
    await expect(page).toHaveURL(`${PRIVACY_PATH}?confirm-delete=1`)
    await expect(confirmButton(page)).toBeVisible()
    const stateAfterReauth = await workosStandInState()
    expect(
      stateAfterReauth.authorizeRequests.some(
        (req) => req.loginHint === email && req.maxAge === '300',
      ),
    ).toBe(true)
    expect(stateAfterReauth.deletedUsers).not.toContain(userId)

    // With fresh auth_time, confirming now deletes the account.
    await confirmButton(page).click()
    await expect(page.getByText('Your account has been deleted.')).toBeVisible()
    await expect(page).toHaveURL(`${PRIVACY_PATH}?account-deleted=1`)
    expect((await workosStandInState()).deletedUsers).toContain(userId)
  })

  test('works with only a keyboard', async ({ page }, info) => {
    const email = freshEmail(info)
    await signInInBrowser(page, email, { next: PRIVACY_PATH })

    await tabTo(page, askButton(page))
    await page.keyboard.press('Enter')
    await expect(
      page.getByText('Press this to delete your account now. It can’t be undone.'),
    ).toBeFocused()

    await tabTo(page, confirmButton(page))
    await page.keyboard.press('Enter')

    const deleted = page.getByText('Your account has been deleted.')
    await expect(deleted, 'focus lands on the confirmation').toBeFocused()
    await expect(deleted, 'and it is on screen').toBeInViewport()
  })

  test('passes axe at every step', async ({ page }, info) => {
    await gotoReady(page, PRIVACY_PATH)
    await expectNoAxeViolations(page, 'logged-out Privacy page')

    const email = freshEmail(info)
    await signInInBrowser(page, email, { next: PRIVACY_PATH })
    await expect(askButton(page)).toBeVisible()
    await expectNoAxeViolations(page, 'logged-in Privacy page')

    await askButton(page).click()
    await expect(confirmButton(page)).toBeVisible()
    await expectNoAxeViolations(page, 'Delete my account confirmation step')

    await confirmButton(page).click()
    await expect(page.getByText('Your account has been deleted.')).toBeVisible()
    await expectNoAxeViolations(page, 'Account deleted confirmation')
  })
})
