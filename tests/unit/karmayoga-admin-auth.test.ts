import { createHmac } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ADMIN_COOKIE_NAME,
  ADMIN_COOKIE_PATH,
  ADMIN_SESSION_TTL_SECONDS,
  AdminConfigError,
  adminCookieOptions,
  checkLoginRateLimit,
  clearLoginFailures,
  extractClientIp,
  recordLoginFailure,
  resetLoginRateLimits,
  resolveAdminPassword,
  signAdminSessionToken,
  verifyAdminPassword,
  verifyAdminSessionToken,
} from '@/lib/questionnaires/karmayoga-scale/admin-auth'

beforeEach(() => {
  resetLoginRateLimits()
  vi.stubEnv('VERCEL_ENV', 'preview')
  vi.stubEnv('SURVEY_ADMIN_PASSWORD', '')
  vi.stubEnv('SURVEY_ADMIN_SESSION_SECRET', '')
  vi.stubEnv('WORKOS_COOKIE_PASSWORD', '')
})

afterEach(() => {
  resetLoginRateLimits()
  vi.unstubAllEnvs()
})

describe('admin password configuration and verification', () => {
  it('defaults to care4mind.xyz outside production and requires SURVEY_ADMIN_PASSWORD in production', () => {
    expect(resolveAdminPassword()).toBe('care4mind.xyz')
    expect(verifyAdminPassword('care4mind.xyz')).toBe(true)
    expect(verifyAdminPassword('care4mind')).toBe(false)
    expect(verifyAdminPassword('wrong')).toBe(false)

    vi.stubEnv('VERCEL_ENV', 'production')
    expect(resolveAdminPassword()).toBeNull()
    expect(() => verifyAdminPassword('care4mind.xyz')).toThrow(AdminConfigError)

    vi.stubEnv('SURVEY_ADMIN_PASSWORD', '  s3cr3t-pass  ')
    expect(resolveAdminPassword()).toBe('s3cr3t-pass')
    expect(verifyAdminPassword('s3cr3t-pass')).toBe(true)
    expect(verifyAdminPassword('s3cr3t-pass ')).toBe(false)
  })
})

describe('admin session token signing and verification', () => {
  it('signs and verifies tokens until expiry and rejects tampered or malformed inputs', () => {
    const nowMs = 1_700_000_000_000
    const token = signAdminSessionToken(nowMs)
    const expMs = (Math.floor(nowMs / 1000) + ADMIN_SESSION_TTL_SECONDS) * 1000

    expect(verifyAdminSessionToken(token, expMs - 1000)).toBe(true)
    expect(verifyAdminSessionToken(token, expMs)).toBe(false)

    const [payload = '', signature = ''] = token.split('.')
    const flippedSig = `${signature.slice(0, -1)}${signature.endsWith('a') ? 'b' : 'a'}`
    expect(verifyAdminSessionToken(`${payload}.${flippedSig}`, nowMs)).toBe(false)
    expect(verifyAdminSessionToken(`x${payload}.${signature}`, nowMs)).toBe(false)
    expect(verifyAdminSessionToken(undefined, nowMs)).toBe(false)
    expect(verifyAdminSessionToken('', nowMs)).toBe(false)
    expect(verifyAdminSessionToken('singlepart', nowMs)).toBe(false)
    expect(verifyAdminSessionToken('a.b.c', nowMs)).toBe(false)
    expect(verifyAdminSessionToken('.', nowMs)).toBe(false)
  })

  it('uses SURVEY_ADMIN_SESSION_SECRET, falls back to WORKOS_COOKIE_PASSWORD, and fails closed in production', () => {
    const nowMs = 1_700_000_000_000
    vi.stubEnv('WORKOS_COOKIE_PASSWORD', 'workos-secret-value')
    const workosToken = signAdminSessionToken(nowMs)
    expect(verifyAdminSessionToken(workosToken, nowMs)).toBe(true)

    vi.stubEnv('SURVEY_ADMIN_SESSION_SECRET', 'dedicated-secret-value')
    expect(verifyAdminSessionToken(workosToken, nowMs)).toBe(false)
    const dedicatedToken = signAdminSessionToken(nowMs)
    expect(verifyAdminSessionToken(dedicatedToken, nowMs)).toBe(true)

    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('SURVEY_ADMIN_SESSION_SECRET', '')
    vi.stubEnv('WORKOS_COOKIE_PASSWORD', '')
    expect(() => signAdminSessionToken(nowMs)).toThrow(AdminConfigError)
    expect(verifyAdminSessionToken(dedicatedToken, nowMs)).toBe(false)
  })

  it('rejects valid signatures for unsupported versions or invalid payloads', () => {
    const nowMs = 1_700_000_000_000
    const secret = 'test-secret'
    vi.stubEnv('SURVEY_ADMIN_SESSION_SECRET', secret)

    const signRaw = (raw: string) => {
      const payload = Buffer.from(raw, 'utf8').toString('base64url')
      const sig = createHmac('sha256', secret).update(payload, 'utf8').digest('base64url')
      return `${payload}.${sig}`
    }

    const futureExp = Math.floor(nowMs / 1000) + 60
    expect(verifyAdminSessionToken(signRaw(JSON.stringify({ v: 2, exp: futureExp })), nowMs)).toBe(
      false,
    )
    expect(verifyAdminSessionToken(signRaw(JSON.stringify({ v: 1, exp: 'later' })), nowMs)).toBe(
      false,
    )
    expect(verifyAdminSessionToken(signRaw('not-json'), nowMs)).toBe(false)
    expect(verifyAdminSessionToken(signRaw('null'), nowMs)).toBe(false)
  })
})

