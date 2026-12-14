# Care4Mind Login and Bot Protection

## Document data

| Item | Value |
| --- | --- |
| Date | 2026-12-14 |
| Provider | WorkOS AuthKit (`@workos-inc/authkit-nextjs`) + WorkOS Radar |
| Login status | Controlled by `FEATURE_LOGIN` (on locally and in previews; off in Vercel production until WorkOS env vars are added and `FEATURE_LOGIN=1` is set). |
| Secrets | This document contains no secret values. |

## 1. Architecture at a glance

Care4Mind delegates authentication, one-time sign-in emails, Google OAuth, and bot/fraud protection to **WorkOS AuthKit** and **WorkOS Radar** (ADR-0007). No custom login forms, Cloudflare Turnstile widgets, Vercel BotID scripts, Brevo email senders, or Postgres auth tables live in the app.

| Step | Component | Role |
| --- | --- | --- |
| 1 | Static Care4Mind page (`LoginSlot` / `LoginGate`) | Renders **Log in** (`/auth/sign-in/?next=...`) with zero server calls for anonymous visitors. |
| 2 | `GET /auth/sign-in/` (and `/auth/sign-up/`) | Validates `?next=` to this site (`safeReturnAddress`), sets the PKCE cookie via `getSignInUrl`, and `307`-redirects to hosted WorkOS AuthKit. |
| 3 | WorkOS Hosted AuthKit + Radar | Enforces WorkOS Radar bot/brute-force checks (`Decision` mode) and authenticates via passwordless Magic Auth (email code) or Google OAuth. |
| 4 | `GET /auth/callback/` (`handleAuth`) | Exchanges the PKCE authorization code, writes the encrypted HTTP-only `wos-session` cookie and the non-secret `c4m-logged-in=1` browser hint cookie, and redirects to the validated return path. |
| 5 | `src/proxy.ts` (`authkit` + `handleAuthkitProxy`) | Bypasses anonymous reads of static pages; verifies and refreshes `wos-session` on `/auth/*`, `/api/auth/*`, Server Actions, and logged-in requests. |
| 6 | `GET /api/auth/session/` | Called only when `c4m-logged-in=1` is present; verifies the session via `withAuth()` and keeps the hint cookie in sync. |
| 7 | `signOutAction` (POST Server Action) | Clears `c4m-logged-in`, deletes `wos-session`, and redirects through WorkOS session logout back to the site root. |
| 8 | `deleteAccountAction` (POST Server Action on `/privacy/`) | Enforces `checkRecentAuth({ maxAge: 300 })` (redirecting to WorkOS re-authentication with `max_age=300` if stale), deletes the user via `getWorkOS().userManagement.deleteUser(user.id)`, and clears cookies. |

## 2. WorkOS project configuration

WorkOS project **`Care4Mind`** (`project_01M9S6E0M9EE0YW4YYDJRHZS31`):

| Setting | Staging | Production |
| --- | --- | --- |
| Environment ID | `environment_01M9S6E0MTFSB85EYEAYZKYWRK` | `environment_01M9S6E0YES43MMF1X3CHRH5KP` |
| Client ID (`WORKOS_CLIENT_ID`) | `client_01M9S6E0SWW9GV0MHVYAA32FSV` | `client_01M9S6E0ZWRTVSBG5KWY1FGBPE` |
| Redirect URI(s) | `http://localhost:3000/auth/callback/` (default) | `https://www.care4mind.xyz/auth/callback/` (default), `https://care4mind.org/auth/callback/`, `https://www.care4mind.org/auth/callback/` |
| Sign-out URI(s) | `http://localhost:3000/` (default) | `https://www.care4mind.xyz/` (default), `https://care4mind.org/`, `https://www.care4mind.org/` |
| Initiate login URI | `http://localhost:3000/auth/sign-in/` | `https://www.care4mind.xyz/auth/sign-in/` |
| Auth methods | Magic Auth + Google OAuth (passwords & SSO off) | Magic Auth + Google OAuth (passwords & SSO off) |
| Google OAuth (GCP) | WorkOS shared credentials | Custom GCP OAuth client; add `https://auth.workos.com/sso/oauth/google/xMZWky4QJzvs6YWoiu66HGRbw/callback` as Authorized redirect URI |
| WorkOS Radar | `Decision` mode (bot detection + brute-force block on) | `Decision` mode (bot detection + brute-force block on) |
| Branding | Care4Mind light theme (Kashi Kshetra colours + emblem icon/favicon) | Care4Mind light theme (Kashi Kshetra colours + emblem icon/favicon) |

