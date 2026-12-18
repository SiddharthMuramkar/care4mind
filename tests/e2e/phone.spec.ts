import type { Locator, Page } from '@playwright/test'

import { hrefFor, references } from '@/content'

import { cutOffOrOverlapping, measureLayout, settle } from './edges'
import { expect, gotoReady, scrollsSideways, test } from './fixtures'
import { LOGGED_IN } from './login'
import { at, MISSING, ROUTES, ROUTES_IN_SCOPE } from './routes'

// Real-device phone verification across portrait and landscape viewports, Chromium and WebKit.
// Checks sideways reflow, header and Menu Drawer containment at raised text sizes, floating
// overlap, first-screen headings and primary call to action, sticky bar height budgets, touch
// target sizes, References length, safe-area insets, orientation persistence, virtual-keyboard
// search visibility, and real touch tap journeys.

/** One Chromium phone project runs the multi-viewport sweeps so CI shards avoid repeating them. */
const SWEEP_PROJECT = 'chromium-phone-pixel-7'

/** A take page is a route only while its Questionnaire preview flag is on in this build. */
const TAKEABLE = ROUTES.some(({ kind }) => kind === 'questionnaire-flow')

/** Login controls exist only while the login switch is on in this build. */
const LOGIN_ON = ROUTES.some(({ path }) => path === hrefFor({ page: 'privacy' }))

const FLOW_PATH = '/questionnaires/karmayoga-scale/take/'
const REFERENCES_PATH = hrefFor({ page: 'references' })
const SEARCH_PATH = hrefFor({ page: 'search' })
const CONCEPTS_PATH = hrefFor({ page: 'concepts' })
const VIKSHEPA_PATH = hrefFor({ kind: 'concept', id: 'vikshepa' })

const EXPECTED_REFERENCES = (await references.list()).length

const TEXT_SCALES = [100, 130, 150, 200] as const

const PORTRAIT_SWEEP_VIEWPORTS = [
  { width: 280, height: 640 },
  { width: 300, height: 640 },
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 664 },
  { width: 412, height: 839 },
  { width: 430, height: 932 },
] as const

const LANDSCAPE_VIEWPORTS = [
  { width: 734, height: 343 },
  { width: 863, height: 360 },
] as const

const ALL_SWEEP_VIEWPORTS = [...PORTRAIT_SWEEP_VIEWPORTS, ...LANDSCAPE_VIEWPORTS] as const

const H1_VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 393, height: 659 },
  { width: 412, height: 839 },
  { width: 734, height: 343 },
  { width: 863, height: 360 },
] as const

const SAMPLE_ROUTES = ROUTES.filter((entry) => entry.sample)

const banner = (page: Page) => page.getByRole('banner')
const menuButton = (page: Page) => banner(page).getByRole('button', { name: 'Menu' })
const menuDialog = (page: Page) => page.getByRole('dialog', { name: 'Menu' })

/** Wait until finite running animations (such as the Drawer slide) have come to rest. */
async function settled(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            document
              .getAnimations()
              .filter(
                (animation) =>
                  (typeof DocumentTimeline === 'undefined' ||
                    animation.timeline instanceof DocumentTimeline) &&
                  animation.playState === 'running' &&
                  Number.isFinite(animation.effect?.getComputedTiming().endTime ?? Infinity),
              ).length,
        ),
      { timeout: 10_000 },
    )
    .toBe(0)
}

/** Set the root font-size percentage (restoring the default at 100%) and let layout settle. */
async function setTextScale(page: Page, pct: number) {
  await page.evaluate((size) => {
    document.documentElement.style.fontSize = size === 100 ? '' : `${size}%`
  }, pct)
  await settle(page)
}

/** Open the phone Menu Drawer and wait for its slide-in animation to finish. */
async function openMenuDrawer(page: Page, via: 'click' | 'tap' = 'click'): Promise<Locator> {
  const trigger = menuButton(page)
  await expect(trigger).toHaveAttribute('aria-expanded', 'false', { timeout: 10_000 })
  if (via === 'tap') await trigger.tap()
  else await trigger.click()
  const drawer = menuDialog(page)
  await expect(drawer).toBeVisible()
  await settled(page)
  return drawer
}

/** Close an open Menu Drawer and wait for it to leave the screen. */
async function closeMenuDrawer(page: Page, via: 'click' | 'tap' = 'click') {
  const drawer = menuDialog(page)
  const close = drawer.getByRole('button', { name: 'Close' })
  if (via === 'tap') await close.tap()
  else await close.click()
  await expect(drawer).toBeHidden()
  await settled(page)
}

/** Header layout issues: clipping, word overlap, horizontal overflow, or overlapping controls. */
async function headerTrouble(page: Page): Promise<string[]> {
  const layoutIssues = cutOffOrOverlapping(await measureLayout(page, 'header'))
  const controlIssues = await page.evaluate(() => {
    const header = document.querySelector('header')
    if (!header) return ['missing <header>']
    const findings: string[] = []
    if (header.scrollWidth > header.clientWidth + 1) {
      findings.push(
        `<header> overflows horizontally (${header.scrollWidth} px inside ${header.clientWidth} px)`,
      )
    }
    const hBox = header.getBoundingClientRect()
    const describe = (el: Element) => {
      const label = (el.getAttribute('aria-label') ?? el.textContent ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 30)
      return `<${el.localName}${el.classList[0] ? `.${el.classList[0]}` : ''}>${label ? ` “${label}”` : ''}`
    }
    const controls = [...header.querySelectorAll('a[href], button')].filter((el) => {
      if (el.closest('.sr-only')) return false
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
      const box = el.getBoundingClientRect()
      return box.width > 1 && box.height > 1
    })
    const boxes = controls.map((el) => ({
      el,
      name: describe(el),
      box: el.getBoundingClientRect(),
    }))
    for (const { name, box } of boxes) {
      if (box.left < hBox.left - 0.5 || box.right > hBox.right + 0.5) {
        findings.push(
          `${name} overflows header horizontally (${box.left.toFixed(1)}–${box.right.toFixed(1)} outside ${hBox.left.toFixed(1)}–${hBox.right.toFixed(1)})`,
        )
      }
      if (box.top < hBox.top - 1 || box.bottom > hBox.bottom + 1) {
        findings.push(
          `${name} overflows header vertically (${box.top.toFixed(1)}–${box.bottom.toFixed(1)} outside ${hBox.top.toFixed(1)}–${hBox.bottom.toFixed(1)})`,
        )
      }
    }
    for (let i = 0; i < boxes.length; i += 1) {
      const a = boxes[i]
      if (!a) continue
      for (let j = i + 1; j < boxes.length; j += 1) {
        const b = boxes[j]
        if (!b || a.el.contains(b.el) || b.el.contains(a.el)) continue
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left)
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)
        if (across > 1 && down > 1) {
          findings.push(`${a.name} overlaps ${b.name} (${across.toFixed(1)}x${down.toFixed(1)} px)`)
        }
      }
    }
    return findings
  })
  return [...new Set([...layoutIssues, ...controlIssues])]
}

