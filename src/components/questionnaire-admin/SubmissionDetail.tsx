'use client'

import { useEffect, useState } from 'react'

import cta from '@/components/Cta'
import { cx } from '@/lib/cx'
import {
  bandLabel,
  formatScore,
  type BasicDetails,
  type KarmaYogaBand,
  type KarmaYogaResult,
} from '@/lib/questionnaires/karmayoga-scale'

import {
  formatTimestamp,
  formatWithUnit,
  readErrorMessage,
  scorePercent,
  type SubmissionRecord,
} from './KarmaYogaAdminDashboard'
import styles from './KarmaYogaAdminDashboard.module.css'

export interface SubmissionDetailProps {
  id: string
  onBack: () => void
  onDeleted: (id: string) => void
  onUnauthorized: () => void
}

interface PdfLimitations {
  heading: string
  lead: string
  items: readonly string[]
}

interface SubmissionDetailPayload {
  submission?: SubmissionRecord
  result?: KarmaYogaResult
  title?: string
  limitations?: PdfLimitations
  sourceCitation?: string
}

type ReadyLoadState = {
  kind: 'ready'
  submission: SubmissionRecord
  result: KarmaYogaResult
  title: string
  limitations?: PdfLimitations
  sourceCitation?: string
}

type LoadState = { kind: 'loading' } | { kind: 'error'; message: string } | ReadyLoadState

interface Notice {
  kind: 'success' | 'error'
  message: string
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
}

function buildBasicDetails(submission: SubmissionRecord): BasicDetails {
  return {
    name: submission.respondentName || submission.accountName || '',
    email: submission.respondentEmail || submission.accountEmail || '',
    age: submission.respondentAge ?? '',
    gender: submission.respondentGender ?? '',
    organization: submission.respondentOrganization ?? '',
    experienceYears: submission.respondentExperienceYears ?? '',
    date: submission.reportedDate ?? '',
  }
}

function displayOrDash(value: string | null): string {
  const trimmed = value?.trim() ?? ''
  return trimmed.length > 0 ? trimmed : '—'
}

function BandPill({ band, compact = false }: { band: KarmaYogaBand; compact?: boolean }) {
  return (
    <span className={cx(styles.band, compact && styles.bandCompact)} data-band={band}>
      {bandLabel(band)}
    </span>
  )
}

function ScoreScaleBar({
  score,
  band,
  showBandGuide = false,
}: {
  score: number
  band: KarmaYogaBand
  showBandGuide?: boolean
}) {
  return (
    <div className={styles.scaleBlock}>
      <div className={styles.barTrack} aria-hidden="true">
        <div
          className={styles.barFill}
          data-band={band}
          style={{ width: `${scorePercent(score)}%` }}
        />
      </div>
      <div className={styles.barEndpoints} aria-hidden="true">
        <span>1.00</span>
        <span>5.00</span>
      </div>
      {showBandGuide ? (
        <p className={styles.bandGuide}>Low ≤ 2.33 · Moderate 2.34–3.66 · High ≥ 3.67</p>
      ) : null}
    </div>
  )
}

/**
 * Full admin view of a single KarmaYoga Scale submission: metadata, overall score,
 * five-dimension and fourteen-sub-factor breakdown, collapsible 45-item responses,
 * on-demand PDF download, and two-step deletion.
 */
