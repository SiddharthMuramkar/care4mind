import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { GET as sessionGet } from '@/app/api/auth/session/route'
import { GET as callbackGet } from '@/app/auth/callback/route'
import { GET as signInGet } from '@/app/auth/sign-in/route'
import { GET as signUpGet } from '@/app/auth/sign-up/route'
import {
  canonicalAuthStartUrl,
  isSecureOrigin,
  resolveLogoutReturnTo,
  resolveRedirectUri,
} from '@/lib/auth/server'
import proxy from '@/proxy'

afterEach(() => vi.unstubAllEnvs())

describe('WorkOS route handlers when FEATURE_LOGIN=0', () => {
  it('returns 404 for every auth route', async () => {
    vi.stubEnv('FEATURE_LOGIN', '0')
    expect((await signInGet(new NextRequest('http://localhost:3000/auth/sign-in/'))).status).toBe(
      404,
    )
    expect((await signUpGet(new NextRequest('http://localhost:3000/auth/sign-up/'))).status).toBe(
      404,
    )
    expect(
      (await callbackGet(new NextRequest('http://localhost:3000/auth/callback/'))).status,
    ).toBe(404)
    expect((await sessionGet()).status).toBe(404)
  })
})

describe('WorkOS proxy bypass rules', () => {
  it('passes through when FEATURE_LOGIN=0', async () => {
    vi.stubEnv('FEATURE_LOGIN', '0')
    const response = await proxy(new NextRequest('http://localhost:3000/api/auth/session/'))
    expect(response.headers.get('x-middleware-next')).toBe('1')
  })

  it('passes anonymous public page GETs through without invoking WorkOS', async () => {
    vi.stubEnv('FEATURE_LOGIN', '1')
    const response = await proxy(new NextRequest('http://localhost:3000/concepts/vikshepa/'))
    expect(response.headers.get('x-middleware-next')).toBe('1')
  })
})

describe('WorkOS server helpers', () => {
  it('derives the callback URL from the request origin on registered Care4Mind hosts', () => {
    vi.stubEnv('NEXT_PUBLIC_WORKOS_REDIRECT_URI', 'http://localhost:3000/auth/callback/')
    expect(resolveRedirectUri('http://localhost:3100')).toBe('http://localhost:3100/auth/callback/')
    expect(resolveRedirectUri('https://care4mind.org')).toBe('https://care4mind.org/auth/callback/')
  })

  it('falls back to NEXT_PUBLIC_WORKOS_REDIRECT_URI on unregistered preview hosts', () => {
    vi.stubEnv('NEXT_PUBLIC_WORKOS_REDIRECT_URI', 'https://www.care4mind.xyz/auth/callback/')
    expect(resolveRedirectUri('https://care4mind-preview-123.vercel.app')).toBe(
      'https://www.care4mind.xyz/auth/callback/',
    )
  })

  it('marks cookies Secure on HTTPS or empty signals, and non-Secure on HTTP localhost', () => {
    expect(isSecureOrigin([])).toBe(true)
    expect(isSecureOrigin(['https://www.care4mind.xyz/auth/callback/'])).toBe(true)
    expect(isSecureOrigin(['http://localhost:3000/auth/callback/'])).toBe(false)
    expect(
      isSecureOrigin(['http://localhost:3000/', 'https://www.care4mind.xyz/auth/callback/']),
    ).toBe(true)
  })

  it('resolves Sign-out returnTo only for registered Care4Mind origins', () => {
    expect(resolveLogoutReturnTo(['http://localhost:3000/privacy/'])).toBe('http://localhost:3000/')
    expect(resolveLogoutReturnTo(['https://care4mind.org/concepts/'])).toBe(
      'https://care4mind.org/',
    )
    expect(resolveLogoutReturnTo(['https://care4mind-preview-123.vercel.app/'])).toBeUndefined()
  })

  it('bounces unregistered hosts to the callback origin before starting PKCE', async () => {
    vi.stubEnv('FEATURE_LOGIN', '1')
    vi.stubEnv('NEXT_PUBLIC_WORKOS_REDIRECT_URI', 'https://www.care4mind.xyz/auth/callback/')

    expect(
      canonicalAuthStartUrl(
        'https://www.care4mind.xyz',
        'https://www.care4mind.xyz/auth/callback/',
        '/auth/sign-in/',
        '?next=%2Fstart%2F',
      ),
    ).toBeUndefined()
    expect(
      canonicalAuthStartUrl(
        'https://care4mind-preview-123.vercel.app',
        'https://www.care4mind.xyz/auth/callback/',
        '/auth/sign-in/',
        '?next=%2Fstart%2F',
      ),
    ).toBe('https://www.care4mind.xyz/auth/sign-in/?next=%2Fstart%2F')

    const signInRes = await signInGet(
      new NextRequest('https://care4mind-preview-123.vercel.app/auth/sign-in/?next=%2Fstart%2F'),
    )
    expect(signInRes.status).toBe(307)
    expect(signInRes.headers.get('location')).toBe(
      'https://www.care4mind.xyz/auth/sign-in/?next=%2Fstart%2F',
    )
    expect(signInRes.headers.get('cache-control')).toBe('no-store')
    expect(signInRes.headers.get('set-cookie')).toBeNull()

    const signUpRes = await signUpGet(
      new NextRequest('https://care4mind-preview-123.vercel.app/auth/sign-up/?next=%2Fstart%2F'),
    )
    expect(signUpRes.status).toBe(307)
    expect(signUpRes.headers.get('location')).toBe(
      'https://www.care4mind.xyz/auth/sign-up/?next=%2Fstart%2F',
    )
    expect(signUpRes.headers.get('cache-control')).toBe('no-store')
    expect(signUpRes.headers.get('set-cookie')).toBeNull()
  })

  it('redirects cleanly to /?auth=error when the callback fails without a valid code', async () => {
    vi.stubEnv('FEATURE_LOGIN', '1')
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const response = await callbackGet(
        new NextRequest('http://localhost:3000/auth/callback/?error=access_denied'),
      )
      expect(response.status).toBe(307)
      expect(response.headers.get('location')).toBe('http://localhost:3000/?auth=error')
      expect(response.headers.get('cache-control')).toContain('no-store')
    } finally {
      errorSpy.mockRestore()
    }
  })
})
