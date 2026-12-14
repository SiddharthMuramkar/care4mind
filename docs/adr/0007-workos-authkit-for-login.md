---
status: accepted
supersedes: 0004-better-auth-for-login
---

# Delegate login and bot protection to WorkOS AuthKit

Better Auth inside the Next.js app (ADR-0004) required maintaining five separate moving parts: Cloudflare Turnstile widgets and server verification, Vercel BotID, Brevo transactional email, a disposable-email blocklist, and six Neon Postgres auth tables plus ongoing Better Auth security patching.

Care4Mind replaces that entire stack with hosted **WorkOS AuthKit** (`@workos-inc/authkit-nextjs`) and built-in **WorkOS Radar** bot and fraud protection.

## Decision

- Every sign-up and log-in redirects to WorkOS Hosted AuthKit via `/auth/sign-in/` (also registered as the Initiate login URI) and completes at `/auth/callback/` via PKCE.
- Sign-in methods in AuthKit are passwordless: **Magic Auth** (one-time email code) and **Google OAuth**, with password auth disabled (`isPasswordAuthEnabled: false`).
- Bot and abuse protection is handled natively by **WorkOS Radar** (`Decision` mode, bot detection and brute-force blocking enabled).
- Sessions live in WorkOS's encrypted HTTP-only `wos-session` cookie, paired with the non-secret `c4m-logged-in` hint cookie so all public reading pages remain statically prerendered (`○`) with zero server requests for anonymous visitors.
- Sign-out runs as a POST Server Action (`signOutAction`), never a GET route.
- Account deletion on `/privacy/` calls WorkOS `deleteUser` directly via a POST Server Action (`deleteAccountAction`) guarded by `checkRecentAuth({ maxAge: 300 })`.
- `FEATURE_LOGIN` remains the build-time switch (on locally and in previews, off in Vercel production until credentials are configured and flipped to `1`).

## Consequences

- Better Auth, Cloudflare Turnstile, Vercel BotID, Brevo email sending, disposable-email checks, custom `/log-in/` + `/sign-up/` pages, and Neon auth tables are removed from the application.
- Authentication security patches, email delivery, OAuth maintenance, and bot detection move to WorkOS.
- Only two third-party runtime services are involved in authentication and hosting: **Vercel** and **WorkOS**.
- Production requires four WorkOS environment variables (`WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `WORKOS_COOKIE_PASSWORD`, `NEXT_PUBLIC_WORKOS_REDIRECT_URI`) before flipping `FEATURE_LOGIN=1`.
