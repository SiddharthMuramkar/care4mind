import type { Locator, Page } from '@playwright/test'

import { recordAnimationStarts } from './drawings'
import { expect, gotoReady, test } from './fixtures'
import { hrefFor } from '@/content'

import { MISSING, PAGES, ROUTES } from './routes'

const PAGES_HAVE_START = ROUTES.some(({ path }) => path === hrefFor({ page: 'start' }))

const homeLink = (page: Page) =>
  page.getByRole('banner').getByRole('link', { name: 'Care4Mind home', exact: true })

const footerWordmark = (page: Page) =>
  page.getByRole('contentinfo').getByText('Care4Mind', { exact: true })

const EMBLEM = 'img[src*="emblem-ring"]'

/** Line art or pictures: anything drawn beyond the Emblem, the type and the 4's ring. */
const LINE_ART = `:is(path, line, polyline, polygon, img, canvas):not(${EMBLEM})`

/** Animations on the element or anything inside it, running or finished, since the page began. */
const animationsIn = (element: Locator) =>
  element.evaluate((node) => node.getAnimations({ subtree: true }).length)

for (const { path, name } of [...PAGES, { path: MISSING, name: '404 page' }]) {
  test(`${name} shows the Emblem and the wordmark, named "Care4Mind home"`, async ({ page }) => {
    await gotoReady(page, path)
    const logo = homeLink(page)
    await expect(logo).toBeVisible()
    const emblem = logo.locator(EMBLEM)
    await expect(emblem).toHaveCount(1)
    await expect(emblem).toHaveAttribute('alt', '')
    await expect(emblem).toHaveAttribute('width', '40')
    await expect(emblem).toHaveAttribute('height', '40')
    await expect(emblem).not.toHaveAttribute('sizes')
    await expect(emblem).toHaveAttribute('loading', 'eager')
    await expect(emblem).toHaveAttribute('fetchpriority', 'low')
    const candidates = (await emblem.getAttribute('srcset'))?.split(', ') ?? []
    expect(candidates.some((item) => item.includes('w=40'))).toBe(true)
    expect(candidates.some((item) => item.includes('w=80'))).toBe(true)
    expect(candidates.some((item) => item.includes('w=96'))).toBe(false)
    await expect
      .poll(() => emblem.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0)
    const [mark, wordmark] = await Promise.all([
      emblem.boundingBox(),
      logo.getByText('Care4Mind', { exact: true }).boundingBox(),
    ])
    expect(mark).toMatchObject({ width: 40, height: 40 })
    expect(
      (mark?.x ?? Infinity) + (mark?.width ?? 0),
      'the Emblem is left of the wordmark',
    ).toBeLessThanOrEqual(wordmark?.x ?? -Infinity)
    await expect(logo).toHaveText('Care4Mind')
    // Strictly one image preload on the page (hero plate, not the eager header emblem).
    if (path === '/') {
      await expect(page.locator('head link[rel="preload"][as="image"]')).toHaveCount(1)
    }
    // The Emblem, then type and its ring: no other drawing in it.
    await expect(logo.locator(LINE_ART)).toHaveCount(0)
    // WCAG 2.5.3: the visible "Care4Mind" is in the name, and the Emblem/ring add nothing to what is announced.
    await expect(logo).toMatchAriaSnapshot(`
      - /children: deep-equal
      - link "Care4Mind home":
        - text: Care4Mind
    `)
  })
}

test('the logo is a target at least 48 px tall', async ({ page }) => {
  await gotoReady(page, '/')
  const box = await homeLink(page).boundingBox()
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48)
})

test('the mark adds no stop of its own to the tab order', async ({ page }) => {
  await gotoReady(page, '/')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(homeLink(page)).toBeFocused()
  await page.keyboard.press('Tab')
  // Start here, while its route exists, follows the wordmark where the strip has room for it:
  // from 30rem (480 px) until the sections join at 48rem (768 px), and again from 80rem (1280 px).
  const width = page.viewportSize()?.width ?? 0
  if (((width >= 480 && width < 768) || width >= 1280) && PAGES_HAVE_START) {
    await expect(page.getByRole('banner').getByRole('link', { name: 'Start here' })).toBeFocused()
    await page.keyboard.press('Tab')
  }
  // The header's next control: Concepts where the sections stand in it (from 48rem), else Search.
  const next = width >= 768 ? 'Concepts' : 'Search'
  const main = page.getByRole('navigation', { name: 'Main' })
  await expect(main.getByRole('link', { name: next, exact: true })).toBeFocused()
})

/**
 * The ring round the wordmark's 4, as drawn on screen: whether it is marigold,
 * round, hollow, and has the bright cream 4 at its centre. Read from a screenshot
 * round the figure, so it holds however the ring is made.
 */
