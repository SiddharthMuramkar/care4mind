import { SESSION_API_PATH, SESSION_HINT_COOKIE } from '@/lib/auth/shared'

export interface SessionUser {
  id: string
  email: string | null
  firstName: string | null
  lastName: string | null
}

/** The WorkOS user-session cookie is HTTP-only: this is the hint set beside it. */
export function hasSessionHint(): boolean {
  if (typeof document === 'undefined') return false
  return document.cookie.split('; ').includes(`${SESSION_HINT_COOKIE}=1`)
}

function clearSessionHint() {
  document.cookie = `${SESSION_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
}

let sessionCheck: Promise<SessionUser | null> | undefined

/**
 * The logged-in user, asked of the server only when the hint says so, and once per page load.
 * A visitor who isn't logged in costs the site nothing on the server, which is most page views
 * of a site that stays statically rendered.
 */
export function getSessionUser(): Promise<SessionUser | null> {
  sessionCheck ??= hasSessionHint() ? askServer() : Promise.resolve(null)
  return sessionCheck
}

/**
 * Whether this browser is logged in, sharing the single cached session check with
 * `getSessionUser`.
 */
export function isLoggedIn(): Promise<boolean> {
  return getSessionUser().then((user) => user !== null)
}

/** Clear the cached session check (for tests). */
export function resetSessionCheck(): void {
  sessionCheck = undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function parseSessionUser(session: unknown): SessionUser | null {
  if (!isRecord(session) || !isRecord(session.user)) return null
  const { id, email, firstName, lastName } = session.user
  if (typeof id !== 'string' || id.length === 0) return null
  return {
    id,
    email: asNullableString(email),
    firstName: asNullableString(firstName),
    lastName: asNullableString(lastName),
  }
}

async function askServer(): Promise<SessionUser | null> {
  try {
    const response = await fetch(SESSION_API_PATH)
    // Only a real answer of no user-session clears the hint: the check failing says nothing.
    if (!response.ok) return null
    const session: unknown = await response.json()
    const user = parseSessionUser(session)
    if (!user) clearSessionHint()
    return user
  } catch {
    return null
  }
}
