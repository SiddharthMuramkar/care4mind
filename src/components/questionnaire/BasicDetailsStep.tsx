'use client'

import type { Route } from 'next'
import Link from 'next/link'
import { type ChangeEvent, type KeyboardEvent, useRef } from 'react'

import cta from '@/components/Cta'
import { turnBack } from '@/components/PageTurn'
import {
  BASIC_DETAILS_MAX_LENGTH,
  boundBasicDetailValue,
  type BasicDetails,
} from '@/lib/questionnaires/karmayoga-scale/scoring'

import styles from './BasicDetailsStep.module.css'

export interface BasicDetailsStepProps {
  titleId: string
  details: BasicDetails
  intro: Route
  prefilledFromAccount: boolean
  onChange: (details: BasicDetails) => void
  onContinue: () => void
}

const GENDER_OPTIONS = [
  { value: '', label: 'Select (optional)' },
  { value: 'Female', label: 'Female' },
  { value: 'Male', label: 'Male' },
  { value: 'Non-binary', label: 'Non-binary' },
  { value: 'Prefer not to say', label: 'Prefer not to say' },
  { value: 'Other', label: 'Other' },
] as const

/**
 * Optional respondent details shown before Part 1. Everything entered stays in memory while you
 * answer; on Finish it is included on the downloadable PDF report and saved with the completed
 * result.
 */
export function BasicDetailsStep({
  titleId,
  details,
  intro,
  prefilledFromAccount,
  onChange,
  onContinue,
}: BasicDetailsStepProps) {
  const slip = useRef<HTMLDivElement>(null)

  function updateField<K extends keyof BasicDetails>(field: K) {
    return (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const bounded = boundBasicDetailValue(event.target.value, BASIC_DETAILS_MAX_LENGTH[field])
      onChange({ ...details, [field]: bounded })
    }
  }

  // Enter moves on to the next detail, as a phone keyboard's Next key does, and only the last
  // one goes on to Part 1: a reader who presses it after their name hasn't finished.
  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    const fields = [
      ...(slip.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select') ??
        []),
    ]
    const next = fields[fields.indexOf(event.currentTarget) + 1]
    if (next) next.focus()
    else onContinue()
  }

  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <header className={styles.head}>
        <p className={styles.kicker}>Before you begin</p>
        <h2 id={titleId} className={styles.title} tabIndex={-1}>
          Basic details (optional)
        </h2>
        <p className={styles.lead}>
          All fields below are optional. What you enter stays in your browser while you answer; once
          you finish, it is included on your downloadable PDF report and saved with your completed
          result for Care4Mind’s review.
        </p>
        {prefilledFromAccount ? (
          <p className={styles.prefillNote}>
            Your name and email were pre-filled from your signed-in account. You can edit or clear
            them at any time.
          </p>
        ) : null}
      </header>

      <div className={styles.form}>
        <div ref={slip} className={styles.fields}>
          <div className={styles.field}>
            <label htmlFor="details-name" className={styles.label}>
              Name
            </label>
            <input
              id="details-name"
              enterKeyHint="next"
              type="text"
              autoComplete="name"
              maxLength={BASIC_DETAILS_MAX_LENGTH.name}
              value={details.name}
              onChange={updateField('name')}
              onKeyDown={handleInputKeyDown}
              className={styles.input}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="details-email" className={styles.label}>
              Email
            </label>
            <input
              id="details-email"
              enterKeyHint="next"
              type="email"
              autoComplete="email"
              maxLength={BASIC_DETAILS_MAX_LENGTH.email}
              value={details.email}
              onChange={updateField('email')}
              onKeyDown={handleInputKeyDown}
              className={styles.input}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="details-age" className={styles.label}>
              Age in years
            </label>
            <input
              id="details-age"
              enterKeyHint="next"
              type="number"
              inputMode="numeric"
              min={1}
              max={120}
              placeholder="Optional"
              value={details.age}
              onChange={updateField('age')}
              onKeyDown={handleInputKeyDown}
              className={styles.input}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="details-gender" className={styles.label}>
              Gender
            </label>
            <select
              id="details-gender"
              value={details.gender}
              onChange={updateField('gender')}
              className={styles.select}
            >
              {GENDER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.fieldWide}>
            <label htmlFor="details-organization" className={styles.label}>
              Current Organization
            </label>
            <input
              id="details-organization"
              enterKeyHint="next"
              type="text"
              autoComplete="organization"
              maxLength={BASIC_DETAILS_MAX_LENGTH.organization}
              value={details.organization}
              onChange={updateField('organization')}
              onKeyDown={handleInputKeyDown}
              className={styles.input}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="details-experience" className={styles.label}>
              Total Work Experience in years
            </label>
            <input
              id="details-experience"
              enterKeyHint="next"
              type="number"
              inputMode="decimal"
              min={0}
              max={80}
              step="0.5"
              placeholder="Optional"
              value={details.experienceYears}
              onChange={updateField('experienceYears')}
              onKeyDown={handleInputKeyDown}
              className={styles.input}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="details-date" className={styles.label}>
              Date
            </label>
            <input
              id="details-date"
              enterKeyHint="done"
              type="date"
              value={details.date}
              onChange={updateField('date')}
              onKeyDown={handleInputKeyDown}
              className={styles.input}
            />
          </div>
        </div>

        <div className={styles.controls}>
          <Link href={intro} className={cta.secondary} transitionTypes={turnBack} data-ink>
            Back to its purpose and limits
          </Link>
          <button type="button" className={cta.primary} onClick={onContinue} data-ink>
            Continue to Part 1
          </button>
        </div>
      </div>
    </section>
  )
}
