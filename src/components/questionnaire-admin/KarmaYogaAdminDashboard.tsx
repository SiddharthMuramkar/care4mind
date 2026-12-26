'use client'

import { Dialog } from '@base-ui/react/dialog'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react'

import cta from '@/components/Cta'
import { cx } from '@/lib/cx'
import {
  DIMENSION_COPY,
  bandLabel,
  formatScore,
  type DimensionId,
  type KarmaYogaBand,
} from '@/lib/questionnaires/karmayoga-scale'

import styles from './KarmaYogaAdminDashboard.module.css'
import { SubmissionDetail } from './SubmissionDetail'

const SESSION_URL = '/api/admin/karmayoga-scale/session/'
const SUBMISSIONS_URL = '/api/admin/karmayoga-scale/submissions/'
const EXPORT_URL = '/api/admin/karmayoga-scale/submissions/export/'

export const DIMENSION_ORDER: readonly DimensionId[] = ['MN', 'SB', 'PT', 'SV', 'LS']

export interface StoredDimensionScore {
  score: number
  band: KarmaYogaBand
}

export interface SubmissionSummary {
  id: string
  submittedAt: string
  reportedDate: string | null
  accountUserId: string | null
  accountEmail: string | null
  accountName: string | null
  respondentName: string | null
  respondentEmail: string | null
  respondentAge: string | null
  respondentGender: string | null
  respondentOrganization: string | null
  respondentExperienceYears: string | null
  overallScore: number
  overallBand: KarmaYogaBand
  dimensionScores: Record<DimensionId, StoredDimensionScore>
}

export interface SubmissionRecord extends SubmissionSummary {
  answers: Record<string, string>
}

export interface DashboardStats {
  totalSubmissions: number
  uniqueRespondents: number
  meanOverallScore: number | null
  bandCounts: Record<KarmaYogaBand, number>
  dimensionMeans: Record<DimensionId, number | null>
}

interface KarmaYogaAdminDashboardProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocus?: RefObject<HTMLElement | null>
}

type AuthState = 'checking' | 'locked' | 'unlocked'
type ListStatus = 'idle' | 'loading' | 'ready' | 'error'
type BandFilter = 'all' | KarmaYogaBand
type SortOption = 'newest' | 'oldest' | 'highest' | 'lowest' | 'name-asc'

interface StatusNotice {
  kind: 'success' | 'error'
  message: string
}

const TIMESTAMP_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

const NUMERIC_PATTERN = /^\d+(?:\.\d+)?$/

export function formatTimestamp(iso: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return TIMESTAMP_FORMATTER.format(parsed)
}

export function formatWithUnit(value: string | null, singular: string, plural: string): string {
  const trimmed = value?.trim() ?? ''
  if (trimmed.length === 0) return '—'
  if (!NUMERIC_PATTERN.test(trimmed)) return trimmed
  const parsed = Number(trimmed)
  return `${trimmed} ${parsed === 1 ? singular : plural}`
}

export function scorePercent(score: number): number {
  const clamped = Math.min(5, Math.max(1, score))
  return Math.round(((clamped - 1) / 4) * 10000) / 100
}

export function todayIsoDate(): string {
  const now = new Date()
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const payload: unknown = await response.json()
    if (
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string' &&
      payload.error.trim().length > 0
    ) {
      return payload.error.trim()
    }
  } catch {
    // Ignore non-JSON error bodies and return the fallback text.
  }
  return fallback
}

function emptyStats(): DashboardStats {
  return {
    totalSubmissions: 0,
    uniqueRespondents: 0,
    meanOverallScore: null,
    bandCounts: { high: 0, moderate: 0, low: 0 },
    dimensionMeans: { MN: null, SB: null, PT: null, SV: null, LS: null },
  }
}

function displayNameOf(submission: SubmissionSummary): string {
  const respondent = submission.respondentName?.trim()
  if (respondent) return respondent
  const account = submission.accountName?.trim()
  if (account) return account
  return 'Anonymous'
}

