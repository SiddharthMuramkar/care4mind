import { withAuth } from '@workos-inc/authkit-nextjs'
import { type NextRequest, NextResponse } from 'next/server'

import { readFeatures } from '@/config/features'
import { questionnaires } from '@/content'
import {
  BASIC_DETAILS_MAX_LENGTH,
  boundBasicDetailValue,
  emptyBasicDetails,
  scoreKarmaYoga,
  type BasicDetails,
} from '@/lib/questionnaires/karmayoga-scale'
import {
  StorageUnavailableError,
  SubmissionConflictError,
  saveSubmission,
} from '@/lib/questionnaires/karmayoga-scale/submissions-store'

const NO_STORE = { 'Cache-Control': 'no-store' }
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DETAIL_KEYS = [
  'name',
  'email',
  'age',
  'gender',
  'organization',
  'experienceYears',
  'date',
] as const satisfies readonly (keyof BasicDetails)[]

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeDetails(raw: unknown): BasicDetails {
  const source = isPlainObject(raw) ? raw : {}
  const details = emptyBasicDetails()
  for (const key of DETAIL_KEYS) {
    const value = source[key]
    const trimmed = typeof value === 'string' ? value.trim() : ''
    details[key] = boundBasicDetailValue(trimmed, BASIC_DETAILS_MAX_LENGTH[key])
  }
  return details
}

/**
 * Accept a completed KarmaYoga Scale submission, score it server-side against the canonical
 * questionnaire form, and persist it idempotently by client `attemptId`.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let accountUserId: string | null = null
  let accountEmail: string | null = null
  let accountName: string | null = null

  if (readFeatures(process.env).login) {
    const { user } = await withAuth()
    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401, headers: NO_STORE },
      )
    }
    accountUserId = user.id
    accountEmail = user.email
    accountName = [user.firstName, user.lastName].filter(Boolean).join(' ') || null
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400, headers: NO_STORE })
  }

  if (!isPlainObject(body)) {
    return NextResponse.json(
      { error: 'Request body must be a JSON object.' },
      { status: 400, headers: NO_STORE },
    )
  }

  const attemptId = body.attemptId
  if (typeof attemptId !== 'string' || !UUID_PATTERN.test(attemptId)) {
    return NextResponse.json({ error: 'Invalid attemptId.' }, { status: 400, headers: NO_STORE })
  }

  const rawAnswers = body.answers
  if (!isPlainObject(rawAnswers)) {
    return NextResponse.json(
      { error: 'Invalid answers object.' },
      { status: 400, headers: NO_STORE },
    )
  }

  const answers: Record<string, string> = {}
  for (const [key, value] of Object.entries(rawAnswers)) {
    if (key === '__proto__' || typeof value !== 'string') {
      return NextResponse.json(
        { error: 'Invalid answers object.' },
        { status: 400, headers: NO_STORE },
      )
    }
    answers[key] = value
  }

  const details = normalizeDetails(body.details)

  const form = await questionnaires.form('karmayoga-scale')
  if (!form) {
    return NextResponse.json(
      { error: 'Questionnaire form is unavailable.' },
      { status: 500, headers: NO_STORE },
    )
  }

  let result: ReturnType<typeof scoreKarmaYoga>
  try {
    result = scoreKarmaYoga(form, answers)
  } catch {
    return NextResponse.json(
      { error: 'Invalid or incomplete questionnaire answers.' },
      { status: 400, headers: NO_STORE },
    )
  }

  try {
    const saved = await saveSubmission({
      clientSubmissionId: attemptId,
      accountUserId,
      accountEmail,
      accountName,
      details,
      result,
      answers,
    })
    return NextResponse.json(
      { id: saved.id, submittedAt: saved.submittedAt },
      { status: 201, headers: NO_STORE },
    )
  } catch (error) {
    if (error instanceof StorageUnavailableError) {
      return NextResponse.json(
        { error: 'Survey storage is not configured.' },
        { status: 503, headers: NO_STORE },
      )
    }
    if (error instanceof SubmissionConflictError) {
      return NextResponse.json(
        { error: 'Submission conflict.' },
        { status: 409, headers: NO_STORE },
      )
    }
    console.error('[karmayoga-scale submissions POST]', error)
    return NextResponse.json(
      { error: 'Could not save submission.' },
      { status: 500, headers: NO_STORE },
    )
  }
}
