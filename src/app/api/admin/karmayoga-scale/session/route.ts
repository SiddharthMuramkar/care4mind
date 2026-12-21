import { cookies } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

import { originUrlsFromHeaders, requestOrigin } from '@/lib/auth/server'
import {
  ADMIN_COOKIE_NAME,
  AdminConfigError,
  adminCookieOptions,
  checkLoginRateLimit,
  clearLoginFailures,
  extractClientIp,
  recordLoginFailure,
  signAdminSessionToken,
  verifyAdminPassword,
  verifyAdminSessionToken,
} from '@/lib/questionnaires/karmayoga-scale/admin-auth'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MAX_PASSWORD_LENGTH = 256

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Check whether the caller currently holds a valid KarmaYoga Scale admin session cookie. */
export async function GET(): Promise<NextResponse> {
  const store = await cookies()
  const token = store.get(ADMIN_COOKIE_NAME)?.value
  const authenticated = Boolean(token && verifyAdminSessionToken(token))
  return NextResponse.json({ authenticated }, { headers: NO_STORE })
}

/** Verify the admin password with IP rate limiting and issue a signed HttpOnly session cookie. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const ip = extractClientIp(request.headers)
  const limit = checkLoginRateLimit(ip)
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many failed attempts. Please wait and try again.' },
      {
        status: 429,
        headers: {
          ...NO_STORE,
          'Retry-After': String(limit.retryAfterSeconds),
        },
      },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    body = null
  }

  const password = isPlainObject(body) ? body.password : undefined
  if (
    typeof password !== 'string' ||
    password.length === 0 ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    recordLoginFailure(ip)
    return NextResponse.json({ error: 'Incorrect password.' }, { status: 401, headers: NO_STORE })
  }

  let valid: boolean
  try {
    valid = verifyAdminPassword(password)
  } catch (error) {
    if (error instanceof AdminConfigError) {
      return NextResponse.json(
        { error: 'Admin dashboard is not configured.' },
        { status: 503, headers: NO_STORE },
      )
    }
    console.error('[karmayoga-scale admin session POST]', error)
    return NextResponse.json(
      { error: 'Could not verify password.' },
      { status: 500, headers: NO_STORE },
    )
  }

  if (!valid) {
    recordLoginFailure(ip)
    return NextResponse.json({ error: 'Incorrect password.' }, { status: 401, headers: NO_STORE })
  }

  clearLoginFailures(ip)

  let token: string
  try {
    token = signAdminSessionToken()
  } catch (error) {
    if (error instanceof AdminConfigError) {
      return NextResponse.json(
        { error: 'Admin dashboard is not configured.' },
        { status: 503, headers: NO_STORE },
      )
    }
    console.error('[karmayoga-scale admin session sign]', error)
    return NextResponse.json(
      { error: 'Could not create admin session.' },
      { status: 500, headers: NO_STORE },
    )
  }

  const originUrls = [requestOrigin(request), ...(await originUrlsFromHeaders())]
  const store = await cookies()
  store.set(ADMIN_COOKIE_NAME, token, adminCookieOptions(originUrls))

  return NextResponse.json({ authenticated: true }, { headers: NO_STORE })
}

/** Clear the KarmaYoga Scale admin session cookie. */
export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const originUrls = [requestOrigin(request), ...(await originUrlsFromHeaders())]
  const store = await cookies()
  store.set(ADMIN_COOKIE_NAME, '', adminCookieOptions(originUrls, { expired: true }))
  return NextResponse.json({ authenticated: false }, { headers: NO_STORE })
}
