import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface StoredCookie {
  value: string
  options?: Record<string, unknown>
}

const cookieJar = new Map<string, StoredCookie>()
const mockWithAuth = vi.fn<
  () => Promise<{
    user: { id: string; email: string; firstName: string | null; lastName: string | null } | null
  }>
>()
let mockRequestHeaders = new Headers({
  host: 'localhost:3000',
  'x-forwarded-proto': 'http',
})

vi.mock('server-only', () => ({}))

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const entry = cookieJar.get(name)
      return entry ? { name, value: entry.value } : undefined
    },
    has: (name: string) => cookieJar.has(name),
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      if (options?.maxAge === 0) {
        cookieJar.delete(name)
      } else {
        cookieJar.set(name, { value, options })
      }
    },
  }),
  headers: async () => mockRequestHeaders,
}))

vi.mock('@workos-inc/authkit-nextjs', () => ({
  withAuth: () => mockWithAuth(),
}))

import {
  DELETE as adminSessionDelete,
  GET as adminSessionGet,
  POST as adminSessionPost,
} from '@/app/api/admin/karmayoga-scale/session/route'
import {
  DELETE as adminSubmissionDelete,
  GET as adminSubmissionGet,
} from '@/app/api/admin/karmayoga-scale/submissions/[id]/route'
import { GET as adminExportGet } from '@/app/api/admin/karmayoga-scale/submissions/export/route'
import { GET as adminSubmissionsGet } from '@/app/api/admin/karmayoga-scale/submissions/route'
import { POST as submissionsPost } from '@/app/api/questionnaires/karmayoga-scale/submissions/route'
import { questionnaires } from '@/content'
import { BASIC_DETAILS_MAX_LENGTH } from '@/lib/questionnaires/karmayoga-scale'
import { ADMIN_COOKIE_NAME } from '@/lib/questionnaires/karmayoga-scale/admin-auth'

const ADMIN_PASSWORD = 'test-admin-password-123'
const ADMIN_SECRET = 'test-admin-session-secret-that-is-at-least-32-chars'
const SUBMISSIONS_URL = 'http://localhost:3000/api/questionnaires/karmayoga-scale/submissions/'
const ADMIN_SESSION_URL = 'http://localhost:3000/api/admin/karmayoga-scale/session/'
const ADMIN_SUBMISSIONS_URL = 'http://localhost:3000/api/admin/karmayoga-scale/submissions/'

let tempDir = ''
let storageFile = ''
let ipCounter = 1

function nextTestIp(): string {
  ipCounter += 1
  return `198.51.100.${ipCounter}`
}

async function buildValidAnswers(): Promise<Record<string, string>> {
  const form = await questionnaires.form('karmayoga-scale')
  if (!form) {
    throw new Error('Expected karmayoga-scale form to be available.')
  }
  const answers: Record<string, string> = {}
  for (const part of form.parts) {
    for (const item of part.items) {
      const option = item.options[2]
      if (option === undefined) {
        throw new Error(`Item "${item.id}" is missing option index 2.`)
      }
      answers[item.id] = option
    }
  }
  return answers
}

function jsonRequest(
  url: string,
  method: string,
  body: unknown,
  headers?: Record<string, string>,
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  })
}

async function unlockAdmin(ip = nextTestIp()): Promise<Response> {
  return adminSessionPost(
    jsonRequest(ADMIN_SESSION_URL, 'POST', { password: ADMIN_PASSWORD }, { 'x-forwarded-for': ip }),
  )
}

beforeEach(() => {
  cookieJar.clear()
  mockWithAuth.mockReset()
  mockWithAuth.mockResolvedValue({
    user: {
      id: 'user_test_1',
      email: 'reader@example.com',
      firstName: 'Asha',
      lastName: 'Rao',
    },
  })
  mockRequestHeaders = new Headers({
    host: 'localhost:3000',
    'x-forwarded-proto': 'http',
  })

  tempDir = mkdtempSync(join(tmpdir(), 'c4m-karmayoga-api-'))
  storageFile = join(tempDir, 'submissions.json')

  vi.stubEnv('FEATURE_LOGIN', '1')
  vi.stubEnv('DATABASE_URL', '')
  vi.stubEnv('SURVEY_STORAGE_FILE', storageFile)
  vi.stubEnv('SURVEY_ADMIN_PASSWORD', ADMIN_PASSWORD)
  vi.stubEnv('SURVEY_ADMIN_SESSION_SECRET', ADMIN_SECRET)
  vi.stubEnv('NEXT_PUBLIC_WORKOS_REDIRECT_URI', 'http://localhost:3000/auth/callback/')
})

