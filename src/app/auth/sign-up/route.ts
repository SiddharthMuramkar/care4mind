import { getSignUpUrl } from '@workos-inc/authkit-nextjs'
import { type NextRequest, NextResponse } from 'next/server'

import { readFeatures } from '@/config/features'
import { safeReturnAddress } from '@/lib/auth/return-address'
import { canonicalAuthStartUrl, requestOrigin, resolveRedirectUri } from '@/lib/auth/server'
import { AUTH_ERROR_PATH, SIGN_UP_PATH } from '@/lib/auth/shared'

/** Starts a WorkOS AuthKit PKCE sign-up flow directly (`/auth/sign-up/`). */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!readFeatures(process.env).login) {
    return new NextResponse(null, { status: 404 })
  }

  const origin = requestOrigin(request)
  const redirectUri = resolveRedirectUri(origin)
  const canonicalStart = canonicalAuthStartUrl(
    origin,
    redirectUri,
    SIGN_UP_PATH,
    request.nextUrl.search,
  )
  if (canonicalStart) {
    return NextResponse.redirect(canonicalStart, { headers: { 'Cache-Control': 'no-store' } })
  }

  const returnTo = safeReturnAddress(request.nextUrl.searchParams.get('next'))
  try {
    const url = await getSignUpUrl({
      returnTo,
      ...(redirectUri ? { redirectUri } : {}),
    })
    return NextResponse.redirect(url, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[WorkOS sign-up]', error)
    return NextResponse.redirect(new URL(AUTH_ERROR_PATH, request.url), {
      headers: { 'Cache-Control': 'no-store' },
    })
  }
}
