import { authkit, handleAuthkitProxy } from '@workos-inc/authkit-nextjs'
import { type NextRequest, NextResponse } from 'next/server'

import { readFeatures } from '@/config/features'
import { requestOrigin, resolveRedirectUri, workosSessionCookieName } from '@/lib/auth/server'

const isAuthPath = (pathname: string) =>
  pathname === '/auth' ||
  pathname.startsWith('/auth/') ||
  pathname === '/api/auth' ||
  pathname.startsWith('/api/auth/') ||
  pathname === '/api/questionnaires/karmayoga-scale/submissions' ||
  pathname === '/api/questionnaires/karmayoga-scale/submissions/'

/**
 * WorkOS AuthKit proxy for Next.js 16.
 *
 * Anonymous reads of public pages bypass WorkOS so every reading page stays statically cached
 * with zero per-request auth overhead. Auth routes, Server Actions, and browsers carrying a
 * WorkOS session cookie pass through `authkit()` for session verification and token refresh.
 */
export default async function proxy(request: NextRequest): Promise<NextResponse> {
  if (!readFeatures(process.env).login) {
    return NextResponse.next()
  }

  const pathname = request.nextUrl.pathname
  const isServerAction = request.method === 'POST' && request.headers.has('next-action')
  const hasSessionCookie = request.cookies.has(workosSessionCookieName())

  if (!isAuthPath(pathname) && !isServerAction && !hasSessionCookie) {
    return NextResponse.next()
  }

  const redirectUri = resolveRedirectUri(requestOrigin(request))
  const { headers } = await authkit(request, redirectUri ? { redirectUri } : {})
  return handleAuthkitProxy(request, headers)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|art/|favicon\\.ico|icon\\.|apple-icon\\.|manifest\\.|robots\\.txt|sitemap\\.xml).*)',
  ],
}