afterEach(() => {
  cookieJar.clear()
  vi.unstubAllEnvs()
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true })
    tempDir = ''
  }
})

describe('POST /api/questionnaires/karmayoga-scale/submissions/', () => {
  it('returns 401 when login is enabled and the caller is unauthenticated', async () => {
    mockWithAuth.mockResolvedValue({ user: null })
    const answers = await buildValidAnswers()

    const response = await submissionsPost(
      jsonRequest(SUBMISSIONS_URL, 'POST', {
        attemptId: crypto.randomUUID(),
        answers,
      }),
    )

    expect(response.status).toBe(401)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ error: 'Authentication required.' })
  })

  it('returns 400 for malformed JSON, non-objects, bad attemptId, and invalid answers', async () => {
    const badJson = await submissionsPost(
      new NextRequest(SUBMISSIONS_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{not-json',
      }),
    )
    expect(badJson.status).toBe(400)
    expect(badJson.headers.get('cache-control')).toBe('no-store')

    const arrayBody = await submissionsPost(jsonRequest(SUBMISSIONS_URL, 'POST', []))
    expect(arrayBody.status).toBe(400)

    const validAnswers = await buildValidAnswers()
    const badAttempt = await submissionsPost(
      jsonRequest(SUBMISSIONS_URL, 'POST', { attemptId: 'not-a-uuid', answers: validAnswers }),
    )
    expect(badAttempt.status).toBe(400)

    const nonStringAnswers = await submissionsPost(
      jsonRequest(SUBMISSIONS_URL, 'POST', {
        attemptId: crypto.randomUUID(),
        answers: { '13': 3 },
      }),
    )
    expect(nonStringAnswers.status).toBe(400)

    const incompleteAnswers = await submissionsPost(
      jsonRequest(SUBMISSIONS_URL, 'POST', {
        attemptId: crypto.randomUUID(),
        answers: { '13': 'Sometimes' },
      }),
    )
    expect(incompleteAnswers.status).toBe(400)
    expect(incompleteAnswers.headers.get('cache-control')).toBe('no-store')
  })

  it('persists valid submissions, updates same-owner resubmissions, and rejects cross-owner conflicts', async () => {
    const attemptId = crypto.randomUUID()
    const answers = await buildValidAnswers()
    const payload = {
      attemptId,
      answers,
      details: {
        name: `  ${'A'.repeat(BASIC_DETAILS_MAX_LENGTH.name + 25)}  `,
        email: '  asha@example.com  ',
        age: 34,
        organization: '  Care4Mind  ',
      },
    }

    const first = await submissionsPost(jsonRequest(SUBMISSIONS_URL, 'POST', payload))
    expect(first.status).toBe(201)
    expect(first.headers.get('cache-control')).toBe('no-store')
    const firstBody = (await first.json()) as { id: string; submittedAt: string }
    expect(firstBody.id).toBeTruthy()
    expect(firstBody.submittedAt).toBeTruthy()

    const revisedPayload = {
      attemptId,
      answers,
      details: {
        ...payload.details,
        organization: '  Care4Mind Revised  ',
      },
    }
    const updated = await submissionsPost(jsonRequest(SUBMISSIONS_URL, 'POST', revisedPayload))
    expect(updated.status).toBe(201)
    const updatedBody = (await updated.json()) as { id: string; submittedAt: string }
    expect(updatedBody).toEqual(firstBody)

    mockWithAuth.mockResolvedValueOnce({
      user: {
        id: 'user_test_2',
        email: 'other@example.com',
        firstName: 'Other',
        lastName: 'User',
      },
    })
    const conflict = await submissionsPost(jsonRequest(SUBMISSIONS_URL, 'POST', revisedPayload))
    expect(conflict.status).toBe(409)
    expect(conflict.headers.get('cache-control')).toBe('no-store')

    expect((await unlockAdmin()).status).toBe(200)
    const listResponse = await adminSubmissionsGet()
    expect(listResponse.status).toBe(200)
    const listBody = (await listResponse.json()) as { submissions: { id: string }[] }
    expect(listBody.submissions).toHaveLength(1)

    const detailResponse = await adminSubmissionGet(
      new NextRequest(`${ADMIN_SUBMISSIONS_URL}${firstBody.id}/`),
      { params: Promise.resolve({ id: firstBody.id }) },
    )
    expect(detailResponse.status).toBe(200)
    const detailBody = (await detailResponse.json()) as {
      submission: {
        respondentName: string
        respondentEmail: string
        respondentAge: string
        respondentOrganization: string
      }
    }
    expect(detailBody.submission.respondentName).toHaveLength(BASIC_DETAILS_MAX_LENGTH.name)
    expect(detailBody.submission.respondentEmail).toBe('asha@example.com')
    expect(detailBody.submission.respondentAge).toBe('')
    expect(detailBody.submission.respondentOrganization).toBe('Care4Mind Revised')
  })

  it('returns 503 when survey storage is not configured', async () => {
    vi.stubEnv('SURVEY_STORAGE_FILE', '')
    vi.stubEnv('DATABASE_URL', '')
    const answers = await buildValidAnswers()

    const response = await submissionsPost(
      jsonRequest(SUBMISSIONS_URL, 'POST', {
        attemptId: crypto.randomUUID(),
        answers,
      }),
    )

    expect(response.status).toBe(503)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })
})

