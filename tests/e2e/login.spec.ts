import type { Page } from '@playwright/test'

import { hrefFor } from '@/content'
import {
  AUTH_ERROR_PATH,
  CALLBACK_PATH,
  SESSION_API_PATH,
  SIGN_IN_PATH,
  SIGN_UP_PATH,
} from '@/lib/auth/shared'

import { expect, gotoReady, scrollsSideways, test } from './fixtures'
import { freshEmail, LOGGED_IN, signInInBrowser, workosStandInState } from './login'
import { ROUTES } from './routes'

// WorkOS AuthKit sign-in, questionnaire gate, POST sign-out, and static prerendering invariants.

const LOGIN_ON = ROUTES.some(({ path }) => path === hrefFor({ page: 'privacy' }))
const START = '/questionnaires/karmayoga-scale/'
const FLOW = `${START}take/`

test.skip(!LOGIN_ON, 'the login switch is off in this build')
test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'a deployed site has no local stand-in')

const header = (page: Page) => page.getByRole('banner')

test.describe('the header', () => {
  test('shows Log in beside Search and carries the page to come back to', async ({ page }) => {
    await gotoReady(page, '/concepts/vikshepa/')
    const logIn = header(page).getByRole('link', { name: 'Log in' })
    await expect(logIn).toBeVisible()
    await expect(logIn).toHaveAttribute('href', `${SIGN_IN_PATH}?next=%2Fconcepts%2Fvikshepa%2F`)
  })

  test('carries the query of the page to come back to', async ({ page }) => {
    await gotoReady(page, '/search/?q=shame')
    await expect(header(page).getByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      `${SIGN_IN_PATH}?next=%2Fsearch%2F%3Fq%3Dshame`,
    )
  })

  test('adds no auth requests to a page view for a visitor who isn’t logged in', async ({
    page,
  }) => {
    const authRequests: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/api/auth/') || request.url().includes('/auth/')) {
        authRequests.push(request.url())
      }
    })
    await gotoReady(page, '/concepts/vikshepa/')
    expect(authRequests).toEqual([])
  })
})

test.describe(
  'no legacy bot-protection or custom login scripts remain',
  { tag: '@one-width' },
  () => {
    test('reading and take pages ship no Cloudflare Turnstile or BotID references', async ({
      request,
    }) => {
      for (const path of ['/concepts/vikshepa/', FLOW]) {
        const html = await (await request.get(path)).text()
        const sources = [...html.matchAll(/<script[^>]*\ssrc="(\/_next\/[^"]+)"/g)].map(
          ([, source]) => source as string,
        )
        expect(sources.length, `${path} has scripts`).toBeGreaterThan(0)
        for (const source of sources) {
          const script = await (await request.get(source)).text()
          expect(script, source).not.toContain('challenges.cloudflare.com')
          expect(script, source).not.toContain('cf-turnstile')
          expect(script, source).not.toContain('initBotId')
        }
      }
    })

    test('legacy /log-in/ and /sign-up/ pages no longer exist', async ({ request }) => {
      expect((await request.get('/log-in/')).status()).toBe(404)
      expect((await request.get('/sign-up/')).status()).toBe(404)
    })
  },
)

test.describe('WorkOS AuthKit sign-in and return', { tag: '@one-width' }, () => {
  test('clicks Log in in the header, completes AuthKit, and lands back on the page', async ({
    page,
  }) => {
    await gotoReady(page, '/concepts/vikshepa/')
    await header(page).getByRole('link', { name: 'Log in' }).click()

    await expect(page).toHaveURL('/concepts/vikshepa/')
    await expect(header(page).getByRole('button', { name: 'Log out' })).toBeVisible()
    await expect(header(page).getByRole('link', { name: 'Log in' })).toHaveCount(0)
  })

  test('supports direct Initiate Login URI (/auth/sign-in/) and /auth/sign-up/', async ({
    page,
  }) => {
    await page.goto(SIGN_IN_PATH)
    await expect(page).toHaveURL('/')
    await expect(header(page).getByRole('button', { name: 'Log out' })).toBeVisible()

    await page.context().clearCookies()
    await page.goto(SIGN_UP_PATH)
    await expect(page).toHaveURL('/')
    await expect(header(page).getByRole('button', { name: 'Log out' })).toBeVisible()
  })

  test('refuses an off-site or looping return address and goes home instead', async ({ page }) => {
    await page.goto(`${SIGN_IN_PATH}?next=https%3A%2F%2Fevil.example%2F`)
    await expect(page).toHaveURL('/')
    await expect(header(page).getByRole('button', { name: 'Log out' })).toBeVisible()

    await page.context().clearCookies()
    await page.goto(`${SIGN_IN_PATH}?next=%2Fauth%2Fsign-in%2F`)
    await expect(page).toHaveURL('/')
    await expect(header(page).getByRole('button', { name: 'Log out' })).toBeVisible()
  })
})

