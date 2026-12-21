import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

import {
  ADMIN_COOKIE_NAME,
  verifyAdminSessionToken,
} from '@/lib/questionnaires/karmayoga-scale/admin-auth'
import {
  StorageUnavailableError,
  computeDashboardStats,
  listSubmissions,
} from '@/lib/questionnaires/karmayoga-scale/submissions-store'

const NO_STORE = { 'Cache-Control': 'no-store' }

/** List KarmaYoga Scale submission summaries and aggregate dashboard statistics. */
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
    const submissions = await listSubmissions()
    const stats = computeDashboardStats(submissions)
    return NextResponse.json({ stats, submissions }, { headers: NO_STORE })
  } catch (error) {
    if (error instanceof StorageUnavailableError) {
      return NextResponse.json(
        { error: 'Survey storage is not configured.' },
        { status: 503, headers: NO_STORE },
      )
    }
    console.error('[karmayoga-scale admin submissions GET]', error)
    return NextResponse.json(
      { error: 'Could not load submissions.' },
      { status: 500, headers: NO_STORE },
    )
  }
}
