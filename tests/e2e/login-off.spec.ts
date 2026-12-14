import { hrefFor } from '@/content'
import { CALLBACK_PATH, SESSION_API_PATH, SIGN_IN_PATH, SIGN_UP_PATH } from '@/lib/auth/shared'

import { expect, gotoReady, test } from './fixtures'
import { ROUTES } from './routes'

// With the login switch off the site behaves as it did before login existed. These run only on
// a build made with FEATURE_LOGIN=0, as production is until go-live.

const LOGIN_ON = ROUTES.some(({ path }) => path === hrefFor({ page: 'privacy' }))
const START = '/questionnaires/karmayoga-scale/'

test.skip(LOGIN_ON, 'the login switch is on in this build')

test('shows no Log in', async ({ page }) => {
  await gotoReady(page, '/concepts/vikshepa/')
  await expect(page.getByRole('banner').getByRole('link', { name: 'Log in' })).toHaveCount(0)
})

test('shows no link to the Privacy page', async ({ page }) => {
  await gotoReady(page, '/')
  await expect(page.getByRole('link', { name: 'Privacy' })).toHaveCount(0)
})

test('has no Privacy page or legacy login pages', { tag: '@one-width' }, async ({ request }) => {
  for (const path of ['/log-in/', '/sign-up/', '/privacy/']) {
    expect((await request.get(path)).status(), path).toBe(404)
  }
})

test(
  'answers every WorkOS auth route as if it doesn’t exist',
  { tag: '@one-width' },
  async ({ request }) => {
    for (const path of [SIGN_IN_PATH, SIGN_UP_PATH, CALLBACK_PATH, SESSION_API_PATH]) {
      expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404)
    }
  },
)

test(
  'answers every method on an auth route the way an address that doesn’t exist answers',
  { tag: '@one-width' },
  async ({ request }) => {
    const missing = await request.get('/api/nothing/')
    expect(missing.status()).toBe(404)
    for (const path of [SESSION_API_PATH, SIGN_IN_PATH]) {
      for (const method of ['GET', 'OPTIONS', 'PUT', 'DELETE']) {
        const route = await request.fetch(path, { method, maxRedirects: 0 })
        expect(route.status(), `${method} ${path}`).toBe(404)
        expect(route.headers()['content-type'], `${method} ${path}`).toBe(
          missing.headers()['content-type'],
        )
      }
    }
  },
)

test(
  'keeps the Privacy page’s text out of the 404 and its React payload',
  { tag: '@one-width' },
  async ({ request }) => {
    const page = await request.get('/privacy/')
    expect(await page.text()).not.toContain('What we keep')
    const payload = await request.get('/privacy/', { headers: { RSC: '1' } })
    expect(await payload.text()).not.toContain('What we keep')
    const file = await request.get('/privacy.rsc')
    expect(await file.text()).not.toContain('What we keep')
  },
)

test.describe('without JavaScript', { tag: '@one-width' }, () => {
  test.use({ javaScriptEnabled: false })

  test('shows the real 404 page for an address that would be the Privacy page', async ({
    page,
  }) => {
    await page.goto('/privacy/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page isn’t in the book')
  })
})

test(
  'keeps the Menu drawing at 320 px, as there is no Log in to fit',
  { tag: '@self-width' },
  async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await gotoReady(page, '/concepts/vikshepa/')
    await expect(
      page.getByRole('banner').locator('a', { hasText: 'Menu' }).locator('svg'),
    ).toBeVisible()
  },
)

test(
  'lets Start open the Questionnaire as it always has',
  { tag: '@one-width' },
  async ({ page }) => {
    await gotoReady(page, START)
    await page.getByRole('link', { name: 'Start the Questionnaire' }).click()
    await expect(page).toHaveURL(`${START}take/`)
    await expect(page.getByRole('progressbar', { name: 'Your progress' })).toBeVisible()
  },
)
