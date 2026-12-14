#!/usr/bin/env node
// @ts-check
// Generates the browser tab icon (src/app/icon.png, 192×192 RGBA) and the iOS home-screen icon
// (src/app/apple-icon.png, 180×180 opaque RGB on --color-chrome-ground) from the processed
// ringed emblem at public/art/emblem/emblem-ring.png. iOS shows transparent pixels as black, so
// apple-icon.png flattens the emblem onto the canopy chrome ground with no alpha channel.
//
//   pnpm icons

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EMBLEM = join(ROOT, 'public/art/emblem/emblem-ring.png')
const TAB_OUT = join(ROOT, 'src/app/icon.png')
const APPLE_OUT = join(ROOT, 'src/app/apple-icon.png')

const TAB_SIZE = 192
/** The square iOS asks for, and how wide the ringed emblem sits inside it. */
const APPLE_SIZE = 180
const APPLE_DRAWN = 156
const PNG = { compressionLevel: 9, adaptiveFiltering: true }

/** --color-chrome-ground, from the stylesheet that declares every colour. */
function chromeGround() {
  const css = readFileSync(join(ROOT, 'src/styles/globals.css'), 'utf8')
  const declared = (/** @type {string} */ name) =>
    new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1]?.trim()
  let colour = declared('--color-chrome-ground')
  // The token names a primitive colour with var(); follow it there.
  for (let alias; (alias = /^var\((--[\w-]+)\)$/.exec(colour ?? ''));)
    colour = declared(alias[1] ?? '')
  if (!colour || !/^#[\da-f]{6}$/i.test(colour))
    throw new Error('src/styles/globals.css declares no 6-digit hex --color-chrome-ground.')
  return colour
}

/** @param {string} hex */
function parseHex(hex) {
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  }
}

await sharp(EMBLEM).resize(TAB_SIZE, TAB_SIZE).ensureAlpha().png(PNG).toFile(TAB_OUT)

const bg = parseHex(chromeGround())
const margin = Math.floor((APPLE_SIZE - APPLE_DRAWN) / 2)
const inset = await sharp(EMBLEM)
  .resize(APPLE_DRAWN, APPLE_DRAWN)
  .flatten({ background: bg })
  .png()
  .toBuffer()
await sharp(inset)
  .extend({
    top: margin,
    bottom: APPLE_SIZE - APPLE_DRAWN - margin,
    left: margin,
    right: APPLE_SIZE - APPLE_DRAWN - margin,
    background: bg,
  })
  .removeAlpha()
  .png(PNG)
  .toFile(APPLE_OUT)

console.log(TAB_OUT)
console.log(APPLE_OUT)
