import type { Locator, Page } from '@playwright/test'

import {
  animationsStartedOn,
  openingFolio,
  recordAnimationStarts,
  unfinishedDrawings,
  unfinishedRules,
} from './drawings'
import { expect, gotoReady, test } from './fixtures'
import { breathes, lotuses, lotusStarts } from './lotuses'
import { pageTurns, prefetched, recordPageTurns } from './page-turns'
import { inkSpreadsOn, recordInkSpreads } from './presses'
import { READING_PAGES, readingThread, readTo } from './reading'
import { at, MISSING, ROUTES_IN_SCOPE } from './routes'
import { scrollPath } from './scrolling'

/** Animations still moving: anything running longer than the 1 ms the reduced-motion rule allows. */
async function movingAnimations(page: Page) {
  return page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => {
        if (animation.playState !== 'running') return false
        const duration = animation.effect?.getComputedTiming().duration
        return animation.timeline instanceof DocumentTimeline === false || Number(duration) > 1
      })
      .map((animation) => (animation as CSSAnimation).animationName ?? animation.id),
  )
}

const nextFrames = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  )

/** How far each of these rules is turned from lying flat, in degrees (0 to 90), as drawn on screen. */
const turns = (rules: Locator) =>
  rules.evaluateAll((elements) =>
    elements
      .map((element) => {
        const { transform } = getComputedStyle(element)
        const matrix = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform)
        return Math.abs(Math.round((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI)) % 180
      })
      .sort((a, b) => a - b),
  )

// NFR-01: with "reduce motion" on, on every route in the registry, nothing moves on load, on
// scroll or on click, and every drawing shows finished.
for (const route of ROUTES_IN_SCOPE) {
  test(`${route.path} keeps still, its drawings finished, with reduced motion`, async ({
    page,
  }) => {
    const where = at(page, route.path)
    await gotoReady(page, route.path)
    expect.soft(await movingAnimations(page), `${where}: moving on load`).toEqual([])
    expect.soft(await unfinishedDrawings(page), `${where}: unfinished on load`).toEqual([])
    expect
      .soft(await unfinishedRules(page), `${where}: rules short of full width on load`)
      .toEqual([])

    // The wheel doesn't wait for the scroll; a page shorter than the screen doesn't scroll at all.
    if (await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)) {
      await scrollPath(page, async () => {
        await page.mouse.wheel(0, 4000)
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
      })
    }
    expect.soft(await movingAnimations(page), `${where}: moving after a scroll`).toEqual([])
    expect.soft(await unfinishedDrawings(page), `${where}: unfinished after a scroll`).toEqual([])
    expect
      .soft(await unfinishedRules(page), `${where}: rules short of full width after a scroll`)
      .toEqual([])

    // The first control in the page's content that takes a click: disabled buttons (a Start not
    // yet open) can't. A click that leads to another page is followed there.
    const control = page.locator('main :is(button:enabled, summary)').first()
    if (await control.count()) {
      await control.scrollIntoViewIfNeeded()
      await control.click()
      await page.waitForLoadState()
      await page.waitForTimeout(50)
      expect(await movingAnimations(page), `${where}: moving after a click`).toEqual([])
    }
  })
}

test('the 404 page shows its Fleuron finished and still, with reduced motion', async ({ page }) => {
  await recordAnimationStarts(page)
  await gotoReady(page, MISSING)
  const fleuron = page.getByRole('main').locator('svg[data-lotus]')
  await expect(fleuron).toBeVisible()
  expect(await unfinishedDrawings(page)).toEqual([])
  expect(await movingAnimations(page)).toEqual([])
  expect(await breathes(fleuron), 'it never breathes').toBe(false)
  const parts = await fleuron.locator('*').all()
  expect(parts.length).toBeGreaterThan(1)
  for (const part of parts) {
    expect(await animationsStartedOn(part), 'nothing started on it').toEqual([])
  }
})

test("the opening folio's Fleuron is finished from the first paint, with nothing starting on it, with reduced motion", async ({
  page,
}) => {
  await recordAnimationStarts(page)
  await gotoReady(page, '/')
  const fleuron = openingFolio(page).locator('svg[data-lotus]')
  await expect(fleuron).toBeVisible()
  const strokes = await fleuron.locator('path').all()
  expect(strokes.length).toBeGreaterThan(1)
  for (const stroke of strokes) {
    await expect(stroke).toHaveCSS('stroke-dashoffset', '0px')
  }
  // The halo and the dot at the heart.
  const circles = await fleuron.locator('circle').all()
  expect(circles).toHaveLength(2)
  for (const circle of circles) {
    expect(await animationsStartedOn(circle), 'nothing started on a circle').toEqual([])
  }
  for (const part of await fleuron.locator('*').all()) {
    expect(await animationsStartedOn(part), 'nothing started on any part').toEqual([])
  }
  expect(await breathes(fleuron), 'it never breathes').toBe(false)
})

for (const path of ['/', '/concepts/vikshepa/', MISSING]) {
  test(`every lotus on ${path} is still, with reduced motion`, async ({ page }) => {
    await recordAnimationStarts(page)
    await gotoReady(page, path)
    const all = await lotuses(page).all()
    expect(all.length).toBeGreaterThan(0)
    for (const lotus of all) {
      expect(await breathes(lotus), 'it never breathes').toBe(false)
    }
    expect(await lotusStarts(page), 'nothing started on a lotus').toEqual([])
  })
}

