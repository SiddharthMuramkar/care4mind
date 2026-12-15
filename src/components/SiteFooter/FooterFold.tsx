'use client'

import { type ReactNode, useEffect, useRef } from 'react'

import { ChevronGlyph } from '../glyphs'
import styles from './SiteFooter.module.css'

/**
 * A long list under its column's heading. On a phone it folds shut, opened by the chevron at the
 * end of the heading's line, with or without JavaScript; from 48rem it stands open, unfolded by
 * CSS where ::details-content is supported, and progressively enhanced here for browsers without
 * it.
 */
export function FooterFold({ section, children }: { section: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    if (typeof CSS !== 'undefined' && CSS.supports('selector(::details-content)')) return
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
        <span className="sr-only">{`More in ${section}`}</span>
      </summary>
      {children}
    </details>
  )
}
