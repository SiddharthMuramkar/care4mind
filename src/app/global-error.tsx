'use client'

import { Emblem } from '@/components/Emblem'
import { Folio } from '@/components/Folio'
import { siteConfig } from '@/config/site'
import { playfairText } from '@/fonts/playfair'
import { cx } from '@/lib/cx'

import cta from '@/components/Cta'
import styles from './error-page.module.css'
import reading from '@/styles/reading.module.css'

import '@/styles/globals.css'

/** The whole document when the root layout itself fails, so it brings its own <html> and title. */
export default function GlobalError({
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  return (
    <html lang="en" className={playfairText.variable}>
      <head>
        <title>{`Page not shown · ${siteConfig.name}`}</title>
        {/* Error pages are never indexed, even after launch. */}
        <meta name="robots" content="noindex, nofollow" />
        {/* Zero-specificity Kashi daylight fallback when root stylesheets fail to load. */}
        <style>{`
          :where(body) { margin: 0; background: #eef7e6; color: #15361e; font-family: Georgia, serif; }
          :where([data-paper]) { background: #fcfdf8; color: #15361e; padding: 2rem 1.5rem; border-radius: 4px; }
          :where(button[type='submit']) { background: #1e6b35; color: #ffffff; border: 0; border-radius: 4px; padding: 0.75rem 1.5rem; font: inherit; cursor: pointer; }
        `}</style>
      </head>
      <body style={{ backgroundColor: '#eef7e6', color: '#15361e' }}>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <main id="main" className={reading.page}>
          <Folio variant="page" className={styles.folio}>
            <Emblem variant="ring" size={96} firstScreen className={styles.emblem} />
            <p className={reading.kicker}>Error · Page not shown</p>
            <h1 className={styles.title}>This page couldn’t be set</h1>
            <p className={styles.text}>
              Something went wrong while putting the site together. Reloading the page usually
              brings it back.
            </p>
            {/* A submit reloads the document even when its scripts never start. */}
            <form>
              <button
                type="submit"
                className={cx(cta.primary, styles.action)}
                onClick={(event) => {
                  event?.preventDefault()
                  retry()
                }}
              >
                Reload the page
              </button>
            </form>
          </Folio>
        </main>
      </body>
    </html>
  )
}
