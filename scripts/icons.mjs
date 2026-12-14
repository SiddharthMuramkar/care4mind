#!/usr/bin/env node
// @ts-check
// The home-screen icon, src/app/apple-icon.png: the brain-lotus tab icon, src/app/icon.svg, drawn
// 148 px across on a 180 px square of the paddy canopy chrome ground. iOS shows a transparent pixel
// as black, so the ground runs to every edge. Run it after changing either; it prints the file it
// wrote.
//
//   pnpm icons
//
// Playwright, which the repo has, draws it, as it takes the pictures for `pnpm shots`.

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ICON = join(ROOT, 'src/app/icon.svg')
const OUT = join(ROOT, 'src/app/apple-icon.png')
/** The square iOS asks for, and how wide the icon is drawn in it. */
const SIZE = 180
const DRAWN = 148

/** --color-chrome-ground, from the stylesheet that declares every colour. */
function chromeGround() {
  const css = readFileSync(join(ROOT, 'src/styles/globals.css'), 'utf8')
  const declared = (/** @type {string} */ name) =>
    new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1]?.trim()
  let colour = declared('--color-chrome-ground')
  // The token names a primitive colour with var(); follow it there.
  for (let alias; (alias = /^var\((--[\w-]+)\)$/.exec(colour ?? ''));)
    colour = declared(alias[1] ?? '')
  if (!colour?.startsWith('#'))
    throw new Error('src/styles/globals.css declares no --color-chrome-ground.')
  return colour
}

const icon = `data:image/svg+xml;base64,${readFileSync(ICON).toString('base64')}`
const { chromium } = await import('@playwright/test')
const browser = await chromium.launch()
try {
  // Dark, on the paddy canopy chrome: coral-rose brain, marigold lotus and sunlit paddy calyx.
  const page = await browser.newPage({
    viewport: { width: SIZE, height: SIZE },
    colorScheme: 'dark',
  })
  await page.setContent(
    `<!doctype html><body style="margin:0;height:100vh;display:grid;place-items:center;background:${chromeGround()}">` +
      `<img src="${icon}" width="${DRAWN}" height="${DRAWN}" alt=""></body>`,
  )
  await page.locator('img').evaluate((image) => {
    if (image instanceof HTMLImageElement) return image.decode()
  })
  await page.screenshot({ path: OUT })
} finally {
  await browser.close()
}
console.log(OUT)
