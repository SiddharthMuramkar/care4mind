import { getSignUpUrl } from '@workos-inc/authkit-nextjs'
import { type NextRequest, NextResponse } from 'next/server'

import { readFeatures } from '@/config/features'
import { safeReturnAddress } from '@/lib/auth/return-address'
import { requestOrigin, resolveRedirectUri } from '@/lib/auth/server'

/** Starts a WorkOS AuthKit PKCE sign-up flow directly (`/auth/sign-up/`). */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!readFeatures(process.env).login) {
    return new NextResponse(null, { status: 404 })
  }

  const returnTo = safeReturnAddress(request.nextUrl.searchParams.get('next'))
  const redirectUri = resolveRedirectUri(requestOrigin(request))
  const url = await getSignUpUrl({
    returnTo,
    ...(redirectUri ? { redirectUri } : {}),
  })
  return NextResponse.redirect(url, { headers: { 'Cache-Control': 'no-store' } })
}
