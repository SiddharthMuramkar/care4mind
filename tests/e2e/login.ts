import { randomUUID } from 'node:crypto'

import { expect, type Page, type TestInfo } from '@playwright/test'

import { SIGN_IN_PATH } from '@/lib/auth/shared'

/** The saved cookies a spec that opens a take page starts from (global-setup.ts writes them). */
export const LOGGED_IN = 'playwright/.cache/logged-in.json'

const standIn = () => `http://127.0.0.1:${Number(process.env.E2E_PORT || 3100) + 1}`

/** An address no other test run has used, named after the test for a readable failure. */
export function freshEmail(info: TestInfo): string {
  const slug = info.title.replace(/\W+/g, '-').slice(0, 30).toLowerCase()
  return `${slug}-${randomUUID().slice(0, 8)}@example.test`
}

/** Configure the WorkOS stand-in for the next sign-in matching `email` (e.g. a stale `auth_time`). */
export async function queueNextWorkosAuth(options: {
  email?: string
  firstName?: string
  lastName?: string
  authTimeOffsetSeconds?: number
}) {
  const response = await fetch(`${standIn()}/__test__/next-auth`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(options),
  })
  if (!response.ok) throw new Error(`queueNextWorkosAuth failed: ${response.status}`)
}

/** Read recorded WorkOS stand-in actions (deleted users, logged-out sessions, authorize requests). */
export async function workosStandInState(): Promise<{
  deletedUsers: string[]
  loggedOutSessions: string[]
  authorizeRequests: Array<{
    loginHint: string | null
    maxAge: string | null
    screenHint: string | null
    redirectUri: string | null
  }>
}> {
  const response = await fetch(`${standIn()}/__test__/state`)
  return (await response.json()) as {
    deletedUsers: string[]
    loggedOutSessions: string[]
    authorizeRequests: Array<{
      loginHint: string | null
      maxAge: string | null
      screenHint: string | null
      redirectUri: string | null
    }>
  }
}

/** Sign a user in via the real `/auth/sign-in/` -> WorkOS stand-in -> `/auth/callback/` flow. */
export async function signInInBrowser(
  page: Page,
  email: string,
  options: { next?: string; authTimeOffsetSeconds?: number } = {},
) {
  if (options.authTimeOffsetSeconds !== undefined) {
    await queueNextWorkosAuth({ email, authTimeOffsetSeconds: options.authTimeOffsetSeconds })
  }
  const params = new URLSearchParams({ login_hint: email })
  if (options.next) params.set('next', options.next)
  await page.goto(`${SIGN_IN_PATH}?${params.toString()}`)
  await expect(page.getByRole('banner').getByRole('button', { name: 'Log out' })).toBeVisible()
}