## 3. Environment variables

See `.env.example`:

| Variable | Purpose |
| --- | --- |
| `FEATURE_LOGIN` | Build-time switch (`1` on, `0` off). Unset defaults to on locally/previews and off in Vercel production. |
| `WORKOS_CLIENT_ID` | WorkOS AuthKit client ID (`client_...`). |
| `WORKOS_API_KEY` | WorkOS secret API key (`sk_test_...` for Staging, `sk_live_...` for Production). |
| `WORKOS_COOKIE_PASSWORD` | Random 32+ character string sealing the `wos-session` cookie (`openssl rand -base64 32`). |
| `NEXT_PUBLIC_WORKOS_REDIRECT_URI` | Callback URL with trailing slash (e.g. `http://localhost:3000/auth/callback/` or `https://www.care4mind.xyz/auth/callback/`). |

## 4. Static prerendering and switch-off guarantees

- Reading pages (`/`, `/concepts/*`, `/topics/*`, `/texts/*`, `/library/*`, `/questionnaires/*`, `/privacy/`) remain statically prerendered (`x-nextjs-prerender: 1`) even when `FEATURE_LOGIN=1`.
- Anonymous visitors incur zero `/auth/*` or `/api/auth/*` server requests and zero `POST` requests during the Questionnaire flow.
- When `FEATURE_LOGIN=0`, `next.config.ts` rewrites `/auth/:path*`, `/api/auth/:path*`, and `/privacy` (plus `.rsc` and `.segments`) to a non-existent route so every HTTP method returns 404, `src/proxy.ts` is a no-op, header **Log in** and footer **Privacy** disappear, and Questionnaires open without a gate.

## 5. Turn login off fast

1. Set `FEATURE_LOGIN=0` in Vercel Production project settings.
2. Redeploy production (`FEATURE_LOGIN` is read at build time).
3. Verify `/auth/sign-in/`, `/api/auth/session/`, and `/privacy/` return `404`.

## 6. Source files

| File | Role |
| --- | --- |
| `src/proxy.ts` | Next.js 16 WorkOS AuthKit proxy (`authkit` + `handleAuthkitProxy`). |
| `src/app/auth/callback/route.ts` | AuthKit PKCE callback (`handleAuth`) + `c4m-logged-in` hint cookie. |
| `src/app/auth/sign-in/route.ts` | Initiate login URI (`/auth/sign-in/`). |
| `src/app/auth/sign-up/route.ts` | Direct sign-up redirect (`/auth/sign-up/`). |
| `src/app/api/auth/session/route.ts` | Lightweight GET session check via `withAuth()`. |
| `src/lib/auth/actions.ts` | POST Server Actions (`signOutAction`, `deleteAccountAction`). |
| `src/lib/auth/server.ts` | Server-only cookie, redirect URI, and logout return helpers. |
| `src/lib/auth/shared.ts` | Client-safe route path and cookie name constants. |
| `src/lib/auth/return-address.ts` | Same-origin `?next=` return-path validator. |
| `src/components/login-slot/` | Header Log in link / POST Log out form + session hint reader. |
| `src/components/login-gate/` | Client gate protecting Questionnaire `/take/` routes. |
| `src/components/login/DeleteAccount.tsx` | Account deletion control on `/privacy/`. |
| `docs/adr/0007-workos-authkit-for-login.md` | Architectural decision record. |