/** Menu Drawer layout issues: clipping, word or control overlap, or content reaching past its padding. */
async function drawerTrouble(page: Page): Promise<string[]> {
  const layoutIssues = cutOffOrOverlapping(await measureLayout(page, '[role="dialog"]'))
  const boxIssues = await page.evaluate(() => {
    const sheet = document.querySelector('[role="dialog"]')
    if (!sheet) return ['missing Menu dialog']
    const findings: string[] = []
    const screen = document.documentElement.clientWidth
    const sheetBox = sheet.getBoundingClientRect()
    if (sheetBox.left < -0.5 || sheetBox.right > screen + 0.5) {
      findings.push(
        `Drawer overflows viewport (${sheetBox.left.toFixed(1)}–${sheetBox.right.toFixed(1)} outside 0–${screen})`,
      )
    }
    if (sheet.scrollWidth > sheet.clientWidth + 1) {
      findings.push(
        `Drawer scrolls horizontally (${sheet.scrollWidth} px inside ${sheet.clientWidth} px)`,
      )
    }
    const content = sheet.firstElementChild ?? sheet
    const contentBox = content.getBoundingClientRect()
    const contentStyle = getComputedStyle(content)
    const innerLeft = contentBox.left + (parseFloat(contentStyle.paddingLeft) || 0)
    const innerRight = contentBox.right - (parseFloat(contentStyle.paddingRight) || 0)
    const describe = (el: Element) => {
      const label = (el.getAttribute('aria-label') ?? el.textContent ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 30)
      return `<${el.localName}${el.classList[0] ? `.${el.classList[0]}` : ''}>${label ? ` “${label}”` : ''}`
    }
    const seen = (el: Element) =>
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      !el.closest('.sr-only, details:not([open]) > :not(summary)')

    const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement
      const text = node.textContent ?? ''
      if (!parent || !/\S/.test(text) || !seen(parent) || parent.closest('svg')) continue
      for (const match of text.matchAll(/\S+/g)) {
        const range = document.createRange()
        range.setStart(node, match.index ?? 0)
        range.setEnd(node, (match.index ?? 0) + match[0].length)
        for (const box of range.getClientRects()) {
          if (box.width < 0.5 || box.height < 0.5) continue
          if (box.left < innerLeft - 0.5 || box.right > innerRight + 0.5) {
            findings.push(
              `“${match[0].slice(0, 30)}” in ${describe(parent)} reaches past Drawer padding (${box.left.toFixed(1)}–${box.right.toFixed(1)} outside ${innerLeft.toFixed(1)}–${innerRight.toFixed(1)})`,
            )
          }
        }
      }
    }

    const controls = [...sheet.querySelectorAll('a[href], button')].filter((el) => {
      if (!seen(el)) return false
      const box = el.getBoundingClientRect()
      return box.width > 1 && box.height > 1
    })
    const controlBoxes = controls.map((el) => ({
      el,
      name: describe(el),
      box: el.getBoundingClientRect(),
    }))
    for (const { name, box } of controlBoxes) {
      if (box.left < innerLeft - 0.5 || box.right > innerRight + 0.5) {
        findings.push(
          `${name} reaches past Drawer padding (${box.left.toFixed(1)}–${box.right.toFixed(1)} outside ${innerLeft.toFixed(1)}–${innerRight.toFixed(1)})`,
        )
      }
    }
    for (let i = 0; i < controlBoxes.length; i += 1) {
      const a = controlBoxes[i]
      if (!a) continue
      for (let j = i + 1; j < controlBoxes.length; j += 1) {
        const b = controlBoxes[j]
        if (!b || a.el.contains(b.el) || b.el.contains(a.el)) continue
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left)
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)
        if (across > 1 && down > 1) {
          findings.push(`${a.name} overlaps ${b.name} (${across.toFixed(1)}x${down.toFixed(1)} px)`)
        }
      }
    }
    return findings
  })
  return [...new Set([...layoutIssues, ...boxIssues])].slice(0, 15)
}

/**
 * Scroll down in one-third viewport height steps and return any stop where a visible fixed-position
 * element that receives pointer events overlaps a visible interactive control inside `<main>`.
 */
async function floatingOverlaps(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const nextTwoFrames = () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    const describe = (el: Element) => {
      const id = el.id ? `#${el.id}` : ''
      const kind = el.classList[0] ? `.${el.classList[0]}` : ''
      const label = (el.getAttribute('aria-label') ?? el.textContent ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 40)
      return `<${el.localName}${id}${kind}>${label ? ` “${label}”` : ''}`
    }
    const controlSelector =
      'a, button, input, select, textarea, summary, label, [role="button"], [tabindex]:not([tabindex="-1"])'
    const step = Math.max(1, Math.floor(window.innerHeight / 3))
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    const stops: number[] = []
    for (let y = 0; y < maxScroll; y += step) stops.push(y)
    if (stops.at(-1) !== maxScroll) stops.push(maxScroll)

    const findings: string[] = []
    const seenPairs = new Set<string>()

    for (const y of stops) {
      window.scrollTo({ top: y, behavior: 'instant' })
      await nextTwoFrames()
      const vw = window.innerWidth
      const vh = window.innerHeight

      const floating: { el: Element; box: DOMRect; name: string }[] = []
      for (const el of document.body.querySelectorAll('*')) {
        const style = getComputedStyle(el)
        if (style.position !== 'fixed') continue
        if (style.pointerEvents === 'none') continue
        if (style.display === 'none' || style.visibility === 'hidden') continue
        if (parseFloat(style.opacity) <= 0 && !el.hasAttribute('data-shown')) continue
        const box = el.getBoundingClientRect()
        if (box.width <= 1 || box.height <= 1) continue
        if (box.bottom <= 0 || box.top >= vh || box.right <= 0 || box.left >= vw) continue
        floating.push({ el, box, name: describe(el) })
      }
      if (floating.length === 0) continue

      const main = document.querySelector('main')
      if (!main) continue
      for (const control of main.querySelectorAll(controlSelector)) {
        if (control.closest('.sr-only, details:not([open]) > :not(summary)')) continue
        const checkOpacity = control.localName !== 'input'
        if (!control.checkVisibility({ opacityProperty: checkOpacity, visibilityProperty: true })) {
          continue
        }
        const box = control.getBoundingClientRect()
        if (box.width <= 1 || box.height <= 1) continue
        if (box.bottom <= 0 || box.top >= vh || box.right <= 0 || box.left >= vw) continue
        for (const fl of floating) {
          if (fl.el.contains(control) || control.contains(fl.el)) continue
          const across = Math.min(fl.box.right, box.right) - Math.max(fl.box.left, box.left)
          const down = Math.min(fl.box.bottom, box.bottom) - Math.max(fl.box.top, box.top)
          if (across > 1 && down > 1) {
            const controlName = describe(control)
            const key = `${fl.name}|${controlName}`
            if (!seenPairs.has(key)) {
              seenPairs.add(key)
              findings.push(
                `scrollY=${Math.round(window.scrollY)}: floating ${fl.name} overlaps ${controlName} (${across.toFixed(1)}x${down.toFixed(1)} px)`,
              )
            }
          }
        }
      }
      if (findings.length >= 15) break
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
    return findings
  })
}

