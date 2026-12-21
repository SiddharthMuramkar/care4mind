import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

import {
  ADMIN_COOKIE_NAME,
  verifyAdminSessionToken,
} from '@/lib/questionnaires/karmayoga-scale/admin-auth'
import { buildSubmissionsCsv } from '@/lib/questionnaires/karmayoga-scale/csv'
import {
  StorageUnavailableError,
  listAllSubmissionRecords,
} from '@/lib/questionnaires/karmayoga-scale/submissions-store'

const NO_STORE = { 'Cache-Control': 'no-store' }

/** Export all KarmaYoga Scale submissions as a UTF-8 CSV download. */
export async function GET(): Promise<NextResponse> {
  const store = await cookies()
  const token = store.get(ADMIN_COOKIE_NAME)?.value
  if (!token || !verifyAdminSessionToken(token)) {
    return NextResponse.json(
      { error: 'Admin authentication required.' },
      { status: 401, headers: NO_STORE },
    )
  }

  try {
    const records = await listAllSubmissionRecords()
    const csv = buildSubmissionsCsv(records)
    const date = new Date().toISOString().slice(0, 10)
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="karmayoga-scale-submissions-${date}.csv"`,
        ...NO_STORE,
      },
    })
  } catch (error) {
    if (error instanceof StorageUnavailableError) {
      return NextResponse.json(
        { error: 'Survey storage is not configured.' },
        { status: 503, headers: NO_STORE },
      )
    }
    console.error('[karmayoga-scale admin export GET]', error)
    return NextResponse.json(
      { error: 'Could not export submissions.' },
      { status: 500, headers: NO_STORE },
    )
  }
}
