import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import manifest from '@/app/manifest'
import { customProperties, resolveColour } from '@/styles/contrast'

/** Every root colour token in the global stylesheet, by name, resolved: ground → #eef7e6. */
function colourTokens(): Map<string, string> {
  const css = readFileSync('src/styles/globals.css', 'utf8')
  const baseAt = css.indexOf('@layer base')
  const declarations = customProperties(baseAt >= 0 ? css.slice(0, baseAt) : css)
  return new Map(
    Object.entries(declarations)
      .filter(([name]) => name.startsWith('--color-'))
      .map(([name, value]) => [name.slice('--color-'.length), resolveColour(value, declarations)]),
  )
}

/** A PNG file's bytes and the type of each of its chunks, in order. */
function pngFile(path: string) {
  const png = readFileSync(path)
  const chunks: string[] = []
  // After the 8-byte signature, each chunk is its data's length, its type, its data and a checksum.
  for (let at = 8; at + 8 <= png.length; at += 12 + png.readUInt32BE(at)) {
    chunks.push(png.toString('latin1', at + 4, at + 8))
  }
  return { png, chunks }
}

/** Parses a 6-digit hex colour into [r, g, b]. */
function rgbOf(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ]
}

describe('the tab icon, icon.png', () => {
  it('replaces the retired icon.svg with a 192×192 RGBA PNG of the ringed emblem', async () => {
    expect(existsSync('src/app/icon.svg')).toBe(false)
    const { png, chunks } = pngFile('src/app/icon.png')
    expect(png.subarray(0, 8)).toEqual(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'))
    expect(chunks[0]).toBe('IHDR')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([192, 192])
    // Colour type 6 is RGBA, keeping transparent corners outside the circular ring.
    expect(png[25], 'colour type').toBe(6)

    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true })
    const alphaAt = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3]
    for (const [x, y] of [
      [0, 0],
      [191, 0],
      [0, 191],
      [191, 191],
    ] as const) {
      expect(alphaAt(x, y), `corner (${x}, ${y}) alpha`).toBe(0)
    }
    expect(alphaAt(96, 96), 'centre pixel alpha').toBe(255)
  })

  it('matches public/art/emblem/emblem-ring.png resized to 192×192', async () => {
    const actual = await sharp('src/app/icon.png').ensureAlpha().raw().toBuffer()
    const expected = await sharp('public/art/emblem/emblem-ring.png')
      .resize(192, 192)
      .ensureAlpha()
      .raw()
      .toBuffer()
    expect(actual.equals(expected)).toBe(true)
  })
})

describe('the home-screen icon, apple-icon.png', () => {
  it('is a PNG 180×180', () => {
    const { png, chunks } = pngFile('src/app/apple-icon.png')
    expect(png.subarray(0, 8)).toEqual(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'))
    expect(chunks[0]).toBe('IHDR')
    // IHDR's data begins with the width and the height.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180])
  })

  it('has no transparent pixel, which iOS would show as black', () => {
    const { png, chunks } = pngFile('src/app/apple-icon.png')
    // IHDR's colour type, after the width, height and bit depth: 2 is red, green and blue, no alpha.
    expect(png[25], 'colour type').toBe(2)
    expect(chunks, 'a colour marked transparent').not.toContain('tRNS')
  })

  it('fills its outer corners with --color-chrome-ground', async () => {
    const chrome = rgbOf(colourTokens().get('chrome-ground') ?? '')
    const { data, info } = await sharp('src/app/apple-icon.png')
      .raw()
      .toBuffer({ resolveWithObject: true })
    const pixelAt = (x: number, y: number) => {
      const start = (y * info.width + x) * info.channels
      return [data[start], data[start + 1], data[start + 2]]
    }
    for (const [x, y] of [
      [0, 0],
      [179, 0],
      [0, 179],
      [179, 179],
    ] as const) {
      expect(pixelAt(x, y), `corner (${x}, ${y})`).toEqual(chrome)
    }
  })
})

describe('the web manifest', () => {
  it('is coloured with the canopy chrome theme and daylight field ground', async () => {
    const tokens = colourTokens()
    const { theme_color, background_color } = await manifest()
    expect({ theme_color, background_color }).toEqual({
      theme_color: tokens.get('chrome-ground'),
      background_color: tokens.get('ground'),
    })
  })

  it('names PNG icons that are files beside it', async () => {
    const icons = (await manifest()).icons ?? []
    expect(icons).toEqual([
      { src: '/icon.png', sizes: '192x192', type: 'image/png' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ])
    const missing = icons.map(({ src }) => src).filter((src) => !existsSync(join('src/app', src)))
    expect(missing, 'icons the manifest names that src/app doesn’t hold').toEqual([])
  })
})
