import 'server-only'

import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

import { isSecureOrigin } from '@/lib/auth/server'

export const ADMIN_COOKIE_NAME = 'c4m-ky-admin'
export const ADMIN_COOKIE_PATH = '/api/admin/karmayoga-scale'
export const ADMIN_SESSION_TTL_SECONDS = 2 * 60 * 60

const DEV_ADMIN_PASSWORD = 'care4mind.xyz'
const DEV_SESSION_SECRET = 'dev-only-karmayoga-admin-session-secret'
const LOGIN_RATE_LIMIT_MAX_FAILURES = 10
const LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000

/** Raised when required admin authentication secrets are missing in production. */
export class AdminConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdminConfigError'
  }
}

/** Return the configured admin password, defaulting to `'care4mind.xyz'` outside production. */
export function resolveAdminPassword(): string | null {
  return (
    process.env.SURVEY_ADMIN_PASSWORD?.trim() ||
    (process.env.VERCEL_ENV === 'production' ? null : DEV_ADMIN_PASSWORD)
  )
}

function resolveSessionSecret(): string | null {
  return (
    process.env.SURVEY_ADMIN_SESSION_SECRET?.trim() ||
    process.env.WORKOS_COOKIE_PASSWORD?.trim() ||
    (process.env.VERCEL_ENV === 'production' ? null : DEV_SESSION_SECRET)
  )
}

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

/** Compare a candidate admin password against the configured password in constant time. */
export function verifyAdminPassword(candidate: string): boolean {
  const expected = resolveAdminPassword()
  if (expected === null) {
    throw new AdminConfigError('SURVEY_ADMIN_PASSWORD is not configured.')
  }
  return timingSafeEqual(sha256Digest(candidate), sha256Digest(expected))
}

/** Sign a short-lived HMAC-SHA256 admin session token. */
export function signAdminSessionToken(nowMs = Date.now()): string {
  const secret = resolveSessionSecret()
  if (secret === null) {
    throw new AdminConfigError('Admin session secret is not configured.')
  }
  const payload = Buffer.from(
    JSON.stringify({ v: 1, exp: Math.floor(nowMs / 1000) + ADMIN_SESSION_TTL_SECONDS }),
    'utf8',
  ).toString('base64url')
  const signature = createHmac('sha256', secret).update(payload, 'utf8').digest('base64url')
  return `${payload}.${signature}`
}

/** Verify an admin session token signature, format, version, and expiry. Never throws. */
export function verifyAdminSessionToken(token: string | undefined, nowMs = Date.now()): boolean {
  if (!token) return false
  const secret = resolveSessionSecret()
  if (secret === null) return false

  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [payload, signature] = parts
  if (!payload || !signature) return false

  try {
    const expectedSignature = createHmac('sha256', secret)
      .update(payload, 'utf8')
      .digest('base64url')
    const providedBuf = Buffer.from(signature, 'utf8')
    const expectedBuf = Buffer.from(expectedSignature, 'utf8')
    if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
      return false
    }

    const decoded: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (typeof decoded !== 'object' || decoded === null) return false
    const record = decoded as { v?: unknown; exp?: unknown }
    return (
      record.v === 1 &&
      typeof record.exp === 'number' &&
      Number.isFinite(record.exp) &&
      record.exp > Math.floor(nowMs / 1000)
    )
  } catch {
    return false
  }
}

/** Cookie attributes for the HttpOnly admin session cookie. */
export function adminCookieOptions(
  originUrls: readonly (string | null | undefined)[],
  { expired = false } = {},
) {
  return {
    path: ADMIN_COOKIE_PATH,
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: isSecureOrigin(originUrls),
    maxAge: expired ? 0 : ADMIN_SESSION_TTL_SECONDS,
  }
}

interface RateLimitBucket {
  count: number
  resetAtMs: number
}

const loginFailureBuckets = new Map<string, RateLimitBucket>()

function pruneExpiredBuckets(nowMs: number): void {
  for (const [key, bucket] of loginFailureBuckets) {
    if (bucket.resetAtMs <= nowMs) {
      loginFailureBuckets.delete(key)
    }
  }
}

/** Extract the best-effort client IP from forwarded request headers. */
export function extractClientIp(requestHeaders: Headers): string {
  const forwarded = requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim()
  if (forwarded) return forwarded
  const realIp = requestHeaders.get('x-real-ip')?.trim()
  if (realIp) return realIp
  return 'unknown'
}

/** Check whether an IP is allowed to attempt an admin login right now. */
export function checkLoginRateLimit(
  ip: string,
  nowMs = Date.now(),
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  pruneExpiredBuckets(nowMs)
  const bucket = loginFailureBuckets.get(ip)
  if (!bucket || bucket.count < LOGIN_RATE_LIMIT_MAX_FAILURES) {
    return { allowed: true }
  }
  const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAtMs - nowMs) / 1000))
  return { allowed: false, retryAfterSeconds }
}

/** Record a failed admin login attempt for an IP within the sliding reset window. */
export function recordLoginFailure(ip: string, nowMs = Date.now()): void {
  const existing = loginFailureBuckets.get(ip)
  if (!existing || existing.resetAtMs <= nowMs) {
    loginFailureBuckets.set(ip, { count: 1, resetAtMs: nowMs + LOGIN_RATE_LIMIT_WINDOW_MS })
    return
  }
  existing.count += 1
}

/** Clear recorded login failures for an IP after a successful login. */
export function clearLoginFailures(ip: string): void {
  loginFailureBuckets.delete(ip)
}

/** Clear all in-memory login rate-limit state (intended for tests). */
export function resetLoginRateLimits(): void {
  loginFailureBuckets.clear()
}
