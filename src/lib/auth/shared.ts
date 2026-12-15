/** What the login shell and auth routes both need to agree on: no secrets, safe in a browser bundle. */

/** The route that starts a WorkOS AuthKit sign-in (also registered as the Initiate login URI). */
export const SIGN_IN_PATH = '/auth/sign-in/'

/** The route that starts a WorkOS AuthKit sign-up directly. */
export const SIGN_UP_PATH = '/auth/sign-up/'

/** The WorkOS AuthKit callback route (must match the Redirect URI registered in WorkOS). */
export const CALLBACK_PATH = '/auth/callback/'

/** The GET endpoint that asks the server whether the current browser holds a WorkOS user-session. */
export const SESSION_API_PATH = '/api/auth/session/'

/** The Privacy page's address, where account deletion lives. */
export const PRIVACY_PATH = '/privacy/'

/** Set beside the HTTP-only WorkOS session cookie so static pages know a logged-out browser without a request. */
export const SESSION_HINT_COOKIE = 'c4m-logged-in'

/** Query parameter set when returning from fresh WorkOS re-authentication to finish deleting an account. */
export const CONFIRM_DELETE_PARAM = 'confirm-delete'

/** Query parameter set on the Privacy page once an account has been deleted. */
export const ACCOUNT_DELETED_PARAM = 'account-deleted'

/** Query parameter and value set on the homepage when an auth redirect fails. */
export const AUTH_ERROR_PARAM = 'auth'
export const AUTH_ERROR_VALUE = 'error'
export const AUTH_ERROR_PATH = `/?${AUTH_ERROR_PARAM}=${AUTH_ERROR_VALUE}`
