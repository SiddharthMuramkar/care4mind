'use client'

import type { Route } from 'next'
import { usePathname, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState, useSyncExternalStore } from 'react'

import { signOutAction } from '@/lib/auth/actions'
import { AUTH_ERROR_PARAM } from '@/lib/auth/shared'

import { useHydrated } from '../browser'
import { hasSessionHint, isLoggedIn } from './user-session'

const never = () => () => {}

/** Auth initiation routes: starting Log in from one of them returns nowhere new. */
const AUTH_ROUTES = /^\/auth\//

interface LinkProps {
  href: Route
  className?: string | undefined
}

/** Log in, carrying the whole address of this page, its query too, to land back on. */
function LogInLink({ href, className }: LinkProps) {
  const hydrated = useHydrated()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const nextParams = new URLSearchParams(searchParams.toString())
  nextParams.delete(AUTH_ERROR_PARAM)
  const query = nextParams.toString()
  // Only once the page is interactive: a static page was built without a real address to return to.
  const here =
    hydrated && !AUTH_ROUTES.test(pathname)
      ? `?next=${encodeURIComponent(query ? `${pathname}?${query}` : pathname)}`
      : ''
  // Plain anchor rather than next/link: `/auth/sign-in/` redirects off-site to WorkOS AuthKit,
  // so it must perform a full document navigation without RSC prefetching.
  return (
    <a href={`${href}${here}`} className={className}>
      Log in
    </a>
  )
}

/**
 * Log in beside Search, and Log out in its place once a user is in. It reads only a cookie set
 * beside the WorkOS user-session, never the server, so the page around it stays static; the server
 * is asked only for a browser that says it is logged in, and the answer corrects the first guess.
 */
export function LoginSlot({ href, className }: LinkProps) {
  const hinted = useSyncExternalStore(never, hasSessionHint, () => false)
  const [verified, setVerified] = useState<boolean | null>(null)

  useEffect(() => {
    void isLoggedIn().then(setVerified)
  }, [])

  if (verified ?? hinted) {
    return (
      <form action={signOutAction} style={{ display: 'contents' }}>
        <button type="submit" className={className}>
          Log out
        </button>
      </form>
    )
  }
  // The boundary keeps the page static: reading the query is left to the browser.
  return (
    <Suspense
      fallback={
        <a href={href} className={className}>
          Log in
        </a>
      }
    >
      <LogInLink href={href} className={className} />
    </Suspense>
  )
}
