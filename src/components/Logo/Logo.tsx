import styles from './Logo.module.css'

/**
 * The Care4Mind wordmark in Playfair, with the 4 set inside a luminous accent ring
 * (Mahalaxmi marigold on canopy chrome, emerald on daylight paper). The header sets the
 * ring Emblem beside it, and the footer pairs it with the larger Emblem and motto.
 */
export function Logo() {
  return (
    <span className={styles.wordmark}>
      Care
      <span className={styles.four}>
        <svg className={styles.ring} viewBox="0 0 2 2" aria-hidden focusable="false">
          <circle cx="1" cy="1" r="0.88" strokeWidth="0.24" />
        </svg>
        4
      </span>
      Mind
    </span>
  )
}
