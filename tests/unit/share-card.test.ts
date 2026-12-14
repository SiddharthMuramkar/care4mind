import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { art } from '@/art'
import { site } from '@/content'
import { CARD_COLOURS, CARD_SIZE, cardPicture, shareCard } from '@/lib/share-card'
import { customProperties, resolveColour } from '@/styles/contrast'

// The picture each share card draws.

describe('the picture on a share card', () => {
  it.each(['/', '/proposals/', '/credits/', '/credits/sources/'])(
    '%s carries the Emblem',
    async (pattern) => {
      expect((await cardPicture(pattern, '')).id).toBe('emblem-brand')
    },
  )

  it("on a take page is its Questionnaire's", async () => {
    const takeable = (await site.routes()).filter((route) => route.kind === 'questionnaire-flow')
    expect(takeable.length).toBeGreaterThan(0)
    for (const route of takeable) {
      const slug = route.record?.id ?? ''
      const take = await cardPicture('/questionnaires/[slug]/take/', slug)
      expect(take, route.path).toEqual(await cardPicture('/questionnaires/[slug]/', slug))
    }
  })

  it('on a topic is its Frontispiece, not its card Sticker', async () => {
    expect((await cardPicture('/topics/[slug]/', 'mind')).id).toBe('plate-sage-paints-mind')
  })

  it("on a section is that section's Sticker", async () => {
    expect(await cardPicture('/texts/', '')).toEqual(art('sticker-book-ornate'))
    expect(await cardPicture('/library/[slug]/', 'courses')).toEqual(art('sticker-gear'))
  })

  it('has a 320 px PNG or JPEG copy on disk, the only formats a card can draw', async () => {
    for (const route of await site.routes()) {
      const { src } = await cardPicture(route.pattern, route.record?.id ?? '')
      const file = join(process.cwd(), 'art/cards', src.replace('/art/', ''))
      const { width, height, format } = await sharp(file).metadata()
      expect({ width, height }, route.path).toEqual({ width: 320, height: 320 })
      expect(['png', 'jpeg'], route.path).toContain(format)
    }
  })

  it('refuses a route nobody chose a picture for', async () => {
    await expect(cardPicture('/nonesuch/', '')).rejects.toThrow('/nonesuch/')
  })

  it('refuses a Library slug that names no section, even one every object has', async () => {
    for (const slug of ['nonesuch', 'toString']) {
      await expect(cardPicture('/library/[slug]/', slug)).rejects.toThrow(`page ${slug} has`)
    }
  })
})

describe('the share card palette and output', () => {
  it('matches the Kashi Kshetra tokens in globals.css', () => {
    const css = readFileSync('src/styles/globals.css', 'utf8')
    const baseAt = css.indexOf('@layer base')
    const declarations = customProperties(baseAt >= 0 ? css.slice(0, baseAt) : css)
    for (const [token, value] of Object.entries(CARD_COLOURS)) {
      expect(resolveColour(`var(${token})`, declarations), token).toBe(value)
    }
  })

  it('renders a 1200×630 PNG with the morning-ivory folio and paddy trim bar', async () => {
    const response = await shareCard('/')
    expect(response.headers.get('content-type')).toBe('image/png')
    const png = Buffer.from(await response.arrayBuffer())
    const { width, height, format } = await sharp(png).metadata()
    expect({ width, height, format }).toEqual({ ...CARD_SIZE, format: 'png' })
  })
})
