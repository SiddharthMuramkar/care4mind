import { useId, type ReactNode } from 'react'

import { cx } from '@/lib/cx'

import styles from './FolkBorder.module.css'

/** The strip's height in CSS pixels. */
const HEIGHT = 12

/** A Gond bindu dot; tone selects the semantic palette colour. */
const dot = (x: number, y: number, r: number, tone?: 'accent' | 'secondary') => (
  <circle
    cx={x}
    cy={y}
    r={r}
    fill="currentColor"
    className={
      tone === 'accent' ? styles.accent : tone === 'secondary' ? styles.secondary : undefined
    }
  />
)

const rule = (y: number, width: number, height = 1, tone?: 'accent') => (
  <rect
    y={y}
    width={width}
    height={height}
    fill="currentColor"
    className={tone === 'accent' ? styles.accent : undefined}
  />
)

const wave = (d: string) => (
  <path
    d={d}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.1}
    strokeLinecap="round"
    className={styles.wave}
  />
)

/** Each border as one repeating tile of Gond bindu dot clusters and irrigation waves. */
const TILES = {
  /** Flowing irrigation wave and baseline rule over Gond bindu dot clusters. */
  'dot-line': {
    width: 24,
    drawing: (
      <>
        {wave('M0 3Q6 0.8 12 3T24 3')}
        {rule(5.2, 24, 0.8, 'accent')}
        {dot(2.5, 9.2, 1.15, 'secondary')}
        {dot(7.5, 9.5, 1.05)}
        {dot(12, 9.0, 1.8, 'accent')}
        {dot(16.5, 9.5, 1.05)}
        {dot(21.5, 9.2, 1.15, 'secondary')}
      </>
    ),
  },
  /** Alternating Gond bindu clusters and flowing wave between two canal rules. */
  'dot-band': {
    width: 20,
    drawing: (
      <>
        {rule(0, 20)}
        {wave('M0 6Q5 3.6 10 6T20 6')}
        {dot(2, 5.2, 0.9)}
        {dot(5, 7.2, 1.6, 'accent')}
        {dot(10, 6, 1)}
        {dot(15, 4.8, 1.6, 'secondary')}
        {dot(18, 6.8, 0.9)}
        {rule(11, 20)}
      </>
    ),
  },
  /** Upper wave crest and rule over a triad Gond bindu cluster. */
  'rule-dots': {
    width: 18,
    drawing: (
      <>
        {rule(0.5, 18)}
        {wave('M0 3.6Q4.5 1.4 9 3.6T18 3.6')}
        {dot(4.5, 8.6, 1.1)}
        {dot(9, 8.2, 1.8, 'accent')}
        {dot(13.5, 8.6, 1.1)}
      </>
    ),
  },
} satisfies Record<string, { width: number; drawing: ReactNode }>

/**
 * One of the three old borders, redrawn as a full-width strip of repeating dots. Sync on purpose:
 * `useId` cannot run in an async Server Component. No `viewBox`, so the dots stay round at any width.
 */
export function FolkBorder({
  variant,
  className,
}: {
  variant: keyof typeof TILES
  className?: string
}) {
  const id = useId()
  const { width, drawing } = TILES[variant]
  return (
    <svg
      aria-hidden
      focusable="false"
      width="100%"
      height={HEIGHT}
      className={cx(styles.border, className)}
    >
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width={width} height={HEIGHT}>
          {drawing}
        </pattern>
      </defs>
      <rect width="100%" height={HEIGHT} fill={`url(#${id})`} />
    </svg>
  )
}