describe('admin cookie options and login rate limiting', () => {
  it('builds strict HttpOnly cookie attributes scoped to the admin API path', () => {
    expect(ADMIN_COOKIE_NAME).toBe('c4m-ky-admin')
    expect(ADMIN_COOKIE_PATH).toBe('/api/admin/karmayoga-scale')
    expect(adminCookieOptions(['http://localhost:3000/'])).toEqual({
      path: ADMIN_COOKIE_PATH,
      httpOnly: true,
      sameSite: 'strict',
      secure: false,
      maxAge: ADMIN_SESSION_TTL_SECONDS,
    })
    expect(adminCookieOptions(['https://care4mind.org/'], { expired: true })).toEqual({
      path: ADMIN_COOKIE_PATH,
      httpOnly: true,
      sameSite: 'strict',
      secure: true,
      maxAge: 0,
    })
    expect(adminCookieOptions([]).secure).toBe(true)
  })

  it('extracts client IPs from forwarded headers with unknown fallback', () => {
    const forwarded = new Headers({ 'x-forwarded-for': ' 203.0.113.5 , 10.0.0.1' })
    expect(extractClientIp(forwarded)).toBe('203.0.113.5')
    expect(extractClientIp(new Headers({ 'x-real-ip': ' 198.51.100.9 ' }))).toBe('198.51.100.9')
    expect(extractClientIp(new Headers())).toBe('unknown')
  })

  it('blocks after 10 failures per 15-minute window, isolates IPs, clears, and expires', () => {
    const startMs = 1_700_000_000_000
    for (let i = 0; i < 9; i += 1) {
      recordLoginFailure('1.2.3.4', startMs)
      expect(checkLoginRateLimit('1.2.3.4', startMs)).toEqual({ allowed: true })
    }

    recordLoginFailure('1.2.3.4', startMs)
    const blocked = checkLoginRateLimit('1.2.3.4', startMs + 1000)
    expect(blocked.allowed).toBe(false)
    if (!blocked.allowed) {
      expect(blocked.retryAfterSeconds).toBe(15 * 60 - 1)
    }

    expect(checkLoginRateLimit('5.6.7.8', startMs)).toEqual({ allowed: true })

    clearLoginFailures('1.2.3.4')
    expect(checkLoginRateLimit('1.2.3.4', startMs)).toEqual({ allowed: true })

    for (let i = 0; i < 10; i += 1) {
      recordLoginFailure('9.9.9.9', startMs)
    }
    expect(checkLoginRateLimit('9.9.9.9', startMs + 15 * 60 * 1000).allowed).toBe(true)
  })
})
