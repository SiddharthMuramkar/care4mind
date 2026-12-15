import { getSignInUrl } from '@workos-inc/authkit-nextjs'
import { type NextRequest, NextResponse } from 'next/server'

import { readFeatures } from '@/config/features'
import { safeReturnAddress } from '@/lib/auth/return-address'
import { canonicalAuthStartUrl, requestOrigin, resolveRedirectUri } from '@/lib/auth/server'
import { AUTH_ERROR_PATH, SIGN_IN_PATH } from '@/lib/auth/shared'

/**
 * Initiate login URI (`/auth/sign-in/`): starts a WorkOS AuthKit PKCE sign-in flow and redirects
 * to hosted AuthKit, bringing the user back to `?next=` (validated to this site) afterward.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!readFeatures(process.env).login) {
    return new NextResponse(null, { status: 404 })
  }

  const origin = requestOrigin(request)
  const redirectUri = resolveRedirectUri(origin)
  const canonicalStart = canonicalAuthStartUrl(
    origin,
    redirectUri,
    SIGN_IN_PATH,
    request.nextUrl.search,
  )
  if (canonicalStart) {
    return NextResponse.redirect(canonicalStart, { headers: { 'Cache-Control': 'no-store' } })
  }

  const params = request.nextUrl.searchParams
  const returnTo = safeReturnAddress(params.get('next'))
  const loginHint = params.get('login_hint')?.trim()
  const organizationId = params.get('organization_id')?.trim()

  try {
    const url = await getSignInUrl({
      returnTo,
      ...(loginHint && loginHint.length <= 320 ? { loginHint } : {}),
      ...(organizationId && organizationId.length <= 128 ? { organizationId } : {}),
      ...(redirectUri ? { redirectUri } : {}),
    })
    return NextResponse.redirect(url, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[WorkOS sign-in]', error)
    return NextResponse.redirect(new URL(AUTH_ERROR_PATH, request.url), {
      headers: { 'Cache-Control': 'no-store' },
    })
  }
}
