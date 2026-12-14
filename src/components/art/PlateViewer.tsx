'use client'

import Image from 'next/image'
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react'

import type { ArtRecord } from '@/art'

import styles from './PlateViewer.module.css'

/** As wide as the Medallion stands: 480 px from 64rem, 360 from 48rem, and on a phone 72vw up to 300. */
const SIZES = '(min-width: 64rem) 480px, (min-width: 48rem) 360px, min(72vw, 300px)'
const ADVANCE_MS = 4500
const WARM_BEFORE_MS = 1500
const TRANSITION_MS = 600

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')
const noopSubscribe = () => () => {}
const getTrue = () => true
const getFalse = () => false

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)')
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

const getReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function subscribeVisibility(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange)
  return () => document.removeEventListener('visibilitychange', onChange)
}

const getTabHidden = () => document.visibilityState === 'hidden'

/**
 * The homepage's paintings: one Plate at a time inside a circular Medallion that quietly advances
 * across the gallery, pausing automatically on hover, focus, off-screen scroll, hidden tabs, an
 * open lightbox or reduced motion. Takes only what it shows and its `ring` ready drawn, so the
 * ring's paths and the lightbox stay out of this script.
 */
export function PlateViewer({
  plates,
  ring,
  className,
  paused = false,
  onOpen,
  onApproach,
}: {
  plates: readonly Pick<ArtRecord, 'id' | 'src' | 'width' | 'height' | 'alt' | 'caption'>[]
  ring: ReactNode
  className?: string
  paused?: boolean
  onOpen?: (index: number, opener: HTMLElement) => void
  onApproach?: () => void
}) {
  const [shown, setShown] = useState(0)
  const [leaving, setLeaving] = useState<number | null>(null)
  const [warming, setWarming] = useState<number | null>(null)
  const [retry, setRetry] = useState(0)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [inView, setInView] = useState(true)

  const stage = useRef<HTMLElement>(null)
  const loaded = useRef(new Set([0]))
  const pending = useRef(false)

  const hydrated = useSyncExternalStore(noopSubscribe, getTrue, getFalse)
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, getFalse)
  const tabHidden = useSyncExternalStore(subscribeVisibility, getTabHidden, getFalse)

  const count = plates.length
  const next = count > 0 ? (shown + 1) % count : 0
  const active =
    count > 1 &&
    hydrated &&
    !paused &&
    !hovered &&
    !focused &&
    !tabHidden &&
    inView &&
    !reducedMotion

  useEffect(() => {
    const node = stage.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry) setInView(entry.isIntersecting)
      },
      { threshold: 0.1 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (leaving === null) return
    const id = setTimeout(() => setLeaving(null), TRANSITION_MS + 40)
    return () => clearTimeout(id)
  }, [leaving])

  useEffect(() => {
    if (!active) return
    const target = (shown + 1) % count
    const warmId = setTimeout(() => {
      if (!loaded.current.has(target)) setWarming(target)
    }, ADVANCE_MS - WARM_BEFORE_MS)
    const advanceId = setTimeout(() => {
      if (loaded.current.has(target)) {
        setLeaving(shown)
        setShown(target)
        setWarming(null)
      } else {
        pending.current = true
        setWarming(target)
      }
    }, ADVANCE_MS)
    return () => {
      pending.current = false
      clearTimeout(warmId)
      clearTimeout(advanceId)
    }
  }, [active, shown, count, retry])

  const onScreen = plates[shown]
  if (!onScreen) return null

  return (
    <figure
      ref={stage}
      className={join(styles.viewer, className)}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setHovered(true)
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') setHovered(false)
      }}
    >
      <div className={styles.medallion}>
        <div className={styles.viewport}>
          {plates.map(({ id, src, width, height, alt }, index) => {
            const isCurrent = index === shown
            const isLeaving = index === leaving
            const isWarming = index === warming && !isCurrent && !isLeaving
            if (!isCurrent && !isLeaving && !isWarming) return null
            return (
              <Image
                key={id}
                className={join(
                  styles.plate,
                  isCurrent && styles.current,
                  isCurrent && leaving !== null && styles.entering,
                  isLeaving && styles.leaving,
                )}
                src={src}
                width={width}
                height={height}
                sizes={SIZES}
                alt={isCurrent ? alt : ''}
                // The first Plate is the homepage's one preload, asked for ahead of every other file.
                preload={index === 0}
                loading={index === 0 ? undefined : 'eager'}
                fetchPriority={index === 0 ? 'high' : undefined}
                onLoad={() => {
                  loaded.current.add(index)
                  if (pending.current && active && index === next) {
                    pending.current = false
                    setLeaving(shown)
                    setShown(index)
                    setWarming(null)
                  }
                }}
                // Not on the first Plate: with `onError`, next/image requests a server-sent file again.
                onError={
                  index === 0
                    ? undefined
                    : () => {
                        loaded.current.delete(index)
                        const wasPending = pending.current
                        pending.current = false
                        setWarming((current) => (current === index ? null : current))
                        if (wasPending && index === next) setRetry((n) => n + 1)
                      }
                }
                data-hero-plate
              />
            )
          })}
        </div>
        {ring}
        {onOpen ? (
          // Over the Plate on screen, which it opens. Hidden until the page can open anything.
          <button
            type="button"
            className={styles.open}
            aria-label={`Open whole: ${onScreen.caption ?? onScreen.alt}`}
            aria-haspopup="dialog"
            hidden={!hydrated}
            onClick={(event) => onOpen(shown, event.currentTarget)}
            onPointerEnter={onApproach}
            onFocus={() => {
              setFocused(true)
              onApproach?.()
            }}
            onBlur={() => setFocused(false)}
          />
        ) : null}
      </div>
      {/* Last in the figure, as a figcaption must be. */}
      <figcaption className={styles.caption}>{onScreen.caption}</figcaption>
    </figure>
  )
}
