'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import cta from '@/components/Cta'
import { deleteAccountAction } from '@/lib/auth/actions'
import { ACCOUNT_DELETED_PARAM, CONFIRM_DELETE_PARAM, PRIVACY_PATH } from '@/lib/auth/shared'

import { isLoggedIn } from '../login-slot'
import styles from './DeleteAccount.module.css'

const never = () => () => {}

/**
 * Delete my account: a logged-in user confirms here and deletes their WorkOS account directly.
 * If their login is older than five minutes, WorkOS asks them to log in again before returning
 * here to finish. The page stays static, so everything here is decided in the browser.
 */
export function DeleteAccount() {
  const search = useSyncExternalStore(
    never,
    () => window.location.search,
    () => '',
  )
  const params = new URLSearchParams(search)
  const deleted = params.has(ACCOUNT_DELETED_PARAM)
  const returningToConfirm = params.has(CONFIRM_DELETE_PARAM)

  const [loggedIn, setLoggedIn] = useState<boolean | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [dismissedReturn, setDismissedReturn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const said = useRef<HTMLParagraphElement>(null)
  const prompt = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    void isLoggedIn().then(setLoggedIn)
  }, [])

  const showConfirm = confirming || (returningToConfirm && !dismissedReturn)

  // A confirmation after a reload is put in the page already holding its words, where a screen
  // reader might miss it, far down the page: focus takes it there and reads it out.
  useEffect(() => {
    if (deleted) said.current?.focus()
  }, [deleted])

  // When the user moves into the confirmation step, focus its warning so keyboard and screen-
  // reader users hear it before pressing Yes, delete my account.
  useEffect(() => {
    if (loggedIn && showConfirm) prompt.current?.focus()
  }, [loggedIn, showConfirm])

  async function confirmDelete() {
    setBusy(true)
    setError('')
    try {
      const result = await deleteAccountAction()
      if (result.status === 'deleted') {
        // A fresh load, so the header stops saying Log out and the URL shows the confirmation.
        window.location.replace(`${PRIVACY_PATH}?${ACCOUNT_DELETED_PARAM}=1`)
        return
      }
      if (result.status === 'reauth') {
        window.location.href = result.signInUrl
        return
      }
      if (result.status === 'unauthenticated') {
        window.location.replace(PRIVACY_PATH)
        return
      }
      setError(result.message)
    } catch {
      setError('We couldn’t reach the site. Please check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (deleted) {
    return (
      <p ref={said} className={styles.message} role="status" tabIndex={-1}>
        Your account has been deleted.
      </p>
    )
  }

  // Nothing to show until the browser knows, and nothing at all for a logged-out visitor.
  if (!loggedIn) return null

  if (showConfirm) {
    return (
      <div className={styles.account}>
        <p ref={prompt} className={styles.message} tabIndex={-1}>
          Press this to delete your account now. It can’t be undone.
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            className={cta.primary}
            disabled={busy}
            onClick={() => void confirmDelete()}
          >
            Yes, delete my account
          </button>
          <button
            type="button"
            className={cta.secondary}
            disabled={busy}
            onClick={() => {
              setConfirming(false)
              setDismissedReturn(true)
              setError('')
              if (returningToConfirm) {
                window.history.replaceState(null, '', PRIVACY_PATH)
              }
            }}
          >
            Cancel
          </button>
        </div>
        <p className={styles.error} role="alert">
          {error}
        </p>
      </div>
    )
  }

  return (
    <div className={styles.account}>
      <button
        type="button"
        className={cta.secondary}
        disabled={busy}
        onClick={() => setConfirming(true)}
      >
        Delete my account
      </button>
      <p className={styles.error} role="alert">
        {error}
      </p>
    </div>
  )
}