describe('/api/admin/karmayoga-scale/session/', () => {
  it('reports unauthenticated initially and rejects wrong passwords with 401', async () => {
    const initial = await adminSessionGet()
    expect(initial.status).toBe(200)
    expect(initial.headers.get('cache-control')).toBe('no-store')
    expect(await initial.json()).toEqual({ authenticated: false })

    const wrong = await adminSessionPost(
      jsonRequest(
        ADMIN_SESSION_URL,
        'POST',
        { password: 'wrong-password' },
        { 'x-forwarded-for': nextTestIp() },
      ),
    )
    expect(wrong.status).toBe(401)
    expect(wrong.headers.get('cache-control')).toBe('no-store')
    expect(cookieJar.has(ADMIN_COOKIE_NAME)).toBe(false)
  })

  it('rate-limits with 429 and Retry-After after 10 failed attempts from the same IP', async () => {
    const ip = nextTestIp()
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await adminSessionPost(
        jsonRequest(
          ADMIN_SESSION_URL,
          'POST',
          { password: 'wrong-password' },
          { 'x-forwarded-for': ip },
        ),
      )
      expect(response.status).toBe(401)
    }

    const blocked = await adminSessionPost(
      jsonRequest(
        ADMIN_SESSION_URL,
        'POST',
        { password: ADMIN_PASSWORD },
        { 'x-forwarded-for': ip },
      ),
    )
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('cache-control')).toBe('no-store')
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0)
  })

  it('unlocks with valid password, sets an HttpOnly cookie, and clears it on DELETE', async () => {
    const unlock = await unlockAdmin()
    expect(unlock.status).toBe(200)
    expect(unlock.headers.get('cache-control')).toBe('no-store')
    expect(await unlock.json()).toEqual({ authenticated: true })

    const stored = cookieJar.get(ADMIN_COOKIE_NAME)
    expect(stored?.value).toBeTruthy()
    expect(stored?.options?.httpOnly).toBe(true)

    const status = await adminSessionGet()
    expect(status.status).toBe(200)
    expect(await status.json()).toEqual({ authenticated: true })

    const logout = await adminSessionDelete(
      new NextRequest(ADMIN_SESSION_URL, { method: 'DELETE' }),
    )
    expect(logout.status).toBe(200)
    expect(logout.headers.get('cache-control')).toBe('no-store')
    expect(await logout.json()).toEqual({ authenticated: false })
    expect(cookieJar.has(ADMIN_COOKIE_NAME)).toBe(false)
  })
})

