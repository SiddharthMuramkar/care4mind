import { withAuth } from '@workos-inc/authkit-nextjs'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

import { readFeatures } from '@/config/features'
import { originUrlsFromHeaders, sessionHintCookieOptions } from '@/lib/auth/server'
import { SESSION_HINT_COOKIE } from '@/lib/auth/shared'

const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * Lightweight GET session check used by statically rendered pages only when the browser carries
 * the `c4m-logged-in` hint cookie. Keeps anonymous views at zero server requests and zero POSTs.
 */
export async function GET(): Promise<NextResponse> {
  if (!readFeatures(process.env).login) {
    return new NextResponse(null, { status: 404 })
  }

  const { user } = await withAuth()
  const store = await cookies()
  const originUrls = await originUrlsFromHeaders()

  if (!user) {
    if (store.has(SESSION_HINT_COOKIE)) {
      store.set(SESSION_HINT_COOKIE, '', sessionHintCookieOptions(originUrls, { expired: true }))
    }
    return NextResponse.json({ user: null }, { headers: NO_STORE })
  }

  if (store.get(SESSION_HINT_COOKIE)?.value !== '1') {
    store.set(SESSION_HINT_COOKIE, '1', sessionHintCookieOptions(originUrls))
  }

  return NextResponse.json(
    {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      },
    },
    { headers: NO_STORE },
  )
}