for (const { name, path, label } of [
  { name: 'References', path: '/concepts/vikshepa/', label: 'References' },
  {
    name: 'Karma Yoga list',
    path: '/questionnaires/karmayoga-scale/',
    label: 'Read the cycle as a list',
  },
]) {
  test(`the ${name} plus becomes a minus at once, with nothing moving, with reduced motion`, async ({
    page,
  }) => {
    await recordAnimationStarts(page)
    await gotoReady(page, path)
    const toggle = page.locator('summary', { hasText: label })
    const disclosure = page.locator('details', { has: toggle })
    const rules = toggle.locator('[aria-hidden="true"] > *')
    await expect(rules).toHaveCount(2)
    expect(await turns(rules), 'a plus while closed').toEqual([0, 90])

    await toggle.click()
    await expect(disclosure).toHaveAttribute('open')
    // At once: read two frames on, not polled.
    await nextFrames(page)
    expect(await turns(rules), 'a minus once open').toEqual([0, 0])
    for (const rule of await rules.all()) {
      expect(await animationsStartedOn(rule), 'nothing starts on it').toEqual([])
    }
    expect(await movingAnimations(page)).toEqual([])

    await toggle.click()
    await expect(disclosure).not.toHaveAttribute('open')
    await nextFrames(page)
    expect(await turns(rules), 'a plus again').toEqual([0, 90])
  })
}

test('pressing a call to action spreads no ink and moves nothing, with reduced motion', async ({
  page,
  context,
}) => {
  await recordInkSpreads(page)
  await gotoReady(page, '/')
  // The hero's call to action: the closing button repeats its "Start here" label.
  const cta = openingFolio(page).getByRole('link', { name: 'Start here', exact: true })
  const opened = context.waitForEvent('page')
  await cta.click({ modifiers: ['ControlOrMeta'] })
  await (await opened).close()
  await page.waitForTimeout(50)
  expect(await inkSpreadsOn(cta)).toEqual([])
  expect(await movingAnimations(page)).toEqual([])
})

for (const { from, link, to } of [
  { from: '/', link: 'Read about Vikṣepa', to: '/concepts/vikshepa/' },
  // A phone's breadcrumb shows only the page above, so the "Go to home" leg starts from the
  // Concepts index, the one page above it being the homepage.
  { from: '/concepts/', link: 'Go to home', to: '/' },
]) {
  test(`following "${link}" changes the page at once, with reduced motion`, async ({ page }) => {
    await recordPageTurns(page)
    await gotoReady(page, from)
    const target = page.getByRole('link', { name: link, exact: true })
    await prefetched(target)
    await target.click()
    await expect(page).toHaveURL(to)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    for (const change of await pageTurns(page)) {
      expect(change.leaving).toBeNull()
      expect(change.arriving).toBeNull()
      expect(change.flights).toEqual([])
    }
    expect(await movingAnimations(page)).toEqual([])
  })
}

for (const { path, name } of READING_PAGES) {
  test(`${name} has no reading thread, with reduced motion`, async ({ page }) => {
    await gotoReady(page, path)
    await readTo(page, 0.5)
    expect(await readingThread(page)).toBeNull()
  })
}

test('pointing at and pressing a lotus moves nothing, with reduced motion, and the header link still leads home', async ({
  page,
}) => {
  await gotoReady(page, '/')
  const main = page.getByRole('main').locator('svg[data-lotus]')
  const home = page.getByRole('banner').getByRole('link', { name: 'Care4Mind home', exact: true })
  for (const lotus of [main.first(), main.last()]) {
    await lotus.scrollIntoViewIfNeeded()
    const box = await lotus.boundingBox()
    if (!box) continue
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await lotus.click({ force: true })
    await expect(lotus).not.toHaveAttribute('data-lotus-bloom')
    expect(await lotus.evaluate((svg) => svg.style.getPropertyValue('--lotus-near'))).toBe('')
    expect(await movingAnimations(page)).toEqual([])
  }
  await expect(page).toHaveURL('/')
  await gotoReady(page, '/concepts/')
  await home.click()
  await expect(page).toHaveURL('/')
})

test('Back to top jumps to the top at once and fades nothing in or out, with reduced motion', async ({
  page,
}) => {
  await gotoReady(page, '/concepts/vikshepa/')
  // On a 360 px screen Back to top shows once the reader turns back up from two screens down.
  await page.evaluate(() =>
    window.scrollTo({ top: 3 * window.innerHeight + 120, behavior: 'instant' }),
  )
  await nextFrames(page)
  await page.evaluate(() => window.scrollTo({ top: 3 * window.innerHeight, behavior: 'instant' }))
  const button = page.getByRole('button', { name: 'Back to top', exact: true })
  await expect(button).toBeVisible()
  expect(await movingAnimations(page)).toEqual([])
  await button.click()
  // At once: read two frames on, not polled.
  await nextFrames(page)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await expect(button).toBeHidden()
  expect(await movingAnimations(page)).toEqual([])
})
