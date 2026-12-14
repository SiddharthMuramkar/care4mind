'use client'

import { Drawer } from '@base-ui/react/drawer'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { CSSProperties, MouseEvent, ReactNode, RefObject } from 'react'

import { Fleuron } from '@/components/Fleuron'
import { Numeral } from '@/components/Numeral'

import { currentFor, panelOf } from './current'
import { CloseGlyph } from '../glyphs'
import styles from './MenuDrawer.module.css'
import type { SiteNav } from './types'

export interface MenuDrawerProps {
  nav: SiteNav
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The Menu control, where focus goes back to as the Drawer closes. */
  returnFocus: RefObject<HTMLElement | null>
  search?: ReactNode
  login?: ReactNode
  mapNote?: ReactNode
  /** The help line, the sheet's last line. */
  help?: ReactNode
}

/**
 * The Drawer (Base UI): a leaf of paper that slides in from the right with the whole navigation,
 * set like a book's contents: Home first, then Search, the numbered sections and the pages every
 * page's footer lists, so each is two presses from anywhere, and last the help line. It is modal:
 * focus stays inside while it is open and the page behind is hidden from assistive technology.
 * Escape, Close or a swipe to the right puts it away, and following a link closes it as the next
 * page opens.
 */
export function MenuDrawer({
  nav,
  open,
  onOpenChange,
  returnFocus,
  search,
  login,
  mapNote,
  help,
}: MenuDrawerProps) {
  const pathname = usePathname()
  const closeOnLink = (event: MouseEvent) => {
    // A link that leads on; the help line's numbers start a call and leave the Menu open.
    if (event.target instanceof Element && event.target.closest('a[href]:not([href^="tel:"])'))
      onOpenChange(false)
  }
  // The Menu link is display:none from 48rem, where the sections stand in the header, and a
  // hidden link can't take focus.
  const focusOnClose = () => {
    const menu = returnFocus.current
    if (menu?.checkVisibility()) return menu
    const link = menu?.closest('header')?.querySelector('nav a')
    return link instanceof HTMLElement ? link : null
  }

  return (
    <Drawer.Root open={open} onOpenChange={(next) => onOpenChange(next)} swipeDirection="right">
      <Drawer.Portal>
        <Drawer.Backdrop className={styles.backdrop} />
        <Drawer.Viewport className={styles.viewport}>
          <Drawer.Popup className={styles.sheet} data-paper aria-modal finalFocus={focusOnClose}>
            {/* A link click closes the Drawer; a mouse drag selects text here instead of swiping the sheet. */}
            <Drawer.Content className={styles.body} onClick={closeOnLink}>
              <div className={styles.head}>
                <Drawer.Title className={styles.title}>Menu</Drawer.Title>
                <Drawer.Close className={styles.close}>
                  <CloseGlyph className={styles.closeGlyph} />
                  Close
                </Drawer.Close>
              </div>

              <nav aria-label="Main" className={styles.nav}>
                <Link
                  href={nav.home.href}
                  className={styles.sectionLink}
                  aria-current={currentFor(pathname, nav.home.href)}
                >
                  {nav.home.label}
                </Link>
                {search || login ? (
                  <div className={styles.tools}>
                    {search}
                    {login}
                  </div>
                ) : null}
                {nav.start ? (
                  <Link
                    href={nav.start.href}
                    className={styles.sectionLink}
                    aria-current={currentFor(pathname, nav.start.href)}
                  >
                    {nav.start.label}
                  </Link>
                ) : null}
                <ol className={styles.sections}>
                  {nav.sections.map((section, index) => {
                    const panel = panelOf(section.id)
                    return (
                      <li
                        key={section.id}
                        className={styles.section}
                        style={{ '--index': index } as CSSProperties}
                      >
                        <span className={styles.numeral} aria-hidden>
                          <span>{index + 1}</span> <Numeral value={index + 1} />
                        </span>
                        <Link
                          href={section.href}
                          className={styles.sectionLink}
                          aria-current={currentFor(pathname, section.href, section.within)}
                        >
                          {section.label}
                        </Link>
                        {panel === 'concepts' ? (
                          <ConceptsList nav={nav} pathname={pathname} mapNote={mapNote} />
                        ) : null}
                        {panel === 'library' ? <LibraryList nav={nav} pathname={pathname} /> : null}
                      </li>
                    )
                  })}
                </ol>
                {/* The footer's last pages, quieter than the sections. */}
                <ul className={styles.more}>
                  {[nav.privacy, nav.credits, nav.proposals].map((page) =>
                    page ? (
                      <li key={page.href}>
                        <Link
                          href={page.href}
                          className={styles.page}
                          aria-current={currentFor(pathname, page.href)}
                        >
                          <span className={styles.name}>{page.label}</span>
                        </Link>
                      </li>
                    ) : null,
                  )}
                </ul>
              </nav>
              <Fleuron className={styles.fleuron} />
              {help}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

interface ListProps {
  nav: SiteNav
  pathname: string
}

/** Under Concepts: each topic with its hue, a leader and its Concept count, then the A–Z and the map. */
function ConceptsList({ nav, pathname, mapNote }: ListProps & { mapNote?: ReactNode }) {
  const { index, topics, map } = nav.concepts
  return (
    <ul className={styles.pages}>
      {topics.map((topic) => (
        <li key={topic.slug} data-topic={topic.slug}>
          <Link
            href={topic.href}
            className={styles.page}
            aria-current={currentFor(pathname, topic.href)}
          >
            <span className={styles.name}>
              <span className={styles.lozenge} aria-hidden />
              {topic.label}
            </span>
            <span className={styles.leader} aria-hidden />
            <span className={styles.count}>
              {topic.holds.count}
              <span className="sr-only"> {topic.holds.unit}</span>
            </span>
          </Link>
        </li>
      ))}
      <li>
        <Link
          href={index.href}
          className={styles.page}
          aria-current={currentFor(pathname, index.href)}
        >
          <span className={styles.name}>{index.label}</span>
        </Link>
      </li>
      {map ? (
        <li className={styles.proposal}>
          <Link
            href={map.href}
            className={styles.page}
            aria-current={currentFor(pathname, map.href)}
          >
            <span className={styles.name}>{map.label}</span>
          </Link>
          {mapNote}
        </li>
      ) : null}
    </ul>
  )
}

/** Under Library: its five pages, each with a leader to what it holds. */
function LibraryList({ nav, pathname }: ListProps) {
  return (
    <ul className={styles.pages}>
      {nav.library.pages.map((page) => (
        <li key={page.slug}>
          <Link
            href={page.href}
            className={styles.page}
            aria-current={currentFor(pathname, page.href)}
          >
            <span className={styles.name}>{page.label}</span>
            {page.holds ? (
              <>
                <span className={styles.leader} aria-hidden />
                <span className={styles.count}>
                  {page.holds.count}
                  <span className="sr-only"> {page.holds.unit}</span>
                </span>
              </>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  )
}
