'use client'

import { Emblem } from '@/components/Emblem'
import { Fleuron } from '@/components/Fleuron'
import { Folio } from '@/components/Folio'
import { siteConfig } from '@/config/site'
import { cx } from '@/lib/cx'

import cta from '@/components/Cta'
import styles from './error-page.module.css'
import reading from '@/styles/reading.module.css'

/** A page that failed to render, set inside the site's own header and footer, which lead back in. */
export default function ErrorPage({
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  return (
    <main id="main" className={reading.page}>
      <Folio variant="page" className={styles.folio}>
        <Emblem variant="ring" size={96} firstScreen className={styles.emblem} />
        <p className={reading.kicker}>Error · Page not shown</p>
        <h1 className={styles.title}>This page couldn’t be set</h1>
        <Fleuron />
        <p className={styles.text}>
          Something went wrong while putting this page together. You can try again, return to the
          homepage, or use the navigation above.
        </p>
        <button
          type="button"
          className={cx(cta.primary, styles.action)}
          data-ink
          onClick={() => retry()}
        >
          Try again
        </button>
        <p className={styles.text}>
          <a href={new URL(siteConfig.url).pathname}>Go to the homepage</a>
        </p>
      </Folio>
    </main>
  )
}
