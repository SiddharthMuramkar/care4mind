import Image from 'next/image'

import { EMBLEM_BRAND, EMBLEM_MARK, EMBLEM_RING } from '@/art/emblem'

const RECORDS = { brand: EMBLEM_BRAND, ring: EMBLEM_RING, mark: EMBLEM_MARK }

/**
 * The Care4Mind Emblem: `brand` is the coral-rose brain cradling a marigold lotus, `ring` the
 * lotus in its ring of leaves, `mark` the lotus alone. Decorative unless it stands for the
 * organisation by itself. It reads the plain Emblem records rather than the registry, because
 * the error pages are client components. With `firstScreen`, at the head of a page, it loads at
 * once with high priority; with `eager` (such as in the persistent header), it loads eagerly
 * without claiming a high-priority preload slot.
 */
export function Emblem({
  variant,
  size,
  decorative = true,
  firstScreen = false,
  eager = false,
  className,
}: {
  variant: keyof typeof RECORDS
  size: number
  decorative?: boolean
  firstScreen?: boolean
  eager?: boolean
  className?: string
}) {
  const record = RECORDS[variant]
  return (
    <Image
      src={record.src}
      width={size}
      height={Math.round((size * record.height) / record.width)}
      alt={decorative ? '' : record.alt}
      aria-hidden={decorative || undefined}
      loading={firstScreen || eager ? 'eager' : 'lazy'}
      fetchPriority={firstScreen ? 'high' : eager ? 'low' : undefined}
      className={className}
    />
  )
}
