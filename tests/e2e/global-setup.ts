import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { request } from '@playwright/test'

import { readFeatures } from '@/config/features'

import { LOGGED_IN } from './login'

const EMAIL = 'logged-in-user@example.test'

/**
 * Sign one user in through the real WorkOS AuthKit route (`/auth/sign-in/` -> stand-in ->
 * `/auth/callback/`), once, and save the cookies it gets: any spec that opens a take page starts
 * from them. With the login switch off there is nothing to log in to, and a deployed site has no
 * stand-in to log in with, so it saves no cookies at all.
 */
export default async function globalSetup() {
  const port = process.env.E2E_PORT || 3100
  rmSync(`.next/e2e-karmayoga-submissions-${port}.json`, { force: true })
  mkdirSync(dirname(LOGGED_IN), { recursive: true })
  if (process.env.PLAYWRIGHT_BASE_URL || !readFeatures(process.env).login) {
    writeFileSync(LOGGED_IN, JSON.stringify({ cookies: [], origins: [] }))
    return
  }

  const baseURL = `http://localhost:${process.env.E2E_PORT || 3100}`
  const api = await request.newContext({ baseURL })
  const response = await api.get(`/auth/sign-in/?login_hint=${encodeURIComponent(EMAIL)}`)
  if (!response.ok()) {
    throw new Error(`WorkOS AuthKit globalSetup sign-in answered ${response.status()}.`)
  }
  const sessionRes = await api.get('/api/auth/session/')
  const session = (await sessionRes.json()) as { user: { email: string } | null }
  if (session.user?.email !== EMAIL) {
    throw new Error(`WorkOS AuthKit globalSetup expected ${EMAIL}, got ${JSON.stringify(session)}.`)
  }
  await api.storageState({ path: LOGGED_IN })
  await api.dispose()
}
