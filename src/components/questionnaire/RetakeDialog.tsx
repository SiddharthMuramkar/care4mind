'use client'

import { AlertDialog } from '@base-ui/react/alert-dialog'
import { useRef } from 'react'

import cta from '@/components/Cta'

import styles from './RetakeDialog.module.css'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Whether this flow includes the optional basic details step before part 1. */
  includeDetails?: boolean
  /** Clear every answer (and any entered details) and return to the start of the flow. */
  onConfirm: () => void
  /** Where focus goes once the answers are cleared: the first step's heading. */
  afterConfirm: () => HTMLElement | null
}

/**
 * Retake asks first. Keeping the answers is the first choice and takes focus; it returns focus
 * to Retake. Clearing them returns to the first step with focus on its heading. Loaded only once
 * the end screen is shown, so the flow's own code stays small.
 */
export function RetakeDialog({
  open,
  onOpenChange,
  includeDetails = false,
  onConfirm,
  afterConfirm,
}: Props) {
  const confirmed = useRef(false)
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) confirmed.current = false
        onOpenChange(next)
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={styles.backdrop} />
        <AlertDialog.Popup
          className={styles.popup}
          data-paper
          finalFocus={() => (confirmed.current ? afterConfirm() : true)}
        >
          <AlertDialog.Title className={styles.title}>Start again?</AlertDialog.Title>
          <AlertDialog.Description className={styles.description}>
            {includeDetails
              ? 'This clears any details and every answer you have given and takes you back to the basic details screen. Nothing was saved anywhere, so they can’t be brought back.'
              : 'This clears every answer you have given and takes you back to part 1. Nothing was saved anywhere, so they can’t be brought back.'}
          </AlertDialog.Description>
          <div className={styles.actions}>
            <AlertDialog.Close className={cta.secondary}>Keep my answers</AlertDialog.Close>
            <button
              type="button"
              className={cta.primary}
              data-ink
              onClick={() => {
                confirmed.current = true
                onConfirm()
                onOpenChange(false)
              }}
            >
              Clear and start again
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