/** Verify `<h1>` lies completely inside the current viewport, returning an error message if not. */
async function h1ViewportTrouble(page: Page, path: string): Promise<string | null> {
  return page.evaluate((routePath) => {
    const h1 = document.querySelector('h1')
    const vw = window.innerWidth
    const vh = window.innerHeight
    if (!h1) return `${routePath} at ${vw}x${vh}: missing <h1>`
    const box = h1.getBoundingClientRect()
    const text = (h1.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50)
    const fits =
      box.width > 0 &&
      box.height > 0 &&
      box.top >= -0.5 &&
      box.bottom <= vh + 0.5 &&
      box.left >= -0.5 &&
      box.right <= vw + 0.5
    if (fits) return null
    return `${routePath} at ${vw}x${vh}: h1 “${text}” bounds top=${box.top.toFixed(1)}, bottom=${box.bottom.toFixed(1)} (viewport height ${vh}), left=${box.left.toFixed(1)}, right=${box.right.toFixed(1)} (viewport width ${vw})`
  }, path)
}

/** Measure total vertical screen space occupied by visible sticky or fixed top bars. */
async function measureStuckTopBars(page: Page): Promise<{
  occupiedPx: number
  viewportHeight: number
  percent: number
  bars: string[]
}> {
  return page.evaluate(() => {
    const vh = window.innerHeight
    const stuck: { bottom: number; label: string }[] = []
    for (const el of document.body.querySelectorAll('*')) {
      const style = getComputedStyle(el)
      if (style.position !== 'sticky' && style.position !== 'fixed') continue
      if (style.pointerEvents === 'none') continue
      if (style.top === 'auto') continue
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      const box = el.getBoundingClientRect()
      if (box.width <= 1 || box.height <= 1) continue
      if (box.bottom <= 0 || box.top < -1 || box.top >= vh * 0.5 || box.height >= vh * 0.8) {
        continue
      }
      if (style.position === 'sticky') {
        const threshold = parseFloat(style.top) || 0
        if (box.top > threshold + 4) continue
      }
      const kind = el.classList[0] ? `.${el.classList[0]}` : ''
      stuck.push({
        bottom: box.bottom,
        label: `<${el.localName}${kind}> (${box.top.toFixed(1)}–${box.bottom.toFixed(1)} px)`,
      })
    }
    const occupiedPx = stuck.reduce((max, bar) => Math.max(max, bar.bottom), 0)
    return {
      occupiedPx,
      viewportHeight: vh,
      percent: vh > 0 ? (occupiedPx / vh) * 100 : 0,
      bars: stuck.map((bar) => bar.label),
    }
  })
}

/**
 * Find every visible interactive control smaller than 44x44 CSS px (with 0.5 px rounding slack),
 * excluding inline links embedded inside running sentence text.
 */
async function smallTouchTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const MIN = 43.5
    const selector = 'button, [role="button"], input:not([type="hidden"]), select, summary, a'
    const describe = (el: Element) => {
      const id = el.id ? `#${el.id}` : ''
      const kind = el.classList[0] ? `.${el.classList[0]}` : ''
      const label = (el.getAttribute('aria-label') ?? el.textContent ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 35)
      return `<${el.localName}${id}${kind}>${label ? ` “${label}”` : ''}`
    }
    const isInlineSentenceLink = (el: Element): boolean => {
      if (el.localName !== 'a') return false
      if (getComputedStyle(el).display !== 'inline') return false
      // A table's caption or a heading is a sentence too: a citation in it is a link in running text.
      const container = el.closest('p, li, td, blockquote, caption, h1, h2, h3, h4, h5, h6')
      if (!container) return false
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
      let nonLinkText = ''
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement
        if (!parent) continue
        if (parent.closest('a, button, [role="button"], .sr-only, [aria-hidden="true"]')) continue
        if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
        nonLinkText += ` ${node.textContent ?? ''}`
      }
      return /\p{L}{2,}/u.test(nonLinkText)
    }
    const hitArea = (el: Element): { passes: boolean; width: number; height: number } => {
      const box = el.getBoundingClientRect()
      if (box.width >= MIN && box.height >= MIN) {
        return { passes: true, width: box.width, height: box.height }
      }
      let bestW = box.width
      let bestH = box.height
      // Stretched-link cards and expanded tap targets use an absolutely positioned ::before/::after.
      for (const pseudo of ['::before', '::after'] as const) {
        const ps = getComputedStyle(el, pseudo)
        if (ps.content === 'none' || ps.position !== 'absolute' || ps.pointerEvents === 'none') {
          continue
        }
        const pw = parseFloat(ps.width) || 0
        const ph = parseFloat(ps.height) || 0
        if (pw >= MIN && ph >= MIN) {
          return { passes: true, width: pw, height: ph }
        }
        if (pw * ph > bestW * bestH) {
          bestW = pw
          bestH = ph
        }
      }
      return { passes: false, width: bestW, height: bestH }
    }

    const failures: string[] = []
    for (const el of document.querySelectorAll(selector)) {
      if (el.closest('.sr-only, details:not([open]) > :not(summary)')) continue
      const checkOpacity = el.localName !== 'input'
      if (!el.checkVisibility({ opacityProperty: checkOpacity, visibilityProperty: true })) continue
      const box = el.getBoundingClientRect()
      if (box.width <= 1 || box.height <= 1) continue
      if (isInlineSentenceLink(el)) continue
      const area = hitArea(el)
      if (!area.passes) {
        failures.push(`${describe(el)} (${area.width.toFixed(1)}x${area.height.toFixed(1)} px)`)
      }
    }
    return [...new Set(failures)].slice(0, 20)
  })
}

