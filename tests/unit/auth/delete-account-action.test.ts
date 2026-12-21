import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const callOrder: string[] = []
const mockSetCookie = vi.fn()
const mockDeleteUser = vi.fn(async () => {
  callOrder.push('deleteUser')
})
const mockDeleteSubmissions = vi.fn<(accountUserId: string) => Promise<number>>(async () => {
  callOrder.push('deleteSubmissions')
  return 1
})
const mockIsStorageConfigured = vi.fn(() => true)
const mockWithAuth = vi.fn()
const mockCheckRecentAuth = vi.fn()

vi.mock('server-only', () => ({}))

vi.mock('next/headers', () => ({
  cookies: async () => ({
    set: mockSetCookie,
  }),
  headers: async () =>
    new Headers({
      host: 'localhost:3000',
      'x-forwarded-proto': 'http',
    }),
}))

vi.mock('@workos-inc/authkit-nextjs', () => ({
  checkRecentAuth: () => mockCheckRecentAuth(),
  getSignInUrl: vi.fn(),
  getWorkOS: () => ({
    userManagement: {
      deleteUser: mockDeleteUser,
    },
  }),
  signOut: vi.fn(),
  withAuth: () => mockWithAuth(),
}))

vi.mock('@/lib/questionnaires/karmayoga-scale/submissions-store', () => ({
  deleteSubmissionsByAccountUserId: (accountUserId: string) => mockDeleteSubmissions(accountUserId),
  isStorageConfigured: () => mockIsStorageConfigured(),
}))

import { deleteAccountAction } from '@/lib/auth/actions'

beforeEach(() => {
  callOrder.length = 0
  mockSetCookie.mockReset()
  mockDeleteUser.mockClear()
  mockDeleteSubmissions.mockReset()
  mockDeleteSubmissions.mockImplementation(async () => {
    callOrder.push('deleteSubmissions')
    return 1
  })
  mockIsStorageConfigured.mockReset()
  mockIsStorageConfigured.mockReturnValue(true)
  mockWithAuth.mockReset()
  mockWithAuth.mockResolvedValue({
    user: { id: 'user_123', email: 'asha@example.com' },
    accessToken: 'token_abc',
  })
  mockCheckRecentAuth.mockReset()
  mockCheckRecentAuth.mockResolvedValue({ isStale: false })
  vi.stubEnv('FEATURE_LOGIN', '1')
  vi.stubEnv('VERCEL_ENV', 'preview')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('deleteAccountAction submission cleanup ordering', () => {
  it('deletes linked submissions before removing the WorkOS user and clearing cookies', async () => {
    const result = await deleteAccountAction()

    expect(result).toEqual({ status: 'deleted' })
    expect(mockDeleteSubmissions).toHaveBeenCalledWith('user_123')
    expect(mockDeleteUser).toHaveBeenCalledWith('user_123')
    expect(callOrder).toEqual(['deleteSubmissions', 'deleteUser'])
    expect(mockSetCookie).toHaveBeenCalledTimes(2)
  })

  it('aborts account deletion and preserves cookies when submission cleanup fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockDeleteSubmissions.mockRejectedValueOnce(new Error('DB unreachable'))
    try {
      const result = await deleteAccountAction()

      expect(result).toEqual({
        status: 'error',
        message: 'We couldn’t delete your account right now. Please try again in a minute.',
      })
      expect(mockDeleteUser).not.toHaveBeenCalled()
      expect(mockSetCookie).not.toHaveBeenCalled()
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('fails closed in production when submission storage is unconfigured', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('VERCEL_ENV', 'production')
    mockIsStorageConfigured.mockReturnValue(false)
    mockDeleteSubmissions.mockRejectedValueOnce(new Error('Storage not configured'))
    try {
      const result = await deleteAccountAction()

      expect(result.status).toBe('error')
      expect(mockDeleteSubmissions).toHaveBeenCalledWith('user_123')
      expect(mockDeleteUser).not.toHaveBeenCalled()
      expect(mockSetCookie).not.toHaveBeenCalled()
    } finally {
      errorSpy.mockRestore()
    }
  })
})