test.describe('the header at 320 px', { tag: '@self-width' }, () => {
  test('gives up the Menu drawing, so Log in fits beside it', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await gotoReady(page, '/concepts/vikshepa/')
    await expect(header(page).locator('a', { hasText: 'Menu' }).locator('svg')).toBeHidden()
  })
})

test.describe('Start, while login is on', { tag: '@one-width' }, () => {
  test('redirects logged-out Start through WorkOS AuthKit and returns to the Questionnaire', async ({
    page,
  }) => {
    await gotoReady(page, START)
    await page.getByRole('link', { name: 'Start the Questionnaire' }).click()

    await expect(page).toHaveURL(FLOW)
    await expect(page.getByRole('progressbar', { name: 'Your progress' })).toBeVisible()
    await expect(header(page).getByRole('button', { name: 'Log out' })).toBeVisible()
  })
})

test.describe('a logged-in user', { tag: '@one-width' }, () => {
  test('sees Log out, which ends the WorkOS session via POST and brings back Log in', async ({
    page,
  }, info) => {
    const email = freshEmail(info)
    await signInInBrowser(page, email, { next: '/concepts/vikshepa/' })
    await expect(page).toHaveURL('/concepts/vikshepa/')

    const beforeLogout = (await workosStandInState()).loggedOutSessions.length
    const logOut = header(page).getByRole('button', { name: 'Log out' })
    await expect(logOut).toBeVisible()
    await logOut.click()

    await expect(page).toHaveURL('/')
    await expect(header(page).getByRole('link', { name: 'Log in' })).toBeVisible()
    await expect(header(page).getByRole('button', { name: 'Log out' })).toHaveCount(0)

    const afterLogout = (await workosStandInState()).loggedOutSessions.length
    expect(afterLogout).toBeGreaterThan(beforeLogout)

    await page.reload()
    await expect(header(page).getByRole('link', { name: 'Log in' })).toBeVisible()
    await expect(header(page).getByRole('button', { name: 'Log out' })).toHaveCount(0)
  })

  test.describe('with the saved user-session', () => {
    test.use({ storageState: LOGGED_IN })

    test('goes straight into the Questionnaire from Start', async ({ page }) => {
      await gotoReady(page, START)
      await page.getByRole('link', { name: 'Start the Questionnaire' }).click()
      await expect(page).toHaveURL(FLOW)
      await expect(page.getByRole('progressbar', { name: 'Your progress' })).toBeVisible()
    })

    test('keeps its login through a failed check, and is seen as logged in once it works', async ({
      page,
      context,
    }) => {
      const CHECK = `**${SESSION_API_PATH}`
      await page.route(CHECK, (route) => route.fulfill({ status: 500, body: 'oops' }))
      const answered = page.waitForResponse(CHECK)
      await page.goto('/concepts/vikshepa/')
      await answered
      await page.unroute(CHECK)

      await gotoReady(page, '/concepts/vikshepa/')
      await expect(header(page).getByRole('button', { name: 'Log out' })).toBeVisible()
      expect((await context.cookies()).map(({ name }) => name)).toContain('c4m-logged-in')
    })

    test('has a header that still fits 320 px with the longer Log out', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 })
      await gotoReady(page, '/concepts/vikshepa/')
      await expect(header(page).getByRole('button', { name: 'Log out' })).toBeVisible()
      expect(await scrollsSideways(page)).toEqual([])
    })
  })
})

test.describe('the auth routes and static prerendering', { tag: '@one-width' }, () => {
  test('answers { user: null } at the trailing-slash session endpoint when logged out', async ({
    request,
  }) => {
    const response = await request.get(SESSION_API_PATH)
    expect(response.status()).toBe(200)
    expect(await response.json()).toEqual({ user: null })
  })

  test('leaves static pages statically prerendered with the login switch on', async ({
    request,
  }) => {
    for (const path of ['/', '/concepts/vikshepa/', START, FLOW, '/privacy/']) {
      const response = await request.get(path)
      expect(response.headers()['x-nextjs-prerender'], path).toMatch(/^1\b/)
    }
  })

  test('shows a dismissible retry alert on the homepage when the auth callback fails', async ({
    page,
  }) => {
    await page.goto(`${CALLBACK_PATH}?error=access_denied`)
    await expect(page).toHaveURL(AUTH_ERROR_PATH)
    const alert = page.getByRole('main').getByRole('alert')
    await expect(alert).toBeVisible()
    await expect(alert).toContainText('Sign-in couldn’t be completed. Please try again.')
    await expect(alert.getByRole('link', { name: 'Try signing in again' })).toHaveAttribute(
      'href',
      SIGN_IN_PATH,
    )
    await expect(header(page).getByRole('link', { name: 'Log in' })).toHaveAttribute(
      'href',
      `${SIGN_IN_PATH}?next=%2F`,
    )
    await alert.getByRole('button', { name: 'Dismiss' }).click()
    await expect(alert).toHaveCount(0)
    await expect(page).toHaveURL('/')
  })
})