export function SubmissionDetail({ id, onBack, onDeleted, onUnauthorized }: SubmissionDetailProps) {
  const [loadState, setLoadState] = useState<LoadState>({ kind: 'loading' })
  const [reloadCount, setReloadCount] = useState(0)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [pdfNotice, setPdfNotice] = useState<Notice | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const endpoint = `/api/admin/karmayoga-scale/submissions/${encodeURIComponent(id)}/`

  useEffect(() => {
    let cancelled = false

    async function loadSubmission() {
      try {
        const response = await fetch(endpoint, {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
        })
        if (cancelled) return

        if (response.status === 401) {
          onUnauthorized()
          return
        }
        if (!response.ok) {
          const message = await readErrorMessage(response, 'Could not load this submission.')
          if (cancelled) return
          setLoadState({ kind: 'error', message })
          return
        }

        const payload = (await response.json()) as SubmissionDetailPayload
        if (cancelled) return

        if (!payload.submission || !payload.result) {
          setLoadState({ kind: 'error', message: 'Submission record was empty.' })
          return
        }

        setLoadState({
          kind: 'ready',
          submission: payload.submission,
          result: payload.result,
          title: payload.title?.trim() || 'KarmaYoga Scale',
          ...(payload.limitations ? { limitations: payload.limitations } : {}),
          ...(payload.sourceCitation ? { sourceCitation: payload.sourceCitation } : {}),
        })
      } catch {
        if (cancelled) return
        setLoadState({
          kind: 'error',
          message: 'Network error while loading this submission. Please try again.',
        })
      }
    }

    void loadSubmission()
    return () => {
      cancelled = true
    }
  }, [endpoint, onUnauthorized, reloadCount])

  async function handleDownloadPdf(state: ReadyLoadState) {
    if (downloadingPdf) return
    setDownloadingPdf(true)
    setPdfNotice(null)

    try {
      const { downloadKarmaYogaPdf } = await import('@/lib/questionnaires/karmayoga-scale/pdf')
      const filename = await downloadKarmaYogaPdf({
        result: state.result,
        details: buildBasicDetails(state.submission),
        title: state.title,
        ...(state.limitations ? { limitations: state.limitations } : {}),
        ...(state.sourceCitation ? { sourceCitation: state.sourceCitation } : {}),
        generatedDate: state.submission.submittedAt.slice(0, 10),
      })
      setPdfNotice({ kind: 'success', message: `PDF report downloaded (${filename}).` })
    } catch {
      setPdfNotice({
        kind: 'error',
        message: 'Could not prepare the PDF report right now. Please try again.',
      })
    } finally {
      setDownloadingPdf(false)
    }
  }

  async function handleConfirmDelete() {
    if (deleting) return
    setDeleting(true)
    setDeleteError(null)

    try {
      const response = await fetch(endpoint, {
        method: 'DELETE',
        credentials: 'same-origin',
      })

      if (response.status === 401) {
        onUnauthorized()
        return
      }
      if (!response.ok) {
        setDeleteError(await readErrorMessage(response, 'Could not delete this submission.'))
        return
      }

      onDeleted(id)
    } catch {
      setDeleteError('Network error while deleting this submission. Please try again.')
    } finally {
      setDeleting(false)
    }
  }

  if (loadState.kind === 'loading') {
    return (
      <div className={styles.detailBody}>
        <div className={styles.detailActions}>
          <button type="button" className={cta.secondary} onClick={onBack}>
            Back to all submissions
          </button>
        </div>
        <div className={styles.stateBox} role="status" aria-live="polite">
          <p className={styles.stateText}>Loading submission…</p>
        </div>
      </div>
    )
  }

  if (loadState.kind === 'error') {
    return (
      <div className={styles.detailBody}>
        <div className={styles.detailActions}>
          <button type="button" className={cta.secondary} onClick={onBack}>
            Back to all submissions
          </button>
        </div>
        <div className={styles.stateBox} role="alert">
          <p className={styles.stateText}>{loadState.message}</p>
          <button
            type="button"
            className={cta.secondary}
            onClick={() => {
              setLoadState({ kind: 'loading' })
              setReloadCount((count) => count + 1)
            }}
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  const { submission, result } = loadState
  const totalItems = result.answersByPart.reduce((sum, part) => sum + part.items.length, 0)

  const metadataEntries: readonly { label: string; value: string }[] = [
    { label: 'Respondent Name', value: displayOrDash(submission.respondentName) },
    { label: 'Respondent Email', value: displayOrDash(submission.respondentEmail) },
    { label: 'Account Name', value: displayOrDash(submission.accountName) },
    { label: 'Account Email', value: displayOrDash(submission.accountEmail) },
    { label: 'Account User ID', value: displayOrDash(submission.accountUserId) },
    { label: 'Submitted At', value: formatTimestamp(submission.submittedAt) },
    { label: 'Reported Date', value: displayOrDash(submission.reportedDate) },
    { label: 'Age', value: formatWithUnit(submission.respondentAge, 'year', 'years') },
    { label: 'Gender', value: displayOrDash(submission.respondentGender) },
    { label: 'Organization', value: displayOrDash(submission.respondentOrganization) },
    {
      label: 'Work Experience',
      value: formatWithUnit(submission.respondentExperienceYears, 'year', 'years'),
    },
  ]

  return (
    <div className={styles.detailBody}>
      <div className={styles.detailActions}>
        <button type="button" className={cta.secondary} onClick={onBack}>
          Back to all submissions
        </button>

        <button
          type="button"
          className={cta.primary}
          disabled={downloadingPdf}
          aria-busy={downloadingPdf || undefined}
          onClick={() => void handleDownloadPdf(loadState)}
        >
          {downloadingPdf ? 'Preparing PDF…' : 'Download PDF report'}
        </button>

        {confirmingDelete ? (
          <div className={styles.confirmDeleteGroup}>
            <button
              type="button"
              className={cx(cta.secondary, styles.confirmDeleteButton)}
              disabled={deleting}
              aria-busy={deleting || undefined}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting ? 'Deleting…' : 'Confirm delete'}
            </button>
            <button
              type="button"
              className={cta.secondary}
              disabled={deleting}
              onClick={() => {
                setConfirmingDelete(false)
                setDeleteError(null)
              }}
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={cx(cta.secondary, styles.deleteButton)}
            onClick={() => {
              setConfirmingDelete(true)
              setDeleteError(null)
            }}
          >
            Delete submission
          </button>
        )}
      </div>

      <div className={styles.noticeRegion} role="status" aria-live="polite">
        {pdfNotice?.kind === 'success' ? (
          <p className={styles.successAlert}>{pdfNotice.message}</p>
        ) : null}
      </div>
      {pdfNotice?.kind === 'error' ? (
        <p className={styles.errorAlert} role="alert">
          {pdfNotice.message}
        </p>
      ) : null}
      {deleteError ? (
        <p className={styles.errorAlert} role="alert">
          {deleteError}
        </p>
      ) : null}

      <section className={styles.metaCard} aria-labelledby="ky-detail-meta-heading">
        <h3 id="ky-detail-meta-heading" className={styles.subHeading}>
          Submission metadata
        </h3>
        <dl className={styles.metaGrid}>
          {metadataEntries.map((entry) => (
            <div key={entry.label} className={styles.metaItem}>
              <dt className={styles.metaTerm}>{entry.label}</dt>
              <dd className={styles.metaValue}>{entry.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={styles.overallCard} aria-labelledby="ky-detail-overall-heading">
        <h3 id="ky-detail-overall-heading" className={styles.subHeading}>
          Overall Karma Yoga score
        </h3>

        <div className={styles.overallScoreRow}>
          <p className={styles.overallScore}>
            <span className={styles.overallScoreValue}>{formatScore(result.overall.score)}</span>
            <span className={styles.overallScoreMax}>out of 5.00</span>
          </p>
          <BandPill band={result.overall.band} />
        </div>

        <ScoreScaleBar score={result.overall.score} band={result.overall.band} showBandGuide />

        <div className={styles.proseBlock}>
          {splitParagraphs(result.overall.interpretation).map((paragraph, index) => (
            <p key={`detail-overall-${index}`}>{paragraph}</p>
          ))}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="ky-detail-dimensions-heading">
        <h3 id="ky-detail-dimensions-heading" className={styles.subHeading}>
          Five dimensions &amp; fourteen sub-factors
        </h3>

        <div className={styles.dimensionCards}>
          {result.dimensions.map((dimension) => {
            const headingId = `ky-detail-dim-${dimension.id.toLowerCase()}`
            return (
              <article
                key={dimension.id}
                className={styles.dimensionCard}
                aria-labelledby={headingId}
              >
                <header className={styles.dimensionHeader}>
                  <h4 id={headingId} className={styles.dimensionTitle}>
                    <span lang="sa-Latn">{dimension.iast}</span>{' '}
                    <span className={styles.dimensionGloss}>— {dimension.english}</span>
                  </h4>
                  <div className={styles.dimensionMetrics}>
                    <span className={styles.scoreNumeric}>
                      {formatScore(dimension.score)} / 5.00
                    </span>
                    <BandPill band={dimension.band} />
                  </div>
                </header>

                <ScoreScaleBar score={dimension.score} band={dimension.band} />

                <div className={styles.interpretationBox}>
                  <p className={styles.microLabel}>Interpretation</p>
                  <div className={styles.proseBlock}>
                    {splitParagraphs(dimension.interpretation).map((paragraph, index) => (
                      <p key={`${dimension.id}-interp-${index}`}>{paragraph}</p>
                    ))}
                  </div>
                </div>

                <div className={styles.subFactorsBlock}>
                  <p className={styles.microLabel}>
                    {dimension.subFactors.length === 1 ? 'Sub-factor' : 'Sub-factors'}
                  </p>
                  <ul className={styles.subFactorList}>
                    {dimension.subFactors.map((subFactor) => (
                      <li key={subFactor.id} className={styles.subFactorItem}>
                        <div className={styles.subFactorHeader}>
                          <strong className={styles.subFactorName}>{subFactor.name}</strong>
                          <span className={styles.subFactorMetrics}>
                            <span className={styles.scoreNumeric}>
                              {formatScore(subFactor.score)} / 5.00
                            </span>
                            <BandPill band={subFactor.band} compact />
                          </span>
                        </div>
                        <p className={styles.subFactorDescription}>{subFactor.description}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="ky-detail-responses-heading">
        <h3 id="ky-detail-responses-heading" className="sr-only">
          Individual item responses
        </h3>
        <details className={styles.responsesDetails}>
          <summary className={styles.responsesSummary}>
            View all {totalItems} item responses
          </summary>
          <div className={styles.responsesContent}>
            {result.answersByPart.map((part) => (
              <div key={part.id} className={styles.partGroup}>
                <h4 className={styles.partTitle}>{part.title}</h4>
                <ol className={styles.responseList}>
                  {part.items.map((item) => (
                    <li key={item.id} className={styles.responseItem}>
                      <span className={styles.responseText}>{item.text}</span>
                      <span className={styles.responseAnswer}>
                        {item.answer}{' '}
                        <span className={styles.responseRating}>({item.rating}/5)</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </details>
      </section>
    </div>
  )
}
