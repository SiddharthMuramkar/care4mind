import { SESSION_API_PATH, SESSION_HINT_COOKIE } from '@/lib/auth/shared'

/** The WorkOS user-session cookie is HTTP-only: this is the hint set beside it. */
export function hasSessionHint(): boolean {
  return document.cookie.split('; ').includes(`${SESSION_HINT_COOKIE}=1`)
}

function clearSessionHint() {
  document.cookie = `${SESSION_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
}

let check: Promise<boolean> | undefined

/**
 * Whether this browser is logged in, asked of the server only when the hint says so, and once
 * per page load. A visitor who isn't logged in costs the site nothing on the server, which
 * is most page views of a site that stays statically rendered.
 */
export function isLoggedIn(): Promise<boolean> {
  check ??= hasSessionHint() ? askServer() : Promise.resolve(false)
  return check
}

async function askServer(): Promise<boolean> {
  try {
    const response = await fetch(SESSION_API_PATH)
    // Only a real answer of no user-session clears the hint: the check failing says nothing.
    if (!response.ok) return false
    const session: unknown = await response.json()
    const loggedIn =
      typeof session === 'object' &&
      session !== null &&
      'user' in session &&
      (session as { user: unknown }).user !== null
    if (!loggedIn) clearSessionHint()
    return loggedIn
  } catch {
    return false
  }
}