/** Check visible text nodes and interactive controls against notch and home-bar safe-area insets. */
async function safeAreaTrouble(
  page: Page,
  insets: { top: number; bottom: number; left: number; right: number },
  zone: 'top' | 'bottom' | 'drawer',
): Promise<string[]> {
  return page.evaluate(
    ({ insets: safe, zone: checkZone }) => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const SLACK = 0.5
      const describe = (el: Element) => {
        const kind = el.classList[0] ? `.${el.classList[0]}` : ''
        const label = (el.getAttribute('aria-label') ?? el.textContent ?? '')
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 30)
        return `<${el.localName}${kind}>${label ? ` “${label}”` : ''}`
      }
      // Visually hidden text, as Base UI's progress bar carries for screen readers, shows nothing.
      const clippedAway = (el: Element) => getComputedStyle(el).clipPath === 'inset(50%)'
      const seen = (el: Element) =>
        el.checkVisibility({
          opacityProperty: el.localName !== 'input',
          visibilityProperty: true,
        }) &&
        !el.closest('.sr-only, details:not([open]) > :not(summary)') &&
        !clippedAway(el)

      const clipBox = (el: Element, raw: DOMRect) => {
        let { left, right, top, bottom } = raw
        let parent = el.parentElement
        while (parent && parent !== document.body && parent !== document.documentElement) {
          const style = getComputedStyle(parent)
          if (style.display !== 'inline' && style.display !== 'contents') {
            const clipX = style.overflowX !== 'visible'
            const clipY = style.overflowY !== 'visible'
            if (clipX || clipY) {
              const pBox = parent.getBoundingClientRect()
              if (clipX) {
                left = Math.max(left, pBox.left + parent.clientLeft)
                right = Math.min(right, pBox.left + parent.clientLeft + parent.clientWidth)
              }
              if (clipY) {
                top = Math.max(top, pBox.top + parent.clientTop)
                bottom = Math.min(bottom, pBox.top + parent.clientTop + parent.clientHeight)
              }
            }
          }
          parent = parent.parentElement
        }
        return { left, right, top, bottom, shows: right - left > SLACK && bottom - top > SLACK }
      }

      const findings: string[] = []
      const checkRect = (
        name: string,
        view: { left: number; right: number; top: number; bottom: number; shows: boolean },
        edges: { top: boolean; bottom: boolean; left: boolean; right: boolean },
      ) => {
        if (!view.shows) return
        if (view.bottom <= 0 || view.top >= vh || view.right <= 0 || view.left >= vw) return
        if (edges.top && safe.top > 0 && view.top < safe.top - SLACK) {
          findings.push(`${name} enters top inset (${view.top.toFixed(1)} < ${safe.top})`)
        }
        if (edges.bottom && safe.bottom > 0 && view.bottom > vh - safe.bottom + SLACK) {
          findings.push(
            `${name} enters bottom inset (${view.bottom.toFixed(1)} > ${(vh - safe.bottom).toFixed(1)})`,
          )
        }
        if (edges.left && safe.left > 0 && view.left < safe.left - SLACK) {
          findings.push(`${name} enters left inset (${view.left.toFixed(1)} < ${safe.left})`)
        }
        if (edges.right && safe.right > 0 && view.right > vw - safe.right + SLACK) {
          findings.push(
            `${name} enters right inset (${view.right.toFixed(1)} > ${(vw - safe.right).toFixed(1)})`,
          )
        }
      }

      const scanRoot = (
        root: Element,
        edges: { top: boolean; bottom: boolean; left: boolean; right: boolean },
      ) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement
          const text = node.textContent ?? ''
          if (!parent || !/\S/.test(text) || !seen(parent) || parent.closest('svg')) continue
          for (const match of text.matchAll(/\S+/g)) {
            const range = document.createRange()
            range.setStart(node, match.index ?? 0)
            range.setEnd(node, (match.index ?? 0) + match[0].length)
            for (const box of range.getClientRects()) {
              if (box.width < 0.5 || box.height < 0.5) continue
              checkRect(
                `“${match[0].slice(0, 25)}” in ${describe(parent)}`,
                clipBox(parent, box),
                edges,
              )
            }
          }
        }
        for (const control of root.querySelectorAll(
          'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [tabindex]:not([tabindex="-1"])',
        )) {
          if (!seen(control)) continue
          const box = control.getBoundingClientRect()
          if (box.width <= 1 || box.height <= 1) continue
          checkRect(describe(control), clipBox(control, box), edges)
        }
      }

      if (checkZone === 'top') {
        for (const root of document.querySelectorAll('header, main, footer')) {
          scanRoot(root, { top: true, bottom: false, left: true, right: true })
        }
      } else if (checkZone === 'bottom') {
        for (const root of document.querySelectorAll('main, footer')) {
          scanRoot(root, { top: false, bottom: true, left: true, right: true })
        }
        for (const el of document.body.querySelectorAll('*')) {
          const style = getComputedStyle(el)
          if (style.position !== 'fixed' || style.pointerEvents === 'none') continue
          if (style.display === 'none' || style.visibility === 'hidden') continue
          if (parseFloat(style.opacity) <= 0 && !el.hasAttribute('data-shown')) continue
          const box = el.getBoundingClientRect()
          if (box.width <= 1 || box.height <= 1) continue
          checkRect(
            `fixed ${describe(el)}`,
            { left: box.left, right: box.right, top: box.top, bottom: box.bottom, shows: true },
            { top: true, bottom: true, left: true, right: true },
          )
        }
      } else {
        const sheet = document.querySelector('[role="dialog"]')
        if (!sheet) return ['missing Menu dialog']
        scanRoot(sheet, { top: true, bottom: false, left: true, right: true })
        sheet.scrollTop = sheet.scrollHeight
        scanRoot(sheet, { top: false, bottom: true, left: true, right: true })
        sheet.scrollTop = 0
      }

      return [...new Set(findings)].slice(0, 15)
    },
    { insets, zone },
  )
}

/** Advance from Basic details to Part 1 on the KarmaYoga Scale take page. */
async function advanceToPart1(page: Page, via: 'click' | 'tap' = 'click') {
  const button = page.getByRole('button', { name: 'Continue to Part 1' })
  await expect(button).toBeVisible()
  if (via === 'tap') await button.tap()
  else await button.click()
  await expect(
    page.getByRole('heading', { level: 2, name: 'Everyday Experience - 1' }),
  ).toBeVisible()
}

// ---------------------------------------------------------------------------
// Native device viewport checks across every route (runs on every phone project)
// ---------------------------------------------------------------------------

const NATIVE_PAGES: readonly { path: string; status: number }[] = [
  ...ROUTES_IN_SCOPE.map(({ path }) => ({ path, status: 200 })),
  { path: MISSING, status: 404 },
]

for (const entry of NATIVE_PAGES) {
  test(`${entry.path} fits native phone screen, keeps h1 on first screen, meets touch target size, scales text, and clears floating controls`, async ({
    page,
  }) => {
    if (entry.path === REFERENCES_PATH) test.setTimeout(60_000)
    const where = at(page, entry.path)
    const response = await gotoReady(page, entry.path)
    expect.soft(response?.status(), `${where}: status`).toBe(entry.status)
    await page.evaluate(() => document.fonts.ready)
    await settle(page)

    // First-screen h1 visibility at 100% text size.
    expect
      .soft(await h1ViewportTrouble(page, entry.path), `${where}: h1 on first screen`)
      .toBeNull()

    // Non-inline interactive touch targets >= 44x44 CSS px.
    expect.soft(await smallTouchTargets(page), `${where}: touch targets >= 44x44`).toEqual([])

    // Sideways reflow and header containment at 100%, 130%, 150%, and 200% root text size.
    for (const pct of TEXT_SCALES) {
      await setTextScale(page, pct)
      expect
        .soft(await scrollsSideways(page), `${where} at ${pct}% text: no sideways scroll`)
        .toEqual([])
      expect
        .soft(await headerTrouble(page), `${where} at ${pct}% text: header containment`)
        .toEqual([])
    }
    await setTextScale(page, 100)

    // No visible fixed element with pointer events covers interactive controls while scrolling.
    expect
      .soft(await floatingOverlaps(page), `${where}: no controls covered by floating elements`)
      .toEqual([])

    // On the questionnaire take page, also verify Part 1 where multiple statements trigger Back to top.
    if (entry.path === FLOW_PATH) {
      await advanceToPart1(page)
      expect
        .soft(await smallTouchTargets(page), `${where} Part 1: touch targets >= 44x44`)
        .toEqual([])
      expect
        .soft(
          await floatingOverlaps(page),
          `${where} Part 1: no controls covered by floating elements`,
        )
        .toEqual([])
    }
  })
}

test(
  'Menu Drawer contains every item cleanly at 100%–200% text size while logged out',
  { tag: '@phone-drawer' },
  async ({ page }) => {
    test.skip(
      (page.viewportSize()?.width ?? 0) >= 768,
      'Menu Drawer is only used below the 48rem tablet breakpoint',
    )
    await gotoReady(page, '/')
    await page.evaluate(() => document.fonts.ready)
    await openMenuDrawer(page)
    for (const pct of TEXT_SCALES) {
      await setTextScale(page, pct)
      expect
        .soft(await drawerTrouble(page), `logged-out Drawer at ${at(page, '/')} and ${pct}% text`)
        .toEqual([])
    }
    await setTextScale(page, 100)
    await closeMenuDrawer(page)
  },
)

