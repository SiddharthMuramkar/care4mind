'use client'

import { lazy, Suspense, useEffect, useRef, useState } from 'react'

const KarmaYogaAdminDashboard = lazy(() =>
  import('./KarmaYogaAdminDashboard').then((module) => ({
    default: module.KarmaYogaAdminDashboard,
  })),
)

const REQUIRED_CLICKS = 4
const CLICK_WINDOW_MS = 2500

/**
 * Hidden trigger mounted on the KarmaYoga Scale questionnaire page: clicking the breadcrumb's
 * current-page item or the `#questionnaire-title` heading four times within 2.5 seconds loads
 * and opens the admin submissions dashboard on demand. Renders nothing until triggered.
 */
export function KarmaYogaAdminTrigger() {
  const [requested, setRequested] = useState(false)
  const [open, setOpen] = useState(false)
  const clickStateRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 })

  useEffect(() => {
    const targets = new Set<Element>()
    const breadcrumbCurrent = document.querySelector(
      'nav[aria-label="Breadcrumb"] [aria-current="page"]',
    )
    if (breadcrumbCurrent) targets.add(breadcrumbCurrent)
    const title = document.getElementById('questionnaire-title')
    if (title) targets.add(title)
    if (targets.size === 0) return

    const handleClick = () => {
      const now = Date.now()
      const state = clickStateRef.current
      if (state.count === 0 || now - state.lastAt > CLICK_WINDOW_MS) {
        state.count = 1
      } else {
        state.count += 1
      }
      state.lastAt = now
      if (state.count >= REQUIRED_CLICKS) {
        state.count = 0
        state.lastAt = 0
        setRequested(true)
        setOpen(true)
      }
    }

    for (const target of targets) {
      target.addEventListener('click', handleClick)
    }

    return () => {
      for (const target of targets) {
        target.removeEventListener('click', handleClick)
      }
    }
  }, [])

  if (!requested) return null

  return (
    <Suspense fallback={null}>
      <KarmaYogaAdminDashboard open={open} onOpenChange={setOpen} />
    </Suspense>
  )
}
