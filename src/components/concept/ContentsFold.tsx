'use client'

import { type ReactNode, useEffect, useRef } from 'react'

import { ChevronGlyph } from '../glyphs'
import styles from './Contents.module.css'

/**
 * The lines of a Concept's contents. On a phone they fold shut under the title, so the text starts
 * soon after the lead, and the whole title line opens them, with or without JavaScript. From 48rem
 * they stand open: CSS reveals them at once where ::details-content is supported, and the open
 * attribute is kept in sync here so their links stay in the keyboard tab order (and so browsers
 * without ::details-content also open them).
 */
export function ContentsFold({ count, children }: { count: number; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    const media = window.matchMedia('(width >= 48rem)')
    const sync = () => {
      if (ref.current) ref.current.open = media.matches
    }
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  return (
    <details ref={ref} className={styles.fold}>
      <summary className={styles.toggle}>
        <ChevronGlyph className={styles.chevron} />
        <span className="sr-only">{`All ${count} sections`}</span>
      </summary>
      {children}
    </details>
  )
}