test.describe('logged-in phone header, reflow, and Drawer containment', () => {
  test.use({ storageState: LOGGED_IN })

  const LOGGED_IN_PATHS = [
    '/',
    VIKSHEPA_PATH,
    REFERENCES_PATH,
    ...(TAKEABLE ? [FLOW_PATH] : []),
  ] as const

  for (const path of LOGGED_IN_PATHS) {
    test(`${path} fits native phone screen and header at 100%–200% text size while logged in`, async ({
      page,
    }) => {
      test.skip(!LOGIN_ON, 'login is switched off in this build')
      const where = at(page, path)
      await gotoReady(page, path)
      await page.evaluate(() => document.fonts.ready)
      await expect(banner(page).locator('button', { hasText: 'Log out' })).toHaveCount(1)
      for (const pct of TEXT_SCALES) {
        await setTextScale(page, pct)
        expect
          .soft(await scrollsSideways(page), `${where} logged in at ${pct}%: no sideways scroll`)
          .toEqual([])
        expect
          .soft(await headerTrouble(page), `${where} logged in at ${pct}%: header containment`)
          .toEqual([])
      }
    })
  }

  test(
    'Menu Drawer contains every item cleanly at 100%–200% text size while logged in',
    { tag: '@phone-drawer' },
    async ({ page }) => {
      test.skip(!LOGIN_ON, 'login is switched off in this build')
      test.skip(
        (page.viewportSize()?.width ?? 0) >= 768,
        'Menu Drawer is only used below the 48rem tablet breakpoint',
      )
      await gotoReady(page, '/')
      await page.evaluate(() => document.fonts.ready)
      const drawer = await openMenuDrawer(page)
      await expect(drawer.getByRole('button', { name: 'Log out' })).toBeVisible()
      for (const pct of TEXT_SCALES) {
        await setTextScale(page, pct)
        expect
          .soft(await drawerTrouble(page), `logged-in Drawer at ${at(page, '/')} and ${pct}% text`)
          .toEqual([])
      }
      await setTextScale(page, 100)
      await closeMenuDrawer(page)
    },
  )
})

// ---------------------------------------------------------------------------
// Multi-viewport portrait (280–430 px) and landscape (734x343, 863x360) sweeps
// ---------------------------------------------------------------------------

test.describe('portrait and landscape width sweep', { tag: '@phone-sweep' }, () => {
  for (const route of SAMPLE_ROUTES.filter(({ kind }) => kind !== 'questionnaire-flow')) {
    test(`${route.path} fits 280–430 px portrait and both landscape profiles at 100%–200% text size`, async ({
      page,
    }, testInfo) => {
      test.skip(
        testInfo.project.name !== SWEEP_PROJECT,
        'width sweep runs once on the designated Chromium phone project',
      )
      // The longest page, laid out again at each of 36 widths and text sizes.
      if (route.path === REFERENCES_PATH) test.setTimeout(120_000)
      await gotoReady(page, route.path)
      await page.evaluate(() => document.fonts.ready)
      for (const viewport of ALL_SWEEP_VIEWPORTS) {
        await page.setViewportSize(viewport)
        for (const pct of TEXT_SCALES) {
          await setTextScale(page, pct)
          const where = `${route.path} at ${viewport.width}x${viewport.height} (${pct}%)`
          expect.soft(await scrollsSideways(page), `${where}: no sideways scroll`).toEqual([])
          expect.soft(await headerTrouble(page), `${where}: header containment`).toEqual([])
        }
        await setTextScale(page, 100)
      }
    })
  }

  test('logged-out Menu Drawer fits every portrait width from 280 to 430 px and 734x343 landscape at 100%–200% text size', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== SWEEP_PROJECT,
      'width sweep runs once on the designated Chromium phone project',
    )
    await gotoReady(page, '/')
    await page.evaluate(() => document.fonts.ready)
    const drawerViewports = [...PORTRAIT_SWEEP_VIEWPORTS, { width: 734, height: 343 }]
    for (const viewport of drawerViewports) {
      await page.setViewportSize(viewport)
      await settle(page)
      await openMenuDrawer(page)
      for (const pct of TEXT_SCALES) {
        await setTextScale(page, pct)
        expect
          .soft(
            await drawerTrouble(page),
            `logged-out Drawer at ${viewport.width}x${viewport.height} (${pct}%)`,
          )
          .toEqual([])
      }
      await setTextScale(page, 100)
      await closeMenuDrawer(page)
    }
  })
})

test.describe('logged-in portrait and landscape width sweep', { tag: '@phone-sweep' }, () => {
  test.use({ storageState: LOGGED_IN })

  const LOGGED_IN_SWEEP_PATHS = [
    '/',
    VIKSHEPA_PATH,
    REFERENCES_PATH,
    ...(TAKEABLE ? [FLOW_PATH] : []),
  ] as const

  for (const path of LOGGED_IN_SWEEP_PATHS) {
    test(`${path} fits 280–430 px portrait and both landscape profiles at 100%–200% text size while logged in`, async ({
      page,
    }, testInfo) => {
      test.skip(!LOGIN_ON, 'login is switched off in this build')
      test.skip(
        testInfo.project.name !== SWEEP_PROJECT,
        'width sweep runs once on the designated Chromium phone project',
      )
      await gotoReady(page, path)
      await page.evaluate(() => document.fonts.ready)
      await expect(banner(page).locator('button', { hasText: 'Log out' })).toHaveCount(1)
      for (const viewport of ALL_SWEEP_VIEWPORTS) {
        await page.setViewportSize(viewport)
        for (const pct of TEXT_SCALES) {
          await setTextScale(page, pct)
          const where = `${path} logged in at ${viewport.width}x${viewport.height} (${pct}%)`
          expect.soft(await scrollsSideways(page), `${where}: no sideways scroll`).toEqual([])
          expect.soft(await headerTrouble(page), `${where}: header containment`).toEqual([])
        }
        await setTextScale(page, 100)
      }
    })
  }

  test('logged-in Menu Drawer fits every portrait width from 280 to 430 px and 734x343 landscape at 100%–200% text size', async ({
    page,
  }, testInfo) => {
    test.skip(!LOGIN_ON, 'login is switched off in this build')
    test.skip(
      testInfo.project.name !== SWEEP_PROJECT,
      'width sweep runs once on the designated Chromium phone project',
    )
    await gotoReady(page, '/')
    await page.evaluate(() => document.fonts.ready)
    const drawerViewports = [...PORTRAIT_SWEEP_VIEWPORTS, { width: 734, height: 343 }]
    for (const viewport of drawerViewports) {
      await page.setViewportSize(viewport)
      await settle(page)
      await openMenuDrawer(page)
      for (const pct of TEXT_SCALES) {
        await setTextScale(page, pct)
        expect
          .soft(
            await drawerTrouble(page),
            `logged-in Drawer at ${viewport.width}x${viewport.height} (${pct}%)`,
          )
          .toEqual([])
      }
      await setTextScale(page, 100)
      await closeMenuDrawer(page)
    }
  })
})

// ---------------------------------------------------------------------------
// First-screen heading matrix across every route in scope + 404
// ---------------------------------------------------------------------------

