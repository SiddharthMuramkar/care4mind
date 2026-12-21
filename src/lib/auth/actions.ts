'use server'

import {
  checkRecentAuth,
  getSignInUrl,
  getWorkOS,
  signOut,
  withAuth,
} from '@workos-inc/authkit-nextjs'
import { cookies } from 'next/headers'

import { readFeatures } from '@/config/features'
import {
  deleteSubmissionsByAccountUserId,
  isStorageConfigured,
} from '@/lib/questionnaires/karmayoga-scale/submissions-store'
import {
  expiredWorkosCookieOptions,
  originUrlsFromHeaders,
  resolveLogoutReturnTo,
  resolveRedirectUri,
  sessionHintCookieOptions,
  workosSessionCookieName,
} from './server'
import { CONFIRM_DELETE_PARAM, PRIVACY_PATH, SESSION_HINT_COOKIE } from './shared'

/** Recent-auth window required before permanently deleting a WorkOS account (5 minutes). */
const DELETE_MAX_AUTH_AGE_SECONDS = 300

export type DeleteAccountResult =
  | { status: 'deleted' }
  | { status: 'reauth'; signInUrl: string }
  | { status: 'unauthenticated' }
  | { status: 'error'; message: string }

/** End the current WorkOS user-session (always invoked via POST Server Action, never GET). */
export async function signOutAction(): Promise<void> {
  if (!readFeatures(process.env).login) return
  const originUrls = await originUrlsFromHeaders()
  const store = await cookies()
  store.set(SESSION_HINT_COOKIE, '', sessionHintCookieOptions(originUrls, { expired: true }))
  const returnTo = resolveLogoutReturnTo(originUrls)
  await signOut(returnTo ? { returnTo } : undefined)
}

/**
 * Permanently delete the signed-in user in WorkOS after verifying recent authentication.
 * If the user's session is older than 5 minutes, returns a WorkOS AuthKit re-authentication URL
 * for the client to navigate to (full-page redirect avoids CORS errors on external Server Action
 * redirects) before landing back on `/privacy/?confirm-delete=1`.
 */
export async function deleteAccountAction(): Promise<DeleteAccountResult> {
  if (!readFeatures(process.env).login) {
    return { status: 'error', message: 'Login is not enabled on this site.' }
  }

  const originUrls = await originUrlsFromHeaders()
  const store = await cookies()
  const { user, accessToken } = await withAuth()
  if (!user || !accessToken) {
    store.set(SESSION_HINT_COOKIE, '', sessionHintCookieOptions(originUrls, { expired: true }))
    return { status: 'unauthenticated' }
  }

  const { isStale } = await checkRecentAuth({ maxAge: DELETE_MAX_AUTH_AGE_SECONDS })
  if (isStale) {
    const redirectUri = resolveRedirectUri(originUrls[0])
    const signInUrl = await getSignInUrl({
      returnTo: `${PRIVACY_PATH}?${CONFIRM_DELETE_PARAM}=1`,
      loginHint: user.email,
      maxAge: DELETE_MAX_AUTH_AGE_SECONDS,
      ...(redirectUri ? { redirectUri } : {}),
    })
    return { status: 'reauth', signInUrl }
  }

  if (isStorageConfigured() || process.env.VERCEL_ENV === 'production') {
    try {
      await deleteSubmissionsByAccountUserId(user.id)
    } catch (error) {
      console.error('[deleteAccountAction:submissions]', error)
      return {
        status: 'error',
        message: 'We couldn’t delete your account right now. Please try again in a minute.',
      }
    }
  }

  try {
    await getWorkOS().userManagement.deleteUser(user.id)
  } catch (error) {
    console.error('[WorkOS deleteAccountAction]', error)
    return {
      status: 'error',
      message: 'We couldn’t delete your account. Please try again in a minute.',
    }
  }

  store.set(workosSessionCookieName(), '', expiredWorkosCookieOptions(originUrls))
  store.set(SESSION_HINT_COOKIE, '', sessionHintCookieOptions(originUrls, { expired: true }))
  return { status: 'deleted' }
}
