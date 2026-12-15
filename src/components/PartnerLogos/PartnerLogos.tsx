import Image from 'next/image'

import { cx } from '@/lib/cx'

import styles from './PartnerLogos.module.css'

export interface PartnerLogosProps {
  /** 'section' sits on the daylight spectrum inside Who's behind this; 'footer' centers in canopy chrome. */
  variant: 'section' | 'footer'
  className?: string
}

/**
 * Institutional attribution lockup for IIT Bombay-SJMSOM and HUA: caption above two morning-ivory
 * plaques. Both marks use empty alt text because the caption names both partners; dimensions match
 * across section and footer so the browser shares the cached asset.
 */
export function PartnerLogos({ variant, className }: PartnerLogosProps) {
  return (
    <div
      className={cx(
        styles.block,
        variant === 'section' ? styles.section : styles.footer,
        className,
      )}
    >
      <p className={styles.credit}>Powered by IIT Bombay-SJMSOM &amp; HUA</p>
      <div className={styles.partners}>
        <span className={styles.plaque}>
          <Image
            src="/partners/iitb-sjmsom.png"
            alt=""
            width={112}
            height={48}
            loading="lazy"
            className={styles.logo}
          />
        </span>
        <span className={styles.plaque}>
          <Image
            src="/partners/hua.svg"
            alt=""
            width={40}
            height={40}
            unoptimized
            loading="lazy"
            className={styles.logo}
          />
        </span>
      </div>
    </div>
  )
}