for (const entry of NATIVE_PAGES) {
  test(
    `${entry.path} keeps h1 completely on the first screen across portrait and landscape phone viewports`,
    { tag: '@phone-sweep' },
    async ({ page }, testInfo) => {
      test.skip(
        testInfo.project.name !== SWEEP_PROJECT,
        'six-viewport h1 matrix runs once on the designated Chromium phone project',
      )
      await gotoReady(page, entry.path)
      await page.evaluate(() => document.fonts.ready)
      for (const viewport of H1_VIEWPORTS) {
        await page.setViewportSize(viewport)
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
        await settle(page)
        expect
          .soft(
            await h1ViewportTrouble(page, entry.path),
            `${entry.path} at ${viewport.width}x${viewport.height}`,
          )
          .toBeNull()
      }
    },
  )
}

// ---------------------------------------------------------------------------
// Homepage primary CTA on first screen
// ---------------------------------------------------------------------------

test(
  'homepage primary call to action sits fully on the first screen at 393x659 and 412x839',
  { tag: '@phone-featured' },
  async ({ page }, testInfo) => {
    const runNativeWebKit = testInfo.project.name === 'webkit-iphone-15'
    test.skip(
      testInfo.project.name !== SWEEP_PROJECT && !runNativeWebKit,
      'checked at 393x659 and 412x839 on Chromium Pixel 7 and natively on WebKit iPhone 15',
    )
    const viewports = runNativeWebKit
      ? [{ width: 393, height: 659 }]
      : [
          { width: 393, height: 659 },
          { width: 412, height: 839 },
        ]
    await gotoReady(page, '/')
    await page.evaluate(() => document.fonts.ready)
    const hero = page.getByRole('region').filter({ has: page.getByRole('heading', { level: 1 }) })
    const primaryCta = hero.locator('a[data-ink]').first()

    for (const viewport of viewports) {
      await page.setViewportSize(viewport)
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      await settle(page)
      await expect(primaryCta).toBeVisible()
      const box = await primaryCta.boundingBox()
      expect(box, `primary CTA bounding box at ${viewport.width}x${viewport.height}`).not.toBeNull()
      const top = box?.y ?? -1
      const bottom = (box?.y ?? 0) + (box?.height ?? 0)
      const left = box?.x ?? -1
      const right = (box?.x ?? 0) + (box?.width ?? 0)
      expect
        .soft(
          top,
          `homepage primary CTA top (${top.toFixed(1)}) >= 0 at ${viewport.width}x${viewport.height}`,
        )
        .toBeGreaterThanOrEqual(-0.5)
      expect
        .soft(
          bottom,
          `homepage primary CTA bottom (${bottom.toFixed(1)} px) <= viewport height (${viewport.height} px) at ${viewport.width}x${viewport.height}`,
        )
        .toBeLessThanOrEqual(viewport.height + 0.5)
      expect
        .soft(
          left,
          `homepage primary CTA left (${left.toFixed(1)}) >= 0 at ${viewport.width}x${viewport.height}`,
        )
        .toBeGreaterThanOrEqual(-0.5)
      expect
        .soft(
          right,
          `homepage primary CTA right (${right.toFixed(1)}) <= viewport width (${viewport.width}) at ${viewport.width}x${viewport.height}`,
        )
        .toBeLessThanOrEqual(viewport.width + 0.5)
    }
  },
)

// ---------------------------------------------------------------------------
// Stuck bars height budget on questionnaire flow and References
// ---------------------------------------------------------------------------

test.describe('stuck top bars height budget', { tag: '@phone-sticky-budget' }, () => {
  test.use({ storageState: LOGGED_IN })

  const BUDGETS = [
    { width: 390, height: 664, maxPercent: 18 },
    { width: 734, height: 343, maxPercent: 20 },
    { width: 863, height: 360, maxPercent: 20 },
  ] as const

  test('stuck bars stay within 18% portrait and 20% landscape height budget on questionnaire flow', async ({
    page,
  }, testInfo) => {
    test.skip(!TAKEABLE, 'questionnaire flow is switched off in this build')
    const isWebKitPhone =
      testInfo.project.name === 'webkit-iphone-15' ||
      testInfo.project.name === 'webkit-iphone-15-landscape'
    test.skip(
      testInfo.project.name !== SWEEP_PROJECT && !isWebKitPhone,
      'stuck bar budgets run on the Chromium sweep project and WebKit iPhone projects',
    )
    const cases =
      testInfo.project.name === 'webkit-iphone-15'
        ? [{ width: 390, height: 664, maxPercent: 18 }]
        : testInfo.project.name === 'webkit-iphone-15-landscape'
          ? [{ width: 734, height: 343, maxPercent: 20 }]
          : BUDGETS

    await gotoReady(page, FLOW_PATH)
    await advanceToPart1(page)

    for (const { width, height, maxPercent } of cases) {
      await page.setViewportSize({ width, height })
      await settle(page)
      const targetScroll = await page.evaluate(() => {
        const progress = document.querySelector('[role="progressbar"]')
        const trigger = progress ? progress.getBoundingClientRect().top + window.scrollY : 300
        return Math.max(trigger + 240, Math.round(window.innerHeight * 1.25))
      })
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), targetScroll)
      await settle(page)
      const measured = await measureStuckTopBars(page)
      expect
        .soft(
          measured.percent,
          `${FLOW_PATH} at ${width}x${height}: stuck top bars take ${measured.occupiedPx.toFixed(1)} px of ${measured.viewportHeight} px (${measured.percent.toFixed(1)}% > ${maxPercent}%): ${measured.bars.join(', ')}`,
        )
        .toBeLessThanOrEqual(maxPercent)
    }
  })

  test('stuck bars stay within 18% portrait and 20% landscape height budget on References', async ({
    page,
  }, testInfo) => {
    const isWebKitPhone =
      testInfo.project.name === 'webkit-iphone-15' ||
      testInfo.project.name === 'webkit-iphone-15-landscape'
    test.skip(
      testInfo.project.name !== SWEEP_PROJECT && !isWebKitPhone,
      'stuck bar budgets run on the Chromium sweep project and WebKit iPhone projects',
    )
    const cases =
      testInfo.project.name === 'webkit-iphone-15'
        ? [{ width: 390, height: 664, maxPercent: 18 }]
        : testInfo.project.name === 'webkit-iphone-15-landscape'
          ? [{ width: 734, height: 343, maxPercent: 20 }]
          : BUDGETS

    await gotoReady(page, REFERENCES_PATH)
    for (const { width, height, maxPercent } of cases) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      await settle(page)
      const targetScroll = await page.evaluate(() => {
        const rail = document.querySelector('nav[aria-label="Letters"]')
        const trigger = rail ? rail.getBoundingClientRect().top + window.scrollY : 400
        return trigger + 240
      })
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), targetScroll)
      await settle(page)
      const measured = await measureStuckTopBars(page)
      expect
        .soft(
          measured.percent,
          `${REFERENCES_PATH} at ${width}x${height}: stuck top bars take ${measured.occupiedPx.toFixed(1)} px of ${measured.viewportHeight} px (${measured.percent.toFixed(1)}% > ${maxPercent}%): ${measured.bars.join(', ')}`,
        )
        .toBeLessThanOrEqual(maxPercent)
    }
  })
})

