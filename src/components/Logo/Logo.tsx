import { cx } from '@/lib/cx'

import { Emblem } from '../Emblem'
import styles from './Logo.module.css'

/**
 * The Care4Mind wordmark in Playfair, with the 4 set inside a luminous accent ring
 * (Mahalaxmi marigold on canopy chrome, emerald on daylight paper). With `integrated`,
 * used in the header, the Brain-Lotus emblem sits directly between Care and Mind, cradling
 * the 4 inside a deep-canopy marigold medallion.
 */
export function Logo({ integrated = false }: { integrated?: boolean }) {
  if (integrated) {
    return (
      <span className={cx(styles.wordmark, styles.integrated)}>
        Care
        <span className={styles.fourIntegrated}>
          <Emblem variant="brand" size={44} eager className={styles.brainMark} />
          <svg className={styles.coreMedallion} viewBox="0 0 28 28" aria-hidden focusable="false">
            <circle className={styles.coreHalo} cx="14" cy="14" r="12.2" />
            <circle className={styles.coreRing} cx="14" cy="14" r="9.8" />
          </svg>
          4
        </span>
        Mind
      </span>
    )
  }

  return (
    <span className={styles.wordmark}>
      Care
      <span className={styles.four}>
        <svg className={styles.ring} viewBox="0 0 2 2" aria-hidden focusable="false">
          <circle cx="1" cy="1" r="0.88" strokeWidth="0.20" />
        </svg>
        4
      </span>
      Mind
    </span>
  )
}
