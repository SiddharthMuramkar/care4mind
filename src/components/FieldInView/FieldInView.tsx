'use client'

import { useEffect } from 'react'

/** The fields a phone's keyboard opens for. */
const TYPED =
  'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"]), textarea'

/**
 * Keeps a field being typed in on screen as a phone's keyboard opens. Where the browser makes
 * room for the keyboard by shortening the page rather than laying the keyboard over it, a field
 * near the foot of the screen would be left under the keyboard: it is brought back into view,
 * clear of the sticky header, as soon as the page shortens.
 */
export function FieldInView() {
  useEffect(() => {
    const keep = () => {
      const field = document.activeElement
      if (!(field instanceof HTMLElement) || !field.matches(TYPED)) return
      const box = field.getBoundingClientRect()
      if (box.bottom > window.innerHeight || box.top < 0) {
        field.scrollIntoView({ block: 'center', behavior: 'instant' })
      }
    }
    window.addEventListener('resize', keep)
    return () => window.removeEventListener('resize', keep)
  }, [])

  return null
}
