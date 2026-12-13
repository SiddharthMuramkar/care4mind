import type { ElementType, ReactNode } from 'react'

import { cx } from '@/lib/cx'

import styles from './Folio.module.css'

interface Props {
  as?: ElementType
  className?: string
  children: ReactNode
  'aria-labelledby'?: string
  /**
   * `frame` is the printer's double rule with diamond corners, which marks the hero alone
   * among folios; `page` is a reading page's paper panel — one thin rule on wide screens,
   * and below 48rem no frame, the paper edge to edge with its text kept 1.25rem off its sides.
   */
  variant?: 'frame' | 'page'
}

/** The four lotus-diamond corner ornaments, for the hero Folio, verse cards and featured cards. */
function CornerOrnament() {
  return (
    <svg
      className={styles.cornerSvg}
      viewBox="0 0 24 24"
      width={20}
      height={20}
      aria-hidden="true"
      focusable="false"
    >
      <path className={styles.cornerFrame} d="M12 1.5L22.5 12L12 22.5L1.5 12Z" />
      <path className={styles.cornerPetal} d="M12 5.2L18.8 12L12 18.8L5.2 12Z" />
      <circle className={styles.cornerBindu} cx="12" cy="12" r="2.2" />
    </svg>
  )
}

/** The frame's four diamond corners, for the verse and featured cards the frame also marks. */
export function FrameCorners() {
  return (
    <>
      <span className={styles.corner} data-corner="tl" aria-hidden>
        <CornerOrnament />
      </span>
      <span className={styles.corner} data-corner="tr" aria-hidden>
        <CornerOrnament />
      </span>
      <span className={styles.corner} data-corner="bl" aria-hidden>
        <CornerOrnament />
      </span>
      <span className={styles.corner} data-corner="br" aria-hidden>
        <CornerOrnament />
      </span>
    </>
  )
}

/** A morning-ivory folio on the daylight ground; the `frame` variant bears a Madhubani double frame. */
export function Folio({
  as: Element = 'div',
  className,
  variant = 'frame',
  children,
  ...rest
}: Props) {
  return (
    <Element
      className={cx(styles.folio, variant === 'frame' ? styles.frame : styles.page, className)}
      data-paper
      {...rest}
    >
      {variant === 'frame' ? <FrameCorners /> : null}
      {children}
    </Element>
  )
}