// ---------------------------------------------------------------------------
// References bibliography length and completeness at 390x664
// ---------------------------------------------------------------------------

test(
  'References stays within 63 screens at 390x664 while rendering all 188 entries',
  { tag: '@phone-featured' },
  async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name !== SWEEP_PROJECT && testInfo.project.name !== 'webkit-iphone-15',
      'References length budget runs on Chromium Pixel 7 and WebKit iPhone 15',
    )
    await page.setViewportSize({ width: 390, height: 664 })
    await gotoReady(page, REFERENCES_PATH)
    await page.evaluate(() => document.fonts.ready)
    await settle(page)

    expect(EXPECTED_REFERENCES, 'content still holds 188 References').toBe(188)
    const visibleEntries = await page.locator('[data-entry]:not([hidden])').count()
    expect(visibleEntries, 'every Reference entry remains rendered and visible').toBe(188)

    const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight)
    const screens = scrollHeight / 664
    expect(
      screens,
      `References length at 390x664 is ${scrollHeight} px (${screens.toFixed(1)} screens, budget <= 63 screens)`,
    ).toBeLessThanOrEqual(63)
  },
)

// ---------------------------------------------------------------------------
// Notch and home bar safe-area insets (Chromium CDP only)
// ---------------------------------------------------------------------------

test.describe('notch and home bar safe-area insets', { tag: '@phone-sweep' }, () => {
  test.use({ storageState: LOGGED_IN })

  const SAFE_AREA_PROFILES = [
    {
      name: 'portrait notch and home bar',
      viewport: { width: 393, height: 659 },
      insets: { top: 59, bottom: 34, left: 0, right: 0 },
    },
    {
      name: 'landscape side notch and home bar',
      viewport: { width: 734, height: 343 },
      insets: { top: 0, bottom: 21, left: 59, right: 59 },
    },
  ] as const

  for (const route of SAMPLE_ROUTES) {
    test(`${route.path} keeps all visible text and interactive controls clear of portrait and landscape safe-area insets`, async ({
      page,
      browserName,
    }, testInfo) => {
      test.skip(
        browserName !== 'chromium',
        'Safe-area inset override uses Chromium DevTools Protocol',
      )
      test.skip(
        testInfo.project.name !== SWEEP_PROJECT,
        'safe-area inset sweep runs once on the designated Chromium phone project',
      )
      const cdp = await page.context().newCDPSession(page)
      await gotoReady(page, route.path)
      await page.evaluate(() => document.fonts.ready)

      for (const profile of SAFE_AREA_PROFILES) {
        await page.setViewportSize(profile.viewport)
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: profile.insets })
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
        await settle(page)

        // Confirm Chromium applied the requested env(safe-area-inset-*) values.
        const applied = await page.evaluate(() => {
          const probe = document.createElement('div')
          probe.style.cssText =
            'position:fixed;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'
          document.body.append(probe)
          const style = getComputedStyle(probe)
          const read = {
            top: parseFloat(style.paddingTop),
            right: parseFloat(style.paddingRight),
            bottom: parseFloat(style.paddingBottom),
            left: parseFloat(style.paddingLeft),
          }
          probe.remove()
          return read
        })
        expect(applied, `CDP applied ${profile.name} insets`).toEqual(profile.insets)

        const label = `${route.path} (${profile.name} ${profile.viewport.width}x${profile.viewport.height})`
        expect
          .soft(await safeAreaTrouble(page, profile.insets, 'top'), `${label}: top/side insets`)
          .toEqual([])

        await page.evaluate(() =>
          window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }),
        )
        await settle(page)
        expect
          .soft(
            await safeAreaTrouble(page, profile.insets, 'bottom'),
            `${label}: bottom/fixed insets`,
          )
          .toEqual([])

        if (route.path === '/') {
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
          await settle(page)
          await openMenuDrawer(page)
          expect
            .soft(await safeAreaTrouble(page, profile.insets, 'drawer'), `${label}: Drawer insets`)
            .toEqual([])
          await closeMenuDrawer(page)
        }
      }
    })
  }
})

// ---------------------------------------------------------------------------
// Orientation persistence during the questionnaire
// ---------------------------------------------------------------------------

test.describe('orientation persistence', { tag: '@phone-featured' }, () => {
  test.use({ storageState: LOGGED_IN })

  test('preserves tapped questionnaire answers and stays near the answered statement across portrait-landscape-portrait rotation', async ({
    page,
  }, testInfo) => {
    test.skip(!TAKEABLE, 'questionnaire flow is switched off in this build')
    test.skip(
      testInfo.project.name !== SWEEP_PROJECT && testInfo.project.name !== 'webkit-iphone-15',
      'orientation persistence runs on Chromium Pixel 7 and WebKit iPhone 15',
    )

    await page.setViewportSize({ width: 393, height: 659 })
    await gotoReady(page, FLOW_PATH)
    await advanceToPart1(page, 'tap')

    const groups = page.getByRole('radiogroup')
    const selections = [0, 2, 4, 1, 3, 2] as const
    for (const [index, optionIndex] of selections.entries()) {
      const group = groups.nth(index)
      const option = group.locator('label').nth(optionIndex)
      await option.scrollIntoViewIfNeeded()
      await option.tap()
      await expect(group.getByRole('radio').nth(optionIndex)).toBeChecked()
    }

    // Center the sixth statement in view and verify the page is scrolled down.
    const anchor = groups.nth(selections.length - 1)
    await anchor.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await settle(page)
    const beforeScroll = await page.evaluate(() => window.scrollY)
    expect(beforeScroll, 'page is scrolled down to the sixth statement').toBeGreaterThan(0)

    const verifyAnswers = async (stage: string) => {
      await expect(
        page.getByRole('heading', { level: 2, name: 'Everyday Experience - 1' }),
        `${stage}: stays on Part 1`,
      ).toBeVisible()
      await expect(
        page.getByRole('progressbar', { name: 'Your progress' }),
        `${stage}: progress keeps six answers`,
      ).toContainText('6 of 45 answered')
      for (const [index, optionIndex] of selections.entries()) {
        await expect(
          groups.nth(index).getByRole('radio').nth(optionIndex),
          `${stage}: statement ${index + 1} stays checked`,
        ).toBeChecked()
      }
    }

    // Rotate to landscape (734x343).
    await page.setViewportSize({ width: 734, height: 343 })
    await settle(page)
    await verifyAnswers('in landscape 734x343')
    const landscapeRect = await anchor.evaluate((el) => {
      const box = el.getBoundingClientRect()
      return { top: box.top, bottom: box.bottom, scrollY: window.scrollY, vh: window.innerHeight }
    })
    const landscapeDistance =
      landscapeRect.bottom < 0
        ? -landscapeRect.bottom
        : landscapeRect.top > landscapeRect.vh
          ? landscapeRect.top - landscapeRect.vh
          : 0
    expect(landscapeRect.scrollY, 'landscape rotation did not reset scroll to top').toBeGreaterThan(
      0,
    )
    expect(
      landscapeDistance,
      `landscape rotation kept the sixth statement within one viewport height (distance ${landscapeDistance.toFixed(1)} px, scrollY ${landscapeRect.scrollY})`,
    ).toBeLessThanOrEqual(landscapeRect.vh)

    // Rotate back to portrait (393x659).
    await page.setViewportSize({ width: 393, height: 659 })
    await settle(page)
    await verifyAnswers('back in portrait 393x659')
    const portraitRect = await anchor.evaluate((el) => {
      const box = el.getBoundingClientRect()
      return { top: box.top, bottom: box.bottom, scrollY: window.scrollY, vh: window.innerHeight }
    })
    const portraitDistance =
      portraitRect.bottom < 0
        ? -portraitRect.bottom
        : portraitRect.top > portraitRect.vh
          ? portraitRect.top - portraitRect.vh
          : 0
    expect(portraitRect.scrollY, 'portrait rotation did not reset scroll to top').toBeGreaterThan(0)
    expect(
      portraitDistance,
      `returning to portrait kept the sixth statement near the viewport (distance ${portraitDistance.toFixed(1)} px, scrollY ${portraitRect.scrollY})`,
    ).toBeLessThanOrEqual(portraitRect.vh / 2)
  })
})

