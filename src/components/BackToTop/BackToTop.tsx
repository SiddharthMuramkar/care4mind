'use client'

import { usePathname } from 'next/navigation'
import { useSyncExternalStore } from 'react'

import { ArrowGlyph } from '../glyphs'
import styles from './BackToTop.module.css'

/** How far down the reader must be, in screens, before the button shows. */
const SCREENS = 2

/** How far back up, in px, a reader on a phone scrolls before it shows. */
const BACK_UP = 24

/** A wide screen read with a pointer that hovers: the button shows whenever the reader is far down. */
const DESK = '(min-width: 64rem) and (hover: hover)'

/** A questionnaire's take page, where the statements and their answers fill a phone's screen. */
const TAKE = /^\/questionnaires\/[^/]+\/take(?:\/|$)/

/** DESK as a query list, made once the page first reads it. */
let desk: MediaQueryList | undefined

let shown = false
/** Where the page was scrolled to last, and where the reader last turned back up. */
let last = 0
let turn = 0

function update() {
  const y = window.scrollY
  const far = y >= SCREENS * window.innerHeight
  desk ??= matchMedia(DESK)
  if (desk.matches) {
    shown = far
  } else if (y > last) {
    // Reading on down: the button is out of the way of what the reader is about to tap.
    shown = false
    turn = y
  } else if (turn - y >= BACK_UP) {
    shown = far
  }
  if (!far) shown = false
  last = y
}

function subscribe(changed: () => void) {
  const step = () => {
    update()
    changed()
  }
  last = turn = window.scrollY
  step()
  window.addEventListener('scroll', step, { passive: true })
  window.addEventListener('resize', step)
  return () => {
    window.removeEventListener('scroll', step)
    window.removeEventListener('resize', step)
  }
}

const isShown = () => shown
const atTop = () => false

/**
 * Back to top: a round 44 px button at the lower right of the screen, clear of its safe area,
 * shown only on a long page once the reader is two screens down it. On a wide screen read with a
 * mouse it stays while they are; on a phone or tablet it shows only once they scroll back up, and
 * goes again as they read on, so it never lies over a link they are about to tap. A take page
 * leaves it off there altogether. It takes the reader back to the top, gliding only where motion
 * is welcome, and puts focus on the page's first stop, its skip link, so the keyboard carries on
 * from the top too.
 */
export function BackToTop() {
  const pathname = usePathname()
  const isShownNow = useSyncExternalStore(subscribe, isShown, atTop)
  const toTop = () => {
    // The page's own scroll-behavior decides whether this glides or jumps.
    window.scrollTo({ top: 0 })
    document.querySelector<HTMLElement>('.skip-link')?.focus({ preventScroll: true })
  }
  return (
    <button
      type="button"
      className={styles.button}
      onClick={toTop}
      {...(isShownNow ? { 'data-shown': '' } : {})}
      {...(TAKE.test(pathname) ? { 'data-take': '' } : {})}
    >
      <ArrowGlyph className={styles.arrow} />
      <span className="sr-only">Back to top</span>
    </button>
  )
}