async function ring(wordmark: Locator) {
  const four = wordmark.getByText('4', { exact: true })
  await four.scrollIntoViewIfNeeded()
  const box = await four.boundingBox()
  if (!box) throw new Error('the 4 must be on screen')
  const margin = 6
  const shot = await four.page().screenshot({
    scale: 'css',
    clip: {
      x: box.x - margin,
      y: box.y - margin,
      width: box.width + 2 * margin,
      height: box.height + 2 * margin,
    },
  })
  return four.page().evaluate(async (png) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no canvas')
    context.drawImage(image, 0, 0)
    const { data, width, height } = context.getImageData(0, 0, image.width, image.height)
    const pixel = (x: number, y: number) => {
      const [column, row] = [Math.round(x), Math.round(y)]
      if (column < 0 || column >= width || row < 0 || row >= height) return [0, 0, 0]
      const at = (row * width + column) * 4
      return [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0]
    }
    // Marigold is #f2b82e in the Kashi paddy canopy chrome; the 4 is cream (#fafdf5).
    // Anti-aliased edge pixels on smaller phone wordmarks mix toward canopy (#1b4d2a), so shape measurement
    // includes mixed warm-gold stroke / bright-cream glyph pixels while still asserting true marigold peaks.
    const exactMarigold = (x: number, y: number) => {
      const [r = 0, g = 0, b = 0] = pixel(x, y)
      return Math.abs(r - 242) < 16 && Math.abs(g - 184) < 16 && Math.abs(b - 46) < 16
    }
    const marigold = (x: number, y: number) => {
      const [r = 0, g = 0, b = 0] = pixel(x, y)
      return r > 150 && g > 130 && r - b > 100
    }
    const white = (x: number, y: number) => {
      const [r = 0, g = 0, b = 0] = pixel(x, y)
      return r > 165 && g > 175 && b > 145
    }
    const extent = (match: (x: number, y: number) => boolean) => {
      const found = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (!match(x, y)) continue
          found.left = Math.min(found.left, x)
          found.right = Math.max(found.right, x)
          found.top = Math.min(found.top, y)
          found.bottom = Math.max(found.bottom, y)
        }
      }
      return found
    }
    const outline = extent(marigold)
    const centre = {
      x: (outline.left + outline.right) / 2,
      y: (outline.top + outline.bottom) / 2,
    }
    const radius = (outline.right - outline.left) / 2
    // How much of its bounding square the marigold covers: a filled disc most of it, less
    // the light figure; a ring only its band.
    let marigoldPixels = 0
    let exactPixels = 0
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (marigold(x, y)) marigoldPixels++
        if (exactMarigold(x, y)) exactPixels++
      }
    }
    const coverage = marigoldPixels / (2 * radius * (2 * radius))
    // How far the marigold reaches from the centre in a direction: its outermost pixel that way.
    const reach = (dx: number, dy: number) => {
      let furthest = 0
      for (let step = 0; step < 2 * radius; step += 0.5) {
        if (marigold(centre.x + dx * step, centre.y + dy * step)) furthest = step
      }
      return furthest
    }
    const straight = [reach(1, 0), reach(-1, 0), reach(0, 1), reach(0, -1)]
    const diagonal = [reach(1, 1), reach(1, -1), reach(-1, 1), reach(-1, -1)].map(
      (steps) => steps * Math.SQRT2,
    )
    const reaches = [...straight, ...diagonal]
    const inside = (x: number, y: number) =>
      Math.hypot(x - centre.x, y - centre.y) < radius * 0.9 && white(x, y)
    const figure = extent(inside)
    const figureCentre = {
      x: (figure.left + figure.right) / 2,
      y: (figure.top + figure.bottom) / 2,
    }
    return {
      marigold: radius > 5 && exactPixels > 0,
      // A circle reaches as far every way; a square would reach 1.41 times as far on its diagonals.
      round: Math.max(...reaches) / Math.min(...reaches) < 1.15,
      hollow: coverage < 0.45,
      holdsTheFigure:
        figure.right > figure.left &&
        Math.abs(figureCentre.x - centre.x) < radius * 0.2 &&
        Math.abs(figureCentre.y - centre.y) < radius * 0.2,
    }
  }, shot.toString('base64'))
}

const MARIGOLD_RING = { marigold: true, round: true, hollow: true, holdsTheFigure: true }

test("the wordmark's 4 sits in a marigold ring, in the header and the footer", async ({ page }) => {
  await gotoReady(page, '/')
  expect(await ring(homeLink(page))).toEqual(MARIGOLD_RING)
  expect(await ring(footerWordmark(page))).toEqual(MARIGOLD_RING)
})

test(
  'pointing at or focusing the logo animates nothing',
  { tag: '@one-width' },
  async ({ page }) => {
    await recordAnimationStarts(page)
    await gotoReady(page, '/')
    const logo = homeLink(page)
    const startsOnTheLogo = async () =>
      await logo.evaluate(
        (link) =>
          (
            window as unknown as { __animationStarts: { target: Element; property: string }[] }
          ).__animationStarts.filter(
            ({ target, property }) => link.contains(target) && property === '',
          ).length,
      )
    const before = await startsOnTheLogo()
    await logo.hover()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(logo).toBeFocused()
    await page.waitForTimeout(100)
    expect(await animationsIn(logo), 'nothing on the logo animates').toBe(0)
    expect(await startsOnTheLogo(), 'focus starts nothing new on the logo').toBe(before)
  },
)

test(
  'the footer shows the same wordmark, and pointing at it draws nothing',
  { tag: '@one-width' },
  async ({ page }) => {
    await gotoReady(page, '/')
    const wordmark = footerWordmark(page)
    await expect(wordmark).toBeVisible()
    await expect(wordmark.locator(LINE_ART)).toHaveCount(0)
    await expect(
      wordmark.locator('..').locator('svg[data-lotus]'),
      'no lotus sits in the footer signature',
    ).toHaveCount(0)
    await wordmark.hover()
    await page.waitForTimeout(100)
    expect(await animationsIn(wordmark)).toBe(0)
  },
)
