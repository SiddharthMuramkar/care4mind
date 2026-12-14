import 'server-only'

import { headers } from 'next/headers'
import type { NextRequest } from 'next/server'

import { CALLBACK_PATH } from './shared'

const DEFAULT_SESSION_COOKIE = 'wos-session'
const HINT_COOKIE_MAX_AGE = 60 * 60 * 24 * 400

const REGISTERED_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  'www.care4mind.xyz',
  'care4mind.org',
  'www.care4mind.org',
])

function readConfiguredRedirectUri(): string | undefined {
  // Split the key so Next.js/Turbopack does not statically inline a dev .env.local port at build time.
  const key = ['NEXT_PUBLIC', 'WORKOS_REDIRECT_URI'].join('_')
  return process.env[key]?.trim() || undefined
}

/** The name of the encrypted WorkOS session cookie. */
export function workosSessionCookieName(): string {
  return process.env.WORKOS_COOKIE_NAME || DEFAULT_SESSION_COOKIE
}

/** Read the browser-facing origin from a NextRequest (honouring proxy forwarded headers). */
export function requestOrigin(request: NextRequest): string {
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '')
    .split(',')[0]
    ?.trim()
  if ((proto === 'https' || proto === 'http') && host) {
    return `${proto}://${host}`
  }
  return request.nextUrl.origin
}

/**
 * Resolve the browser-facing AuthKit callback URL for the current request.
 * On registered Care4Mind hosts (localhost dev, Playwright on a dynamic port, and all three
 * production domains), derives `/auth/callback/` from the request's own origin so PKCE cookies
 * stay on the exact host the user started from. Falls back to `NEXT_PUBLIC_WORKOS_REDIRECT_URI`.
 */
export function resolveRedirectUri(origin?: string): string | undefined {
  if (origin) {
    try {
      const parsed = new URL(origin)
      if (REGISTERED_HOSTS.has(parsed.hostname)) {
        return new URL(CALLBACK_PATH, parsed.origin).toString()
      }
    } catch {
      // fall through to configured redirect URI
    }
  }
  return readConfiguredRedirectUri()
}

/**
 * When a sign-in or sign-up request arrives on an unregistered host (such as a Vercel alias or
 * preview domain) whose resolved WorkOS callback belongs to a different origin, bounce the
 * browser to that callback origin before starting PKCE so the PKCE verifier cookie is set on
 * the same host that will handle `/auth/callback/`.
 */
export function canonicalAuthStartUrl(
  origin: string,
  redirectUri: string | undefined,
  pathname: string,
  search: string,
): string | undefined {
  if (!redirectUri) return undefined
  try {
    const targetOrigin = new URL(redirectUri).origin
    if (targetOrigin === origin) return undefined
    return new URL(`${pathname}${search}`, targetOrigin).toString()
  } catch {
    return undefined
  }
}

function isHttpsOrUnparseable(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:'
  } catch {
    return true
  }
}

/** Matches WorkOS AuthKit's Secure cookie rule: HTTPS if any origin signal is HTTPS, failing closed. */
export function isSecureOrigin(urls: readonly (string | null | undefined)[]): boolean {
  const candidates = urls.filter((url): url is string => Boolean(url))
  return candidates.length === 0 || candidates.some(isHttpsOrUnparseable)
}

/** Collect origin signals from the active Next.js request headers and runtime redirect URI. */
export async function originUrlsFromHeaders(): Promise<string[]> {
  const list = await headers()
  const proto = list.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  const host = (list.get('x-forwarded-host') || list.get('host') || '').split(',')[0]?.trim()
  const forwarded = proto === 'https' && host ? `https://${host}` : undefined
  return [
    list.get('x-url'),
    list.get('x-redirect-uri'),
    forwarded,
    readConfiguredRedirectUri(),
  ].filter((url): url is string => Boolean(url))
}

/** Cookie attributes for the non-secret browser session hint cookie (`c4m-logged-in`). */
export function sessionHintCookieOptions(
  originUrls: readonly (string | null | undefined)[],
  { expired = false } = {},
) {
  return {
    path: '/',
    httpOnly: false,
    sameSite: 'lax' as const,
    secure: isSecureOrigin(originUrls),
    maxAge: expired ? 0 : HINT_COOKIE_MAX_AGE,
  }
}

/** Cookie attributes matching WorkOS AuthKit's encrypted session cookie when expiring it locally. */
export function expiredWorkosCookieOptions(originUrls: readonly (string | null | undefined)[]) {
  const rawSameSite = (process.env.WORKOS_COOKIE_SAMESITE || 'lax').toLowerCase()
  const sameSite: 'lax' | 'strict' | 'none' =
    rawSameSite === 'strict' || rawSameSite === 'none' ? rawSameSite : 'lax'
  const domain = process.env.WORKOS_COOKIE_DOMAIN || undefined
  return {
    path: '/',
    httpOnly: true,
    sameSite,
    secure: sameSite === 'none' || isSecureOrigin(originUrls),
    maxAge: 0,
    ...(domain ? { domain } : {}),
  }
}

/**
 * Pick a safe Sign-out return URL matching one of the origins registered in WorkOS.
 * Unknown origins (such as ephemeral preview domains) return `undefined` so WorkOS falls back
 * to the environment's default Sign-out URI.
 */
export function resolveLogoutReturnTo(
  originUrls: readonly (string | null | undefined)[],
): string | undefined {
  for (const candidate of originUrls) {
    if (!candidate) continue
    try {
      const parsed = new URL(candidate)
      if (REGISTERED_HOSTS.has(parsed.hostname)) {
        return `${parsed.origin}/`
      }
    } catch {
      continue
    }
  }
  return undefined
}