function metaLineOf(submission: SubmissionSummary): string {
  const parts: string[] = []
  const org = submission.respondentOrganization?.trim()
  if (org) parts.push(org)
  const age = submission.respondentAge?.trim()
  if (age) parts.push(NUMERIC_PATTERN.test(age) ? `Age ${age}` : age)
  const gender = submission.respondentGender?.trim()
  if (gender) parts.push(gender)
  return parts.join(' · ')
}

function emailLinesOf(submission: SubmissionSummary): readonly { label?: string; value: string }[] {
  const account = submission.accountEmail?.trim() ?? ''
  const form = submission.respondentEmail?.trim() ?? ''
  if (account && form && account.toLowerCase() !== form.toLowerCase()) {
    return [
      { label: 'Account:', value: account },
      { label: 'Form:', value: form },
    ]
  }
  const single = form || account
  if (single) return [{ value: single }]
  return [{ value: 'No email' }]
}

function matchesSearch(submission: SubmissionSummary, query: string): boolean {
  if (query.length === 0) return true
  const haystacks = [
    submission.respondentName,
    submission.respondentEmail,
    submission.accountName,
    submission.accountEmail,
    submission.respondentOrganization,
  ]
  return haystacks.some((field) => (field ?? '').toLowerCase().includes(query))
}

function extractCsvFilename(header: string | null): string {
  if (header) {
    const utf8Match = /filename\*=UTF-8''([^;\s]+)/i.exec(header)
    if (utf8Match?.[1]) {
      try {
        const decoded = decodeURIComponent(utf8Match[1])
          .replace(/["/\\]/g, '')
          .trim()
        if (decoded.length > 0) return decoded
      } catch {
        // Fall through to plain filename header parsing.
      }
    }
    const plainMatch = /filename="?([^";]+)"?/i.exec(header)
    if (plainMatch?.[1]) {
      const cleaned = plainMatch[1].replace(/["/\\]/g, '').trim()
      if (cleaned.length > 0) return cleaned
    }
  }
  return `karmayoga-scale-submissions-${todayIsoDate()}.csv`
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
    setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 1000)
  }
}

/**
 * Password-gated modal dashboard for reviewing, filtering, exporting, and managing
 * recorded KarmaYoga Scale submissions. Loaded lazily by `KarmaYogaAdminTrigger`.
 */
