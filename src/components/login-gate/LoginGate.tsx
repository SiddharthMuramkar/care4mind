'use client'

import { useEffect, useState, type ReactNode } from 'react'

import { useHydrated } from '../browser'
import { getSessionUser, LoginSessionContext, type SessionUser } from '../login-slot'
import styles from './LoginGate.module.css'

/**
 * What only a logged-in user may reach: a static page, so the check happens in the browser,
 * after hydration, and nothing about the page itself becomes dynamic. A visitor who isn't
 * logged in is sent to WorkOS AuthKit via `/auth/sign-in/` and brought back here afterwards.
 */
export function LoginGate({ logIn, children }: { logIn: string; children: ReactNode }) {
  const hydrated = useHydrated()
  const [user, setUser] = useState<SessionUser | null>(null)

  useEffect(() => {
    let cancelled = false
    void getSessionUser().then((sessionUser) => {
      if (cancelled) return
      if (sessionUser) setUser(sessionUser)
      else {
        window.location.replace(`${logIn}?next=${encodeURIComponent(window.location.pathname)}`)
      }
    })
    return () => {
      cancelled = true
    }
  }, [logIn])

  if (user) return <LoginSessionContext value={user}>{children}</LoginSessionContext>
  // Before hydration there is nothing to say: this page already explains that it needs JavaScript.
  if (!hydrated) return null
  return (
    <p className={styles.checking} role="status">
      Checking that you’re logged in…
    </p>
  )
}
