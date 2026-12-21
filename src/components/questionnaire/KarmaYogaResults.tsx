'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import cta from '@/components/Cta'
import type { QuestionnaireFormView, QuestionnaireView } from '@/content'
import { cx } from '@/lib/cx'
import {
  bandLabel,
  formatScore,
  hasAnyBasicDetails,
  scoreKarmaYoga,
  type BasicDetails,
  type DimensionResult,
  type KarmaYogaBand,
} from '@/lib/questionnaires/karmayoga-scale'

import styles from './KarmaYogaResults.module.css'

export type KarmaYogaLimitationsText =
  | { heading: string; lead: string; items: readonly string[] }
  | NonNullable<QuestionnaireView['limitations']>

export interface KarmaYogaResultsProps {
  titleId: string
  form: QuestionnaireFormView
  answers: Readonly<Record<string, string>>
  details: BasicDetails
  attemptId?: string
  limitationsText?: KarmaYogaLimitationsText
  sourceCitation?: string
  limits: ReactNode
  sources: ReactNode
  answersSlot: ReactNode
  onRetake: () => void
}

const submittedPayloads = new Map<string, string>()
const inFlightPayloads = new Map<string, string>()
const latestPayloadByAttempt = new Map<string, string>()

function serializeSubmissionPayload(
  answers: Readonly<Record<string, string>>,
  details: BasicDetails,
): string {
  const sortedAnswers: Record<string, string> = {}
  for (const key of Object.keys(answers).sort()) {
    const value = answers[key]
    if (value !== undefined) sortedAnswers[key] = value
  }
  return JSON.stringify({ answers: sortedAnswers, details })
}

interface PdfStatus {
  kind: 'success' | 'error'
  message: string
}

interface DetailEntry {
  label: string
  value: string
}

const NUMERIC_PATTERN = /^\d+(?:\.\d+)?$/

function formatWithUnit(value: string, singular: string, plural: string): string {
  const trimmed = value.trim()
  if (!NUMERIC_PATTERN.test(trimmed)) return trimmed
  const parsed = Number(trimmed)
  return `${trimmed} ${parsed === 1 ? singular : plural}`
}

function collectDetailEntries(details: BasicDetails): DetailEntry[] {
  const entries: readonly DetailEntry[] = [
    { label: 'Name', value: details.name.trim() },
    { label: 'Email', value: details.email.trim() },
    { label: 'Date', value: details.date.trim() },
    { label: 'Age', value: formatWithUnit(details.age, 'year', 'years') },
    { label: 'Gender', value: details.gender.trim() },
    { label: 'Current Organization', value: details.organization.trim() },
    {
      label: 'Total Work Experience',
      value: formatWithUnit(details.experienceYears, 'year', 'years'),
    },
  ]
  return entries.filter((entry) => entry.value.length > 0)
}

function normalizeLimitations(
  limitations: KarmaYogaLimitationsText | undefined,
): { heading: string; lead: string; items: readonly string[] } | undefined {
  if (!limitations) return undefined
  if ('heading' in limitations) return limitations
  return {
    heading: 'What this is not',
    lead:
      limitations.status === 'draft-pending-psychology-expert'
        ? 'Draft wording. The Psychology expert has not reviewed these limitations yet.'
        : '',
    items: limitations.items,
  }
}

function todayIsoDate(): string {
  const now = new Date()
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
}