describe('admin submissions, detail, delete, and export endpoints', () => {
  it('rejects every endpoint with 401 when no valid admin cookie is present', async () => {
    const randomId = crypto.randomUUID()

    const listRes = await adminSubmissionsGet()
    expect(listRes.status).toBe(401)
    expect(listRes.headers.get('cache-control')).toBe('no-store')

    const detailRes = await adminSubmissionGet(
      new NextRequest(`${ADMIN_SUBMISSIONS_URL}${randomId}/`),
      { params: Promise.resolve({ id: randomId }) },
    )
    expect(detailRes.status).toBe(401)
    expect(detailRes.headers.get('cache-control')).toBe('no-store')

    const deleteRes = await adminSubmissionDelete(
      new NextRequest(`${ADMIN_SUBMISSIONS_URL}${randomId}/`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: randomId }) },
    )
    expect(deleteRes.status).toBe(401)
    expect(deleteRes.headers.get('cache-control')).toBe('no-store')

    const exportRes = await adminExportGet()
    expect(exportRes.status).toBe(401)
    expect(exportRes.headers.get('cache-control')).toBe('no-store')
  })

  it('lists, inspects, exports CSV, and deletes submissions with a valid admin cookie', async () => {
    const answers = await buildValidAnswers()
    const createRes = await submissionsPost(
      jsonRequest(SUBMISSIONS_URL, 'POST', {
        attemptId: crypto.randomUUID(),
        answers,
        details: { name: 'Asha Rao', email: 'asha@example.com' },
      }),
    )
    expect(createRes.status).toBe(201)
    const { id } = (await createRes.json()) as { id: string }

    expect((await unlockAdmin()).status).toBe(200)

    const listRes = await adminSubmissionsGet()
    expect(listRes.status).toBe(200)
    expect(listRes.headers.get('cache-control')).toBe('no-store')
    const listBody = (await listRes.json()) as {
      stats: Record<string, unknown>
      submissions: { id: string }[]
    }
    expect(listBody.stats).toBeTruthy()
    expect(listBody.submissions).toHaveLength(1)
    expect(listBody.submissions[0]?.id).toBe(id)

    const badIdRes = await adminSubmissionGet(new NextRequest(`${ADMIN_SUBMISSIONS_URL}bad-id/`), {
      params: Promise.resolve({ id: 'bad-id' }),
    })
    expect(badIdRes.status).toBe(400)

    const missingId = crypto.randomUUID()
    const missingRes = await adminSubmissionGet(
      new NextRequest(`${ADMIN_SUBMISSIONS_URL}${missingId}/`),
      { params: Promise.resolve({ id: missingId }) },
    )
    expect(missingRes.status).toBe(404)

    const detailRes = await adminSubmissionGet(new NextRequest(`${ADMIN_SUBMISSIONS_URL}${id}/`), {
      params: Promise.resolve({ id }),
    })
    expect(detailRes.status).toBe(200)
    expect(detailRes.headers.get('cache-control')).toBe('no-store')
    const detailBody = (await detailRes.json()) as {
      submission: { id: string }
      result: { overall: { score: number } }
      title: string
      limitations?: { heading: string; lead: string; items: string[] }
      sourceCitation?: string
    }
    expect(detailBody.submission.id).toBe(id)
    expect(detailBody.result.overall.score).toBe(3)
    expect(detailBody.title).toBeTruthy()
    expect(detailBody.limitations?.heading).toBe('What this is not')
    expect(detailBody.sourceCitation).toBeTruthy()

    const exportRes = await adminExportGet()
    expect(exportRes.status).toBe(200)
    expect(exportRes.headers.get('cache-control')).toBe('no-store')
    expect(exportRes.headers.get('content-type')).toBe('text/csv; charset=utf-8')
    const today = new Date().toISOString().slice(0, 10)
    expect(exportRes.headers.get('content-disposition')).toBe(
      `attachment; filename="karmayoga-scale-submissions-${today}.csv"`,
    )
    const csv = await exportRes.text()
    expect(csv).toContain(id)
    expect(csv).toContain('Asha Rao')

    const deleteRes = await adminSubmissionDelete(
      new NextRequest(`${ADMIN_SUBMISSIONS_URL}${id}/`, { method: 'DELETE' }),
      { params: Promise.resolve({ id }) },
    )
    expect(deleteRes.status).toBe(200)
    expect(deleteRes.headers.get('cache-control')).toBe('no-store')
    expect(await deleteRes.json()).toEqual({ deleted: true })

    const afterDeleteRes = await adminSubmissionGet(
      new NextRequest(`${ADMIN_SUBMISSIONS_URL}${id}/`),
      { params: Promise.resolve({ id }) },
    )
    expect(afterDeleteRes.status).toBe(404)
  })
})
