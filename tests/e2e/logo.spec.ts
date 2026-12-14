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

const EMBLEM = 'img[src*="emblem-brand"]'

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
    await expect(emblem).toHaveAttribute('width', '44')
    await expect(emblem).toHaveAttribute('height', '44')
    await expect(emblem).not.toHaveAttribute('sizes')
    await expect(emblem).toHaveAttribute('loading', 'eager')
    await expect(emblem).toHaveAttribute('fetchpriority', 'low')
    const candidates = (await emblem.getAttribute('srcset'))?.split(', ') ?? []
    expect(candidates.some((item) => item.includes('w=44'))).toBe(true)
    expect(candidates.some((item) => item.includes('w=88'))).toBe(true)
    expect(candidates.some((item) => item.includes('w=96'))).toBe(false)
    await expect
      .poll(() => emblem.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0)
    const [mark, wordmark, four] = await Promise.all([
      emblem.boundingBox(),
      logo.getByText('Care4Mind', { exact: true }).boundingBox(),
      logo.getByText('4', { exact: true }).boundingBox(),
    ])
    expect(mark).toMatchObject({ width: 44, height: 44 })
    expect(mark?.x ?? -Infinity, 'the Emblem starts inside the wordmark').toBeGreaterThanOrEqual(
      wordmark?.x ?? Infinity,
    )
    expect(
      (mark?.x ?? Infinity) + (mark?.width ?? 0),
      'the Emblem ends inside the wordmark',
    ).toBeLessThanOrEqual((wordmark?.x ?? -Infinity) + (wordmark?.width ?? 0))
    const markCentreX = (mark?.x ?? NaN) + (mark?.width ?? 0) / 2
    const fourCentreX = (four?.x ?? NaN) + (four?.width ?? 0) / 2
    expect(Math.abs(markCentreX - fourCentreX), 'the Emblem is centred over the 4').toBeLessThan(2)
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
 * round, hollow, has the bright cream 4 at its centre, and (in the integrated
 * header lockup) is surrounded by the coral-rose Brain-Lotus hemispheres. Read
 * from a screenshot round the figure, so it holds however the ring is made.
 */
async function ring(wordmark: Locator) {
  const four = wordmark.getByText('4', { exact: true })
  await four.scrollIntoViewIfNeeded()
  const emblem = four.locator(EMBLEM)
  const integrated = (await emblem.count()) > 0
  if (integrated) {
    await expect
      .poll(() => emblem.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0)
  }
  const box = integrated ? await emblem.boundingBox() : await four.boundingBox()
  if (!box) throw new Error('the 4 must be on screen')
  // Integrated mode clips to the 44×44 Brain-Lotus box (enclosing the core medallion and
  // surrounding brain hemispheres, clear of "Care" and "Mind"); the footer clips around the 4.
  const margin = integrated ? 0 : 6
  const shot = await four.page().screenshot({
    scale: 'css',
    clip: {
      x: box.x - margin,
      y: box.y - margin,
      width: box.width + 2 * margin,
      height: box.height + 2 * margin,
    },
  })
  return four.page().evaluate(
    async ({ png, integrated }) => {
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
      // In the integrated lockup the deep-canopy halo separates the central marigold ring (inside
      // the 60% core medallion) from the surrounding coral-rose Brain-Lotus.
      const clipCentre = { x: (width - 1) / 2, y: (height - 1) / 2 }
      const coreLimit = Math.min(width, height) * 0.3
      const inCore = (x: number, y: number) =>
        !integrated || Math.hypot(x - clipCentre.x, y - clipCentre.y) <= coreLimit
      // Marigold is #f2b82e in the Kashi paddy canopy chrome; the 4 is cream (#fafdf5).
      // Anti-aliased edge pixels mix marigold (#f2b82e, b=46) with canopy (#1b4d2a, b=42) or
      // deep canopy (#0f2e18, b=24), keeping blue under 65 and excluding Linux FreeType LCD
      // subpixel fringes on adjacent cream letters (b>=80).
      const exactMarigold = (x: number, y: number) => {
        if (!inCore(x, y)) return false
        const [r = 0, g = 0, b = 0] = pixel(x, y)
        return Math.abs(r - 242) < 16 && Math.abs(g - 184) < 16 && Math.abs(b - 46) < 16
      }
      const marigold = (x: number, y: number) => {
        if (!inCore(x, y)) return false
        const [r = 0, g = 0, b = 0] = pixel(x, y)
        return r > 150 && g > 130 && b < 65 && r - b > 100
      }
      const white = (x: number, y: number) => {
        const [r = 0, g = 0, b = 0] = pixel(x, y)
        return r > 165 && g > 175 && b > 145
      }
      const coral = (x: number, y: number) => {
        const [r = 0, g = 0, b = 0] = pixel(x, y)
        return r > 170 && g < 145 && b > 60 && r - g > 45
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
      // How far the marigold reaches from the centre along each unit direction: stepping evenly
      // avoids diagonal pixel-grid jitter on smaller rings.
      const reach = (dx: number, dy: number) => {
        const length = Math.hypot(dx, dy)
        const [ux, uy] = [dx / length, dy / length]
        let furthest = 0
        for (let step = 0; step < 2 * radius; step += 0.25) {
          if (marigold(centre.x + ux * step, centre.y + uy * step)) furthest = step
        }
        return furthest
      }
      const reaches = [
        reach(1, 0),
        reach(-1, 0),
        reach(0, 1),
        reach(0, -1),
        reach(1, 1),
        reach(1, -1),
        reach(-1, 1),
        reach(-1, -1),
      ]
      const inside = (x: number, y: number) =>
        Math.hypot(x - centre.x, y - centre.y) < radius * 0.9 && white(x, y)
      const figure = extent(inside)
      const figureCentre = {
        x: (figure.left + figure.right) / 2,
        y: (figure.top + figure.bottom) / 2,
      }
      const outsideHalo = radius * 1.15
      let [leftCoral, rightCoral, topCoral, bottomCoral] = [0, 0, 0, 0]
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (Math.hypot(x - centre.x, y - centre.y) <= outsideHalo || !coral(x, y)) continue
          if (x < centre.x - outsideHalo) leftCoral++
          if (x > centre.x + outsideHalo) rightCoral++
          if (y < centre.y - outsideHalo) topCoral++
          if (y > centre.y + outsideHalo) bottomCoral++
        }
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
        surroundedByBrain: leftCoral > 20 && rightCoral > 20 && topCoral > 20 && bottomCoral > 20,
      }
    },
    { png: shot.toString('base64'), integrated },
  )
}

const MARIGOLD_RING = { marigold: true, round: true, hollow: true, holdsTheFigure: true }

test("the wordmark's 4 sits in a marigold ring, in the header and the footer", async ({ page }) => {
  await gotoReady(page, '/')
  expect(await ring(homeLink(page))).toEqual({ ...MARIGOLD_RING, surroundedByBrain: true })
  expect(await ring(footerWordmark(page))).toEqual({ ...MARIGOLD_RING, surroundedByBrain: false })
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