// ---------------------------------------------------------------------------
// Virtual keyboard open (330 px tall viewport) and Sanskrit search attributes
// ---------------------------------------------------------------------------

for (const searchRoute of [
  { path: SEARCH_PATH, name: 'Search page' },
  { path: REFERENCES_PATH, name: 'References search box' },
] as const) {
  test(
    `${searchRoute.name} keeps the focused search input visible in a 330 px keyboard viewport and sets Sanskrit keyboard attributes`,
    { tag: '@phone-featured' },
    async ({ page }, testInfo) => {
      test.skip(
        testInfo.project.name !== SWEEP_PROJECT && testInfo.project.name !== 'webkit-iphone-15',
        'keyboard viewport check runs on Chromium Pixel 7 and WebKit iPhone 15',
      )
      await page.setViewportSize({ width: 393, height: 659 })
      await gotoReady(page, searchRoute.path)
      await page.evaluate(() => document.fonts.ready)

      const input = page.locator('main input[type="search"]').first()
      await expect(input).toBeVisible()

      // Sanskrit-friendly mobile keyboard attributes prevent unwanted autocorrection of IAST terms.
      await expect
        .soft(input, `${searchRoute.path}: autocorrect="off"`)
        .toHaveAttribute('autocorrect', 'off')
      await expect
        .soft(input, `${searchRoute.path}: autocapitalize="none"`)
        .toHaveAttribute('autocapitalize', 'none')
      await expect
        .soft(input, `${searchRoute.path}: spellcheck="false"`)
        .toHaveAttribute('spellcheck', 'false')
      await expect
        .soft(input, `${searchRoute.path}: enterkeyhint="search"`)
        .toHaveAttribute('enterkeyhint', 'search')

      // Focus the search field, then shrink viewport height to 330 px as when a phone keyboard opens.
      await input.focus()
      await expect(input).toBeFocused()
      await page.setViewportSize({ width: 393, height: 330 })
      await settle(page)

      const stuck = await measureStuckTopBars(page)
      const box = await input.boundingBox()
      expect(box, `${searchRoute.path}: focused input bounding box`).not.toBeNull()
      const top = box?.y ?? -1
      const bottom = (box?.y ?? 0) + (box?.height ?? 0)
      expect
        .soft(
          top,
          `${searchRoute.path} at 393x330: input top (${top.toFixed(1)} px) >= stickyTop (${stuck.occupiedPx.toFixed(1)} px)`,
        )
        .toBeGreaterThanOrEqual(stuck.occupiedPx - 0.5)
      expect
        .soft(
          bottom,
          `${searchRoute.path} at 393x330: input bottom (${bottom.toFixed(1)} px) <= 330 px`,
        )
        .toBeLessThanOrEqual(330.5)
    },
  )
}

// ---------------------------------------------------------------------------
// Real touch tap() journeys across every phone device project
// ---------------------------------------------------------------------------

test.describe('real touch tap journeys', () => {
  test('opens, closes, and navigates via the Menu Drawer with tap()', async ({ page }) => {
    await gotoReady(page, '/')
    if ((page.viewportSize()?.width ?? 0) >= 768) {
      await banner(page).getByRole('link', { name: 'Traditional texts', exact: true }).tap()
      await expect(page).toHaveURL(/\/texts\/$/)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Traditional texts')
      return
    }
    await openMenuDrawer(page, 'tap')
    await closeMenuDrawer(page, 'tap')
    const drawer = await openMenuDrawer(page, 'tap')
    await drawer
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Traditional texts', exact: true })
      .tap()
    await expect(page).toHaveURL(/\/texts\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Traditional texts')
    await expect(menuDialog(page)).toBeHidden()
  })

  test('navigates from Concepts to a Concept page and back to its topic via tap()', async ({
    page,
  }) => {
    await gotoReady(page, CONCEPTS_PATH)
    const conceptLink = page.locator(`main a[href="${VIKSHEPA_PATH}"]`).first()
    await conceptLink.scrollIntoViewIfNeeded()
    await conceptLink.tap()
    await expect(page).toHaveURL(/\/concepts\/vikshepa\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Vikṣepa')

    const trailLink = page
      .getByRole('navigation', { name: 'Breadcrumb', exact: true })
      .getByRole('link')
      .last()
    await trailLink.tap()
    await expect(page).toHaveURL(/\/topics\/mind\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Mind')
  })

  test('submits a search query and opens a result via tap()', async ({ page }) => {
    await gotoReady(page, SEARCH_PATH)
    const input = page.getByLabel('A Concept, a term, a verse, a text or an author')
    await input.tap()
    await input.fill('vikshepa')
    await page.getByRole('main').getByRole('button', { name: 'Search', exact: true }).tap()
    await expect(page).toHaveURL(/\/search\/\?q=vikshepa$/)
    const firstResult = page.locator('main section li a').first()
    await expect(firstResult).toHaveText('Vikṣepa')
    await firstResult.tap()
    await expect(page).toHaveURL(/\/concepts\/vikshepa\/$/)
  })

  test.describe('questionnaire answer selection via tap()', () => {
    test.use({ storageState: LOGGED_IN })

    test('selects and changes questionnaire answers via tap()', async ({ page }) => {
      test.skip(!TAKEABLE, 'questionnaire flow is switched off in this build')
      await gotoReady(page, FLOW_PATH)
      await advanceToPart1(page, 'tap')

      const groups = page.getByRole('radiogroup')
      for (const [index, optionIndex] of [0, 2, 4].entries()) {
        const group = groups.nth(index)
        const option = group.locator('label').nth(optionIndex)
        await option.scrollIntoViewIfNeeded()
        await option.tap()
        await expect(group.getByRole('radio').nth(optionIndex)).toBeChecked()
      }
      await expect(page.getByRole('progressbar', { name: 'Your progress' })).toContainText(
        '3 of 45 answered',
      )

      // Tapping a different option on the first statement updates the answer without changing count.
      const firstGroup = groups.first()
      const replacement = firstGroup.locator('label').nth(3)
      await replacement.scrollIntoViewIfNeeded()
      await replacement.tap()
      await expect(firstGroup.getByRole('radio').nth(3)).toBeChecked()
      await expect(firstGroup.getByRole('radio').nth(0)).not.toBeChecked()
      await expect(page.getByRole('progressbar', { name: 'Your progress' })).toContainText(
        '3 of 45 answered',
      )
    })
  })
})
