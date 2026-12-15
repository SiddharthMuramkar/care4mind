import Link from 'next/link'

import { turnForward } from '@/components/PageTurn'
import { home, hrefFor } from '@/content'

import styles from './StartingPoints.module.css'

/**
 * The “What's on your mind?” chips, as the homepage sets them: each everyday starting point in
 * the home record leading to its Concept. Nothing shows while their proposal flag is off,
 * which the home view settles.
 */
export async function StartingPoints({ label }: { label?: string } = {}) {
  const { onYourMind } = await home.get()
  if (onYourMind.length === 0) return null
  return (
    <div className={styles.group}>
      {label ? <p className={styles.label}>{label}</p> : null}
      <ul className={styles.chips}>
        {onYourMind.map(({ label: chipLabel, concept }) => (
          <li key={chipLabel}>
            <Link
              href={hrefFor({ kind: 'concept', id: concept.slug })}
              transitionTypes={turnForward}
              className={styles.chip}
            >
              {chipLabel}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
