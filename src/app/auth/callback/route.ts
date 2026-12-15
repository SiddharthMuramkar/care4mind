import { handleAuth } from '@workos-inc/authkit-nextjs'
import { cookies } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

import { readFeatures } from '@/config/features'
import { originUrlsFromHeaders, sessionHintCookieOptions } from '@/lib/auth/server'
import { AUTH_ERROR_PATH, SESSION_HINT_COOKIE } from '@/lib/auth/shared'

const authCallback = handleAuth({
  returnPathname: '/',
  async onSuccess() {
    const originUrls = await originUrlsFromHeaders()
    const store = await cookies()
    store.set(SESSION_HINT_COOKIE, '1', sessionHintCookieOptions(originUrls))
  },
  onError({ error, request }) {
    console.error('[WorkOS auth callback]', error)
    return NextResponse.redirect(new URL(AUTH_ERROR_PATH, request.url), {
      headers: { 'Cache-Control': 'no-store' },
    })
  },
})

/** WorkOS AuthKit OAuth/PKCE callback endpoint (`/auth/callback/`). */
export async function GET(request: NextRequest): Promise<Response> {
  if (!readFeatures(process.env).login) {
    return new NextResponse(null, { status: 404 })
  }
  return authCallback(request)
}
