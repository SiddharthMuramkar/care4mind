import type { ReactNode } from 'react'

import { cx } from '@/lib/cx'

import styles from './Fleuron.module.css'
import { LOTUS } from '../lotus'

/**
 * A Madhubani lotus-bud and paddy-leaf botanical ornament, drawn as line art. Decorative. Still by
 * default; with `draw` it draws itself in once as the page opens, stroke by stroke: for a page's
 * one opening moment. Its width and height reserve its box, so drawing in never shifts what is
 * round it.
 */
export function Fleuron({ className, draw = false }: { className?: string; draw?: boolean }) {
  return (
    <svg
      data-lotus=""
      className={cx(styles.fleuron, draw && styles.draw, className)}
      viewBox="0 0 160 40"
      width={160}
      height={40}
      aria-hidden
      focusable="false"
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Flower />
        <path className={styles.rule} pathLength={1} d="M44 30H16" />
        <path className={styles.rule} pathLength={1} d="M116 30h28" />
        <path
          className={styles.leaf}
          pathLength={1}
          d="M42 30C37 22 28 21 22 25C29 29 36 30 42 30Z"
        />
        <path className={styles.leaf} pathLength={1} d="M34 30C30 35 24 36 19 33" />
        <path
          className={styles.leaf}
          pathLength={1}
          d="M118 30C123 22 132 21 138 25C131 29 124 30 118 30Z"
        />
        <path className={styles.leaf} pathLength={1} d="M126 30C130 35 136 36 141 33" />
        <path
          className={styles.bud}
          pathLength={1}
          d="M4 30C8 25.5 13 25.5 16 30C13 34.5 8 34.5 4 30Z"
        />
        <path
          className={styles.bud}
          pathLength={1}
          d="M156 30C152 25.5 147 25.5 144 30C147 34.5 152 34.5 156 30Z"
        />
      </g>
    </svg>
  )
}

/**
 * The Fleuron's flower alone, without its rules: the lotus beside the wordmark. Decorative and
 * still. Its box leaves the flower room to open, its side petals turned 23° out and its centre
 * grown by about an eighth, without drawing outside it; its width and height reserve that
 * box. The flower keeps a frame of its own from 0 0, where a pivot in px means the same in
 * every browser (csswg-drafts issue 2443).
 */
export function LotusMark({ className }: { className?: string }) {
  return (
    <svg
      data-lotus=""
      className={cx(styles.mark, className)}
      viewBox="44 -4 72 48"
      width={72}
      height={48}
      aria-hidden="true"
      focusable="false"
    >
      <svg viewBox="0 0 160 40" width={160} height={40}>
        <g fill="none" stroke="currentColor" strokeLinecap="round">
          <Flower />
        </g>
      </svg>
    </svg>
  )
}

/**
 * Each petal in groups of its own, one per kind of motion: a running transition overrides an
 * animation on the same element. The heart rides on the centre petal.
 */
function Flower() {
  return (
    <>
      <Petal petal={styles.petalCentre} breath={styles.breathCentre}>
        <path className={styles.centre} pathLength={1} d={LOTUS.petals.centre} />
        <g className={styles.heart} fill="currentColor" stroke="none">
          <circle className={styles.halo} cx={LOTUS.dot.cx} cy={LOTUS.dot.cy} r={LOTUS.dot.r} />
          <circle className={styles.dot} cx={LOTUS.dot.cx} cy={LOTUS.dot.cy} r={LOTUS.dot.r} />
        </g>
      </Petal>
      <Petal petal={styles.petalLeft} breath={styles.breathLeft}>
        <path className={styles.side} pathLength={1} d={LOTUS.petals.left} />
      </Petal>
      <Petal petal={styles.petalRight} breath={styles.breathRight}>
        <path className={styles.side} pathLength={1} d={LOTUS.petals.right} />
      </Petal>
    </>
  )
}

function Petal({
  petal,
  breath,
  children,
}: {
  petal?: string
  breath?: string
  children: ReactNode
}) {
  return (
    <g className={cx(styles.lean, petal)}>
      <g className={styles.open}>
        <g className={styles.bloom}>
          <g className={cx(styles.breath, breath)}>{children}</g>
        </g>
      </g>
    </g>
  )
}