function scorePercent(score: number): number {
  const clamped = Math.min(5, Math.max(1, score))
  return Math.round(((clamped - 1) / 4) * 10000) / 100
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

function DimensionCard({ dimension }: { dimension: DimensionResult }) {
  const headingId = `dimension-${dimension.id.toLowerCase()}`

  return (
    <article className={styles.dimensionCard} aria-labelledby={headingId}>
      <header className={styles.dimensionHeader}>
        <h4 id={headingId} className={styles.dimensionTitle}>
          <span lang="sa-Latn">{dimension.iast}</span>{' '}
          <span className={styles.dimensionGloss}>— {dimension.english}</span>
        </h4>
        <div className={styles.dimensionMetrics}>
          <span className={styles.scoreNumeric}>{formatScore(dimension.score)} / 5.00</span>
          <BandPill band={dimension.band} />
        </div>
      </header>

      <ScoreScaleBar score={dimension.score} band={dimension.band} />

      <div className={styles.proseBlock}>
        {splitParagraphs(dimension.definition).map((paragraph, index) => (
          <p key={`${dimension.id}-def-${index}`}>{paragraph}</p>
        ))}
      </div>

      <div className={styles.interpretationBox}>
        <p className={styles.subLabel}>What your score suggests</p>
        <div className={styles.proseBlock}>
          {splitParagraphs(dimension.interpretation).map((paragraph, index) => (
            <p key={`${dimension.id}-interp-${index}`}>{paragraph}</p>
          ))}
        </div>
      </div>

      <div className={styles.subFactorsBlock}>
        <p className={styles.subLabel}>
          {dimension.subFactors.length === 1 ? 'Sub-factor' : 'Sub-factors'}
        </p>
        <ul className={styles.subFactorList}>
          {dimension.subFactors.map((subFactor) => (
            <li key={subFactor.id} className={styles.subFactorItem}>
              <div className={styles.subFactorHeader}>
                <strong className={styles.subFactorName}>{subFactor.name}</strong>
                <span className={styles.subFactorMetrics}>
                  <span className={styles.scoreNumeric}>{formatScore(subFactor.score)} / 5.00</span>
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
}

async function postKarmaYogaSubmission(
  attemptId: string,
  answers: Readonly<Record<string, string>>,
  details: BasicDetails,
): Promise<boolean> {
  try {
    const response = await fetch('/api/questionnaires/karmayoga-scale/submissions/', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attemptId, answers, details }),
    })
    return response.ok
  } catch {
    return false
  }
}

/**
 * Scored KarmaYoga Scale end screen: computes the overall, five-dimension, and fourteen-sub-factor
 * results in the browser, presents calm static scale bars and matched interpretations, and loads
 * the PDF report generator on demand when requested.
 */
export function KarmaYogaResults({
  titleId,
  form,
  answers,
  details,
  attemptId,
  limitationsText,
  sourceCitation,
  limits,
  sources,
  answersSlot,
  onRetake,
}: KarmaYogaResultsProps) {
  const result = useMemo(() => scoreKarmaYoga(form, answers), [form, answers])
  const detailEntries = useMemo(
    () => (hasAnyBasicDetails(details) ? collectDetailEntries(details) : []),
    [details],
  )
  const payloadKey = useMemo(() => serializeSubmissionPayload(answers, details), [answers, details])
  const [downloading, setDownloading] = useState(false)
  const [pdfStatus, setPdfStatus] = useState<PdfStatus | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(() =>
    attemptId && submittedPayloads.get(attemptId) === payloadKey ? 'saved' : 'idle',
  )
  const answersRef = useRef(answers)
  const detailsRef = useRef(details)
  const mountedRef = useRef(true)

  useEffect(() => {
    answersRef.current = answers
    detailsRef.current = details
  }, [answers, details])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!attemptId) return
    if (
      submittedPayloads.get(attemptId) === payloadKey ||
      inFlightPayloads.get(attemptId) === payloadKey
    ) {
      return
    }
    latestPayloadByAttempt.set(attemptId, payloadKey)
    inFlightPayloads.set(attemptId, payloadKey)
    void postKarmaYogaSubmission(attemptId, answersRef.current, detailsRef.current).then((ok) => {
      if (inFlightPayloads.get(attemptId) === payloadKey) {
        inFlightPayloads.delete(attemptId)
      }
      if (ok) {
        submittedPayloads.set(attemptId, payloadKey)
      }
      if (mountedRef.current && latestPayloadByAttempt.get(attemptId) === payloadKey) {
        setSaveState(ok ? 'saved' : 'error')
      }
    })
  }, [attemptId, payloadKey])

  function handleRetrySave() {
    if (!attemptId) return
    if (
      submittedPayloads.get(attemptId) === payloadKey ||
      inFlightPayloads.get(attemptId) === payloadKey
    ) {
      return
    }
    latestPayloadByAttempt.set(attemptId, payloadKey)
    inFlightPayloads.set(attemptId, payloadKey)
    setSaveState('saving')
    void postKarmaYogaSubmission(attemptId, answersRef.current, detailsRef.current).then((ok) => {
      if (inFlightPayloads.get(attemptId) === payloadKey) {
        inFlightPayloads.delete(attemptId)
      }
      if (ok) {
        submittedPayloads.set(attemptId, payloadKey)
      }
      if (mountedRef.current && latestPayloadByAttempt.get(attemptId) === payloadKey) {
        setSaveState(ok ? 'saved' : 'error')
      }
    })
  }

  async function handleDownloadPdf() {
    if (downloading) return
    setDownloading(true)
    setPdfStatus(null)
    try {
      const { downloadKarmaYogaPdf } = await import('@/lib/questionnaires/karmayoga-scale/pdf')
      const limitations = normalizeLimitations(limitationsText)
      const filename = await downloadKarmaYogaPdf({
        result,
        details,
        title: form.title,
        ...(limitations ? { limitations } : {}),
        ...(sourceCitation ? { sourceCitation } : {}),
        generatedDate: todayIsoDate(),
      })
      setPdfStatus({
        kind: 'success',
        message: `PDF report downloaded (${filename}).`,
      })
    } catch {
      setPdfStatus({
        kind: 'error',
        message: 'Could not prepare the PDF report right now. You can use Print report instead.',
      })
    } finally {
      setDownloading(false)
    }
  }

  return (
    <section className={styles.results} aria-labelledby={titleId}>
      <header className={styles.stepHead}>
        <p className={styles.kicker}>Every part answered</p>
        <h2 id={titleId} className={styles.stepTitle} tabIndex={-1}>
          Your KarmaYoga Scale result
        </h2>
      </header>

      <div className={styles.actionsWrap}>
        <div className={styles.actions}>
          <button
            type="button"
            className={cta.primary}
            aria-disabled={downloading || undefined}
            aria-busy={downloading || undefined}
            onClick={() => void handleDownloadPdf()}
          >
            {downloading ? 'Preparing PDF…' : 'Download PDF report'}
          </button>
          <button type="button" className={cta.secondary} onClick={() => window.print()}>
            Print report
          </button>
          <button type="button" className={cta.secondary} onClick={onRetake}>
            Retake
          </button>
        </div>
        <div className={styles.statusRegion} role="status" aria-live="polite">
          {downloading ? (
            <p className="sr-only">Preparing PDF report…</p>
          ) : pdfStatus?.kind === 'success' ? (
            <p className={styles.statusMessage}>{pdfStatus.message}</p>
          ) : pdfStatus?.kind === 'error' ? (
            <p className={styles.statusError}>{pdfStatus.message}</p>
          ) : null}
        </div>
        {saveState === 'saved' ? (
          <p className={styles.saveNotice}>Response saved for Care4Mind’s review.</p>
        ) : saveState === 'error' ? (
          <p className={styles.saveError}>
            Your results are ready below, but we couldn’t save a copy right now.{' '}
            <button type="button" className={styles.retryButton} onClick={handleRetrySave}>
              Retry saving
            </button>
          </p>
        ) : null}
      </div>

      {detailEntries.length > 0 ? (
        <section className={styles.detailsStrip} aria-labelledby="results-details">
          <h3 id="results-details" className={styles.detailsTitle}>
            Respondent details
          </h3>
          <dl className={styles.detailsList}>
            {detailEntries.map((entry) => (
              <div key={entry.label} className={styles.detailsItem}>
                <dt className={styles.detailsTerm}>{entry.label}</dt>
                <dd className={styles.detailsValue}>{entry.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <section className={styles.overallCard} aria-labelledby="results-overall">
        <h3 id="results-overall" className={styles.sectionTitle}>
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
            <p key={`overall-interp-${index}`}>{paragraph}</p>
          ))}
        </div>

        <div className={styles.overviewBox}>
          <h4 className={styles.overviewTitle}>What is Karma Yoga?</h4>
          <div className={styles.proseBlock}>
            {splitParagraphs(result.overall.overview).map((paragraph, index) => (
              <p key={`overall-overview-${index}`}>{paragraph}</p>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.dimensionsSection} aria-labelledby="results-dimensions">
        <h3 id="results-dimensions" className={styles.sectionTitle}>
          Your five dimensions
        </h3>

        <ul className={styles.summaryList} aria-label="Five dimensions summary">
          {result.dimensions.map((dimension) => (
            <li key={dimension.id} className={styles.summaryItem}>
              <span className={styles.summaryHeading}>
                <span lang="sa-Latn">{dimension.iast}</span>{' '}
                <span className={styles.summaryGloss}>— {dimension.english}</span>
              </span>
              <span className={styles.summaryMetrics}>
                <span className={styles.scoreNumeric}>{formatScore(dimension.score)} / 5.00</span>
                <BandPill band={dimension.band} compact />
              </span>
            </li>
          ))}
        </ul>

        <div className={styles.dimensionCards}>
          {result.dimensions.map((dimension) => (
            <DimensionCard key={dimension.id} dimension={dimension} />
          ))}
        </div>
      </section>

      {limits}
      {answersSlot}
      {sources}
    </section>
  )
}