export function KarmaYogaAdminDashboard({
  open,
  onOpenChange,
  returnFocus,
}: KarmaYogaAdminDashboardProps) {
  const [authState, setAuthState] = useState<AuthState>('checking')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [listStatus, setListStatus] = useState<ListStatus>('idle')
  const [listError, setListError] = useState<string | null>(null)
  const [submissions, setSubmissions] = useState<SubmissionSummary[]>([])
  const [stats, setStats] = useState<DashboardStats>(emptyStats)
  const [exporting, setExporting] = useState(false)
  const [locking, setLocking] = useState(false)
  const [notice, setNotice] = useState<StatusNotice | null>(null)

  const [search, setSearch] = useState('')
  const [bandFilter, setBandFilter] = useState<BandFilter>('all')
  const [sortBy, setSortBy] = useState<SortOption>('newest')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const sessionRequestRef = useRef(0)
  const listRequestRef = useRef(0)

  const resetToLocked = useCallback((errorMessage: string | null = null) => {
    sessionRequestRef.current += 1
    listRequestRef.current += 1
    setAuthState('locked')
    setAuthError(errorMessage)
    setPassword('')
    setShowPassword(false)
    setListStatus('idle')
    setListError(null)
    setSubmissions([])
    setStats(emptyStats())
    setSelectedId(null)
    setNotice(null)
    setSearch('')
    setBandFilter('all')
    setSortBy('newest')
  }, [])

  const loadSubmissions = useCallback(async () => {
    const requestId = listRequestRef.current + 1
    listRequestRef.current = requestId
    setListStatus('loading')
    setListError(null)

    try {
      const response = await fetch(SUBMISSIONS_URL, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      })
      if (listRequestRef.current !== requestId) return

      if (response.status === 401) {
        resetToLocked('Your admin session expired. Enter the password to continue.')
        return
      }
      if (!response.ok) {
        const message = await readErrorMessage(response, 'Could not load submissions right now.')
        if (listRequestRef.current !== requestId) return
        setListError(message)
        setListStatus('error')
        return
      }

      const payload = (await response.json()) as {
        submissions?: SubmissionSummary[]
        stats?: DashboardStats
      }
      if (listRequestRef.current !== requestId) return

      setSubmissions(Array.isArray(payload.submissions) ? payload.submissions : [])
      setStats(payload.stats ?? emptyStats())
      setListStatus('ready')
    } catch {
      if (listRequestRef.current !== requestId) return
      setListError('Network error while loading submissions. Please try again.')
      setListStatus('error')
    }
  }, [resetToLocked])

  useEffect(() => {
    if (!open) return

    const requestId = sessionRequestRef.current + 1
    sessionRequestRef.current = requestId

    async function checkSession() {
      try {
        const response = await fetch(SESSION_URL, {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
        })
        if (sessionRequestRef.current !== requestId) return

        if (!response.ok) {
          setAuthState('locked')
          return
        }

        const payload = (await response.json()) as { authenticated?: boolean }
        if (sessionRequestRef.current !== requestId) return

        if (payload.authenticated === true) {
          setAuthState('unlocked')
          setAuthError(null)
          await loadSubmissions()
        } else {
          resetToLocked(null)
        }
      } catch {
        if (sessionRequestRef.current !== requestId) return
        setAuthState('locked')
        setAuthError('Could not verify your session. Check your connection and try again.')
      }
    }

    void checkSession()
  }, [open, loadSubmissions, resetToLocked])

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      sessionRequestRef.current += 1
      listRequestRef.current += 1
      setAuthState('checking')
      setPassword('')
      setShowPassword(false)
      setAuthError(null)
      setListStatus('idle')
      setListError(null)
      setSubmissions([])
      setStats(emptyStats())
      setSelectedId(null)
      setNotice(null)
      setSearch('')
      setBandFilter('all')
      setSortBy('newest')
    }
    onOpenChange(nextOpen)
  }

  async function handleUnlockSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setAuthError(null)

    try {
      const response = await fetch(SESSION_URL, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })

      if (!response.ok) {
        const fallback =
          response.status === 401
            ? 'Incorrect password. Please try again.'
            : response.status === 429
              ? 'Too many attempts. Please wait a moment and try again.'
              : response.status === 503
                ? 'Admin access is not configured right now.'
                : 'Could not unlock the dashboard. Please try again.'
        setAuthError(await readErrorMessage(response, fallback))
        return
      }

      setPassword('')
      setShowPassword(false)
      setAuthError(null)
      setNotice(null)
      setAuthState('unlocked')
      await loadSubmissions()
    } catch {
      setAuthError('Network error while checking password. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleExportCsv() {
    if (exporting) return
    setExporting(true)
    setNotice(null)

    try {
      const response = await fetch(EXPORT_URL, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      })

      if (response.status === 401) {
        resetToLocked('Your admin session expired. Enter the password to export CSV.')
        return
      }
      if (!response.ok) {
        setNotice({
          kind: 'error',
          message: await readErrorMessage(response, 'Could not export CSV right now.'),
        })
        return
      }

      const blob = await response.blob()
      const filename = extractCsvFilename(response.headers.get('content-disposition'))
      triggerBlobDownload(blob, filename)
      setNotice({ kind: 'success', message: `CSV exported (${filename}).` })
    } catch {
      setNotice({ kind: 'error', message: 'Network error while exporting CSV. Please try again.' })
    } finally {
      setExporting(false)
    }
  }

  async function handleLock() {
    if (locking) return
    setLocking(true)
    setNotice(null)
    try {
      const response = await fetch(SESSION_URL, {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
      })
      if (!response.ok) {
        const message = await readErrorMessage(
          response,
          'Could not lock the dashboard. Your session may still be active — please try Lock again.',
        )
        setNotice({ kind: 'error', message })
        return
      }
      resetToLocked(null)
    } catch {
      setNotice({
        kind: 'error',
        message:
          'Network error while locking the dashboard. Your session may still be active — please try Lock again.',
      })
    } finally {
      setLocking(false)
    }
  }

  const handleDeleted = useCallback(
    (deletedId: string) => {
      setSelectedId(null)
      setSubmissions((previous) => previous.filter((item) => item.id !== deletedId))
      setNotice({ kind: 'success', message: 'Submission deleted.' })
      void loadSubmissions()
    },
    [loadSubmissions],
  )

  const handleUnauthorized = useCallback(() => {
    resetToLocked('Your admin session expired. Enter the password to continue.')
  }, [resetToLocked])

  const filteredSubmissions = useMemo(() => {
    const query = search.trim().toLowerCase()
    const filtered = submissions.filter((submission) => {
      if (bandFilter !== 'all' && submission.overallBand !== bandFilter) return false
      return matchesSearch(submission, query)
    })

    const sorted = [...filtered]
    sorted.sort((left, right) => {
      switch (sortBy) {
        case 'oldest':
          return Date.parse(left.submittedAt) - Date.parse(right.submittedAt)
        case 'highest':
          return right.overallScore - left.overallScore
        case 'lowest':
          return left.overallScore - right.overallScore
        case 'name-asc':
          return displayNameOf(left).localeCompare(displayNameOf(right), 'en', {
            sensitivity: 'base',
          })
        case 'newest':
          return Date.parse(right.submittedAt) - Date.parse(left.submittedAt)
      }
    })
    return sorted
  }, [submissions, search, bandFilter, sortBy])

  const description =
    authState === 'checking'
      ? 'Checking admin session status.'
      : authState === 'locked'
        ? 'Enter the admin password to view, filter, export, and manage recorded submissions.'
        : selectedId !== null
          ? 'Full scoring breakdown, respondent details, and item responses for this submission.'
          : 'Review, filter, export, and inspect recorded KarmaYoga Scale submissions.'

  const meanOverallLabel =
    stats.meanOverallScore !== null ? `${formatScore(stats.meanOverallScore)} / 5.00` : '—'

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.popup} data-paper finalFocus={returnFocus}>
          <div className={styles.dialogHeader}>
            <div className={styles.dialogHeadingGroup}>
              <p className={styles.kicker}>Administration</p>
              <Dialog.Title className={styles.dialogTitle}>
                KarmaYoga Scale Submissions
              </Dialog.Title>
              <Dialog.Description className={styles.dialogDescription}>
                {description}
              </Dialog.Description>
            </div>
            <Dialog.Close className={cx(cta.secondary, styles.headerClose)}>Close</Dialog.Close>
          </div>

          {authState === 'checking' ? (
            <div className={styles.stateBox} role="status" aria-live="polite">
              <p className={styles.stateText}>Checking admin session…</p>
            </div>
          ) : authState === 'locked' ? (
            <form
              className={styles.lockForm}
              onSubmit={(event) => void handleUnlockSubmit(event)}
              noValidate
            >
              <div className={styles.field}>
                <label htmlFor="ky-admin-password" className={styles.label}>
                  Admin password
                </label>
                <div className={styles.passwordRow}>
                  <input
                    id="ky-admin-password"
                    type={showPassword ? 'text' : 'password'}
                    className={styles.input}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className={cx(cta.secondary, styles.toggleButton)}
                    aria-pressed={showPassword}
                    aria-controls="ky-admin-password"
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              {authError ? (
                <p role="alert" className={styles.errorAlert}>
                  {authError}
                </p>
              ) : null}

              <div className={styles.lockActions}>
                <button
                  type="submit"
                  className={cta.primary}
                  disabled={submitting}
                  aria-busy={submitting || undefined}
                >
                  {submitting ? 'Checking…' : 'Unlock dashboard'}
                </button>
              </div>
            </form>
          ) : selectedId !== null ? (
            <SubmissionDetail
              key={selectedId}
              id={selectedId}
              onBack={() => setSelectedId(null)}
              onDeleted={handleDeleted}
              onUnauthorized={handleUnauthorized}
            />
          ) : (
            <div className={styles.dashboardBody}>
              <div className={styles.toolbar}>
                <button
                  type="button"
                  className={cta.secondary}
                  disabled={listStatus === 'loading'}
                  aria-busy={listStatus === 'loading' || undefined}
                  onClick={() => {
                    setNotice(null)
                    void loadSubmissions()
                  }}
                >
                  Refresh
                </button>
                <button
                  type="button"
                  className={cta.secondary}
                  disabled={exporting}
                  aria-busy={exporting || undefined}
                  onClick={() => void handleExportCsv()}
                >
                  {exporting ? 'Exporting…' : 'Export CSV'}
                </button>
                <button
                  type="button"
                  className={cta.secondary}
                  disabled={locking}
                  aria-busy={locking || undefined}
                  onClick={() => void handleLock()}
                >
                  {locking ? 'Locking…' : 'Lock'}
                </button>
              </div>

              <div className={styles.noticeRegion} role="status" aria-live="polite">
                {notice?.kind === 'success' ? (
                  <p className={styles.successAlert}>{notice.message}</p>
                ) : null}
              </div>
              {notice?.kind === 'error' ? (
                <p className={styles.errorAlert} role="alert">
                  {notice.message}
                </p>
              ) : null}

              <section className={styles.section} aria-labelledby="ky-admin-kpis-heading">
                <h3 id="ky-admin-kpis-heading" className="sr-only">
                  Submission summary statistics
                </h3>
                <div className={styles.kpiGrid}>
                  <article className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Total submissions</p>
                    <p className={styles.kpiValue}>{stats.totalSubmissions}</p>
                  </article>
                  <article className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Unique respondents</p>
                    <p className={styles.kpiValue}>{stats.uniqueRespondents}</p>
                  </article>
                  <article className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Mean overall score</p>
                    <p className={styles.kpiValue}>{meanOverallLabel}</p>
                  </article>
                  <article className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Band distribution</p>
                    <p className={styles.kpiMeta}>
                      High: {stats.bandCounts.high} · Moderate: {stats.bandCounts.moderate} · Low:{' '}
                      {stats.bandCounts.low}
                    </p>
                  </article>
                </div>
              </section>

              <section
                className={styles.dimMeansStrip}
                aria-labelledby="ky-admin-dim-means-heading"
              >
                <h3 id="ky-admin-dim-means-heading" className={styles.subHeading}>
                  Five-dimension means
                </h3>
                <ul className={styles.dimMeansList}>
                  {DIMENSION_ORDER.map((id) => {
                    const copy = DIMENSION_COPY[id]
                    const mean = stats.dimensionMeans[id]
                    return (
                      <li key={id} className={styles.dimMeanItem}>
                        <span className={styles.dimMeanCode}>{id}</span>
                        <span className={styles.dimMeanName} lang="sa-Latn">
                          {copy.iast}
                        </span>
                        <span className={styles.dimMeanValue}>
                          {mean !== null ? formatScore(mean) : '—'}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </section>

              <section className={styles.section} aria-labelledby="ky-admin-list-heading">
                <h3 id="ky-admin-list-heading" className={styles.subHeading}>
                  Submissions
                </h3>

                <div className={styles.filterBar}>
                  <div className={cx(styles.field, styles.filterSearch)}>
                    <label htmlFor="ky-admin-search" className={styles.label}>
                      Search by name, email, or organization
                    </label>
                    <input
                      id="ky-admin-search"
                      type="search"
                      className={styles.input}
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Name, email, or organization"
                    />
                  </div>

                  <div className={styles.field}>
                    <label htmlFor="ky-admin-band" className={styles.label}>
                      Band
                    </label>
                    <select
                      id="ky-admin-band"
                      className={styles.select}
                      value={bandFilter}
                      onChange={(event) => setBandFilter(event.target.value as BandFilter)}
                    >
                      <option value="all">All bands</option>
                      <option value="high">High</option>
                      <option value="moderate">Moderate</option>
                      <option value="low">Low</option>
                    </select>
                  </div>

                  <div className={styles.field}>
                    <label htmlFor="ky-admin-sort" className={styles.label}>
                      Sort
                    </label>
                    <select
                      id="ky-admin-sort"
                      className={styles.select}
                      value={sortBy}
                      onChange={(event) => setSortBy(event.target.value as SortOption)}
                    >
                      <option value="newest">Newest first</option>
                      <option value="oldest">Oldest first</option>
                      <option value="highest">Highest score</option>
                      <option value="lowest">Lowest score</option>
                      <option value="name-asc">Name A–Z</option>
                    </select>
                  </div>
                </div>

                <p className={styles.resultCount} aria-live="polite">
                  Showing {filteredSubmissions.length} of {submissions.length}{' '}
                  {submissions.length === 1 ? 'submission' : 'submissions'}
                </p>

                {listStatus === 'loading' ? (
                  <div className={styles.stateBox} role="status" aria-live="polite">
                    <p className={styles.stateText}>Loading submissions…</p>
                  </div>
                ) : listStatus === 'error' ? (
                  <div className={styles.stateBox} role="alert">
                    <p className={styles.stateText}>
                      {listError ?? 'Could not load submissions right now.'}
                    </p>
                    <button
                      type="button"
                      className={cta.secondary}
                      onClick={() => void loadSubmissions()}
                    >
                      Retry
                    </button>
                  </div>
                ) : submissions.length === 0 ? (
                  <p className={styles.stateBox}>No submissions recorded yet.</p>
                ) : filteredSubmissions.length === 0 ? (
                  <p className={styles.stateBox}>No submissions match the current filter.</p>
                ) : (
                  <div className={styles.listFrame}>
                    <div className={styles.listHeader} aria-hidden="true">
                      <span>Respondent</span>
                      <span>Submitted</span>
                      <span>Overall</span>
                      <span>Dimensions</span>
                      <span>Action</span>
                    </div>
                    <ul className={styles.submissionList} aria-label="Recorded submissions">
                      {filteredSubmissions.map((submission) => {
                        const name = displayNameOf(submission)
                        const meta = metaLineOf(submission)
                        const emails = emailLinesOf(submission)
                        return (
                          <li key={submission.id} className={styles.submissionRow}>
                            <div className={styles.cellRespondent}>
                              <h4 className={styles.cardName}>{name}</h4>
                              {meta ? <p className={styles.cardMeta}>{meta}</p> : null}
                              <div className={styles.cellEmails}>
                                {emails.map((entry) => (
                                  <p
                                    key={`${submission.id}-${entry.label ?? 'single'}-${entry.value}`}
                                    className={styles.emailLine}
                                  >
                                    {entry.label ? (
                                      <>
                                        <span className={styles.emailLabel}>
                                          {entry.label}
                                        </span>{' '}
                                      </>
                                    ) : null}
                                    <span>{entry.value}</span>
                                  </p>
                                ))}
                              </div>
                            </div>

                            <div className={styles.cellSubmitted}>
                              <span className={styles.mobileLabel} aria-hidden="true">
                                Submitted
                              </span>
                              <time className={styles.timeValue} dateTime={submission.submittedAt}>
                                {formatTimestamp(submission.submittedAt)}
                              </time>
                            </div>

                            <div className={styles.cellOverall}>
                              <span className={styles.mobileLabel} aria-hidden="true">
                                Overall
                              </span>
                              <span className={styles.scoreNumeric}>
                                {formatScore(submission.overallScore)} / 5.00
                              </span>
                              <span
                                className={cx(styles.band, styles.bandCompact)}
                                data-band={submission.overallBand}
                              >
                                {bandLabel(submission.overallBand)}
                              </span>
                            </div>

                            <div className={styles.cellDims}>
                              <span className={styles.mobileLabel} aria-hidden="true">
                                Dimensions
                              </span>
                              <div className={styles.dimMiniGrid}>
                                {DIMENSION_ORDER.map((id) => (
                                  <span key={id} className={styles.dimMiniItem}>
                                    <span className={styles.dimMiniCode}>{id}</span>{' '}
                                    <span className={styles.dimMiniScore}>
                                      {formatScore(submission.dimensionScores[id].score)}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className={styles.cellAction}>
                              <button
                                type="button"
                                className={cx(cta.secondary, styles.viewButton)}
                                onClick={() => setSelectedId(submission.id)}
                              >
                                View results
                                <span className="sr-only"> for {name}</span>
                              </button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}
              </section>
            </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
