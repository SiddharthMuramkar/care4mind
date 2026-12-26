'use client'

import { lazy, Suspense, useRef, useState } from 'react'

import { LockGlyph } from '@/components/glyphs'

import styles from './KarmaYogaAdminTrigger.module.css'

const KarmaYogaAdminDashboard = lazy(() =>
  import('./KarmaYogaAdminDashboard').then((module) => ({
    default: module.KarmaYogaAdminDashboard,
  })),
)

/**
 * Explicit Admin button mounted on the KarmaYoga Scale questionnaire page opposite the
 * breadcrumb trail. Lazily loads and opens the admin submissions dashboard on click.
 */
export function KarmaYogaAdminTrigger() {
  const [requested, setRequested] = useState(false)
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  function handleOpen() {
    setRequested(true)
    setOpen(true)
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-haspopup="dialog"
        onClick={handleOpen}
      >
        <LockGlyph className={styles.icon} />
        <span>Admin</span>
      </button>
      {requested ? (
        <Suspense fallback={null}>
          <KarmaYogaAdminDashboard open={open} onOpenChange={setOpen} returnFocus={triggerRef} />
        </Suspense>
      ) : null}
    </>
  )
}
