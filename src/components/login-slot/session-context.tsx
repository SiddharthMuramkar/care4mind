'use client'

import { createContext, useContext } from 'react'

import type { SessionUser } from './user-session'

/**
 * The verified user supplied by `LoginGate` while the login switch is on, or `null` when rendered
 * outside a login gate (such as when `FEATURE_LOGIN=0`). Reading this lets gated descendants reuse
 * the already-verified user without querying `/api/auth/session/` when login is switched off.
 */
export const LoginSessionContext = createContext<SessionUser | null>(null)

export function useLoginSession(): SessionUser | null {
  return useContext(LoginSessionContext)
}
