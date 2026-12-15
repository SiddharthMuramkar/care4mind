'use client'

import { useState, useSyncExternalStore } from 'react'

import { AUTH_ERROR_PARAM, AUTH_ERROR_VALUE, SIGN_IN_PATH } from '@/lib/auth/shared'

import styles from './AuthErrorNotice.module.css'

const never = () => () => {}

/**
 * Displays generic sign-in failure feedback when auth routes redirect to `/?auth=error`.
 * Reads `window.location.search` only in the browser so the homepage stays statically rendered.
 */
export function AuthErrorNotice() {
  const search = useSyncExternalStore(
    never,
    () => window.location.search,
    () => '',
  )
  const [dismissed, setDismissed] = useState(false)

  const params = new URLSearchParams(search)
  if (dismissed || params.get(AUTH_ERROR_PARAM) !== AUTH_ERROR_VALUE) return null

  function dismiss() {
    setDismissed(true)
    const next = new URLSearchParams(window.location.search)
    next.delete(AUTH_ERROR_PARAM)
    const query = next.toString()
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`,
    )
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.notice} role="alert">
        <p className={styles.message}>Sign-in couldn’t be completed. Please try again.</p>
        <div className={styles.actions}>
          {/* Plain anchor rather than next/link: `/auth/sign-in/` redirects off-site to WorkOS AuthKit. */}
          <a href={SIGN_IN_PATH} className={styles.retry}>
            Try signing in again
          </a>
          <button type="button" className={styles.dismiss} onClick={dismiss}>
            Dismiss
          </button>
        </div>
      </div>
    </div>
  )
}
