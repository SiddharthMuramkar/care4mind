import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import manifest from '@/app/manifest'
import { customProperties, resolveColour } from '@/styles/contrast'

const iconSvg = () => readFileSync('src/app/icon.svg', 'utf8')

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

/** Each <tag> element in an SVG's source, as its attributes by name. */
function elements(svg: string, tag: string): Record<string, string>[] {
  return [...svg.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'g'))].map(([, attributes = '']) =>
    Object.fromEntries(
      [...attributes.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]),
    ),
  )
}

describe('the tab icon, icon.svg', () => {
  it('draws the brain-lotus brand mark: symmetrical hemispheres, blooming lotus and calyx', () => {
    const svg = iconSvg()
    const tokens = colourTokens()
    expect(Buffer.byteLength(svg, 'utf8'), 'icon.svg stays under 3 KB').toBeLessThan(3072)
    expect(elements(svg, 'svg')).toContainEqual(
      expect.objectContaining({ 'data-brand-mark': 'brain-lotus', viewBox: '0 0 64 64' }),
    )
    expect(elements(svg, 'g')).toEqual([
      expect.objectContaining({ class: 'brain', fill: tokens.get('highlight') }),
      expect.objectContaining({ class: 'lotus', fill: tokens.get('chrome-accent') }),
      expect.objectContaining({ class: 'calyx', fill: tokens.get('chrome-ground') }),
    ])
    expect(elements(svg, 'path')).toContainEqual(expect.objectContaining({ class: 'lotus-crown' }))
    // Symmetrical composition: 2 compound brain hemispheres (5 lobes each) + 5 lotus petals + 2 calyx leaves.
    expect(elements(svg, 'path')).toHaveLength(9)
  })

  it('leaves its ground transparent, with no opaque backdrop disc or rectangle', () => {
    const svg = iconSvg()
    expect(elements(svg, 'rect'), 'backdrop rectangles in icon.svg').toHaveLength(0)
    expect(elements(svg, 'circle'), 'backdrop discs in icon.svg').toHaveLength(0)
    expect(elements(svg, 'ellipse'), 'backdrop ellipses in icon.svg').toHaveLength(0)
  })

  it('turns to coral-rose, marigold and sunlit paddy on a dark tab bar, where light fills would sink', () => {
    const svg = iconSvg()
    const tokens = colourTokens()
    expect(svg).toContain('prefers-color-scheme: dark')
    expect(svg).toContain(tokens.get('chrome-lotus'))
    expect(svg).toContain(tokens.get('chrome-accent'))
    expect(svg).toContain(tokens.get('chrome-link'))
    expect(svg).toContain(tokens.get('paddy-sun'))
  })

  it('paints only in colour tokens, as an SVG served on its own can’t read var()', () => {
    const hexes = iconSvg().match(/#[0-9a-f]{3,8}\b/gi) ?? []
    expect(hexes, 'colours in icon.svg').not.toEqual([])
    const tokens = [...colourTokens().values()]
    const strays = hexes.filter((hex) => !tokens.includes(hex.toLowerCase()))
    expect(strays, 'colours in icon.svg that aren’t --color-* tokens').toEqual([])
  })
})

/** apple-icon.png's bytes, and the type of each of its chunks, in order. */
function appleIcon() {
  const png = readFileSync('src/app/apple-icon.png')
  const chunks: string[] = []
  // After the 8-byte signature, each chunk is its data's length, its type, its data and a checksum.
  for (let at = 8; at + 8 <= png.length; at += 12 + png.readUInt32BE(at)) {
    chunks.push(png.toString('latin1', at + 4, at + 8))
  }
  return { png, chunks }
}

describe('the home-screen icon, apple-icon.png', () => {
  it('is a PNG 180×180', () => {
    const { png, chunks } = appleIcon()
    expect(png.subarray(0, 8)).toEqual(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'))
    expect(chunks[0]).toBe('IHDR')
    // IHDR's data begins with the width and the height.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180])
  })

  it('has no transparent pixel, which iOS would show as black', () => {
    const { png, chunks } = appleIcon()
    // IHDR's colour type, after the width, height and bit depth: 2 is red, green and blue, no alpha.
    expect(png[25], 'colour type').toBe(2)
    expect(chunks, 'a colour marked transparent').not.toContain('tRNS')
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

  it('names icons that are files beside it', async () => {
    const sources = ((await manifest()).icons ?? []).map(({ src }) => src)
    expect(sources).not.toEqual([])
    const missing = sources.filter((src) => !existsSync(join('src/app', src)))
    expect(missing, 'icons the manifest names that src/app doesn’t hold').toEqual([])
  })
})
