import { cookies } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

import { citationParts } from '@/components/Citation'
import { questionnaires, type ReferenceView } from '@/content'
import { scoreKarmaYoga } from '@/lib/questionnaires/karmayoga-scale'
import {
  ADMIN_COOKIE_NAME,
  verifyAdminSessionToken,
} from '@/lib/questionnaires/karmayoga-scale/admin-auth'
import {
  StorageUnavailableError,
  deleteSubmissionById,
  getSubmissionById,
} from '@/lib/questionnaires/karmayoga-scale/submissions-store'

const NO_STORE = { 'Cache-Control': 'no-store' }
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function isAuthorized(): Promise<boolean> {
  const store = await cookies()
  const token = store.get(ADMIN_COOKIE_NAME)?.value
  return Boolean(token && verifyAdminSessionToken(token))
}

function formatSourceCitation(reference: ReferenceView): string {
  const { authorship, title, titleEnd, publication, link } = citationParts(reference)
  return [authorship, `${title}${titleEnd}`, publication, link?.href].filter(Boolean).join(' ')
}

/** Return one KarmaYoga Scale submission alongside its freshly computed scoring breakdown. */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  if (!(await isAuthorized())) {
    return NextResponse.json(
      { error: 'Admin authentication required.' },
      { status: 401, headers: NO_STORE },
    )
  }

  const { id } = await context.params
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json(
      { error: 'Invalid submission ID.' },
      { status: 400, headers: NO_STORE },
    )
  }

  try {
    const submission = await getSubmissionById(id)
    if (!submission) {
      return NextResponse.json(
        { error: 'Submission not found.' },
        { status: 404, headers: NO_STORE },
      )
    }

    const [questionnaire, form] = await Promise.all([
      questionnaires.get('karmayoga-scale'),
      questionnaires.form('karmayoga-scale'),
    ])
    if (!questionnaire || !form) {
      return NextResponse.json(
        { error: 'Questionnaire definition is unavailable.' },
        { status: 500, headers: NO_STORE },
      )
    }

    const result = scoreKarmaYoga(form, submission.answers)
    const limitations = questionnaire.limitations
      ? {
          heading: 'What this is not',
          lead:
            questionnaire.limitations.status === 'draft-pending-psychology-expert'
              ? 'Draft wording. The Psychology expert has not reviewed these limitations yet.'
              : '',
          items: questionnaire.limitations.items,
        }
      : undefined
    const sourceCitation = questionnaire.source
      ? formatSourceCitation(questionnaire.source)
      : undefined

    return NextResponse.json(
      {
        submission,
        result,
        title: questionnaire.title,
        limitations,
        sourceCitation,
      },
      { headers: NO_STORE },
    )
  } catch (error) {
    if (error instanceof StorageUnavailableError) {
      return NextResponse.json(
        { error: 'Survey storage is not configured.' },
        { status: 503, headers: NO_STORE },
      )
    }
    console.error('[karmayoga-scale admin submission GET]', error)
    return NextResponse.json(
      { error: 'Could not load submission.' },
      { status: 500, headers: NO_STORE },
    )
  }
}

/** Permanently delete one KarmaYoga Scale submission by ID. */
export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  if (!(await isAuthorized())) {
    return NextResponse.json(
      { error: 'Admin authentication required.' },
      { status: 401, headers: NO_STORE },
    )
  }

  const { id } = await context.params
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json(
      { error: 'Invalid submission ID.' },
      { status: 400, headers: NO_STORE },
    )
  }

  try {
    const deleted = await deleteSubmissionById(id)
    if (!deleted) {
      return NextResponse.json(
        { error: 'Submission not found.' },
        { status: 404, headers: NO_STORE },
      )
    }
    return NextResponse.json({ deleted: true }, { headers: NO_STORE })
  } catch (error) {
    if (error instanceof StorageUnavailableError) {
      return NextResponse.json(
        { error: 'Survey storage is not configured.' },
        { status: 503, headers: NO_STORE },
      )
    }
    console.error('[karmayoga-scale admin submission DELETE]', error)
    return NextResponse.json(
      { error: 'Could not delete submission.' },
      { status: 500, headers: NO_STORE },
    )
  }
}
