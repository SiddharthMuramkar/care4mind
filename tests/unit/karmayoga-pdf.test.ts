import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { deflateSync } from 'node:zlib'

import * as fontkitModule from '@pdf-lib/fontkit'
import { PDFDocument } from 'pdf-lib'
import { beforeAll, describe, expect, it } from 'vitest'

import { questionnaires, type QuestionnaireFormView, type QuestionnaireView } from '@/content'
import {
  KARMA_YOGA_DIMENSIONS,
  emptyBasicDetails,
  scoreKarmaYoga,
  type BasicDetails,
  type DimensionId,
  type KarmaYogaResult,
} from '@/lib/questionnaires/karmayoga-scale'
import {
  buildKarmaYogaPdfBytes,
  sanitizeForFont,
  type KarmaYogaPdfFonts,
  type KarmaYogaPdfInput,
} from '@/lib/questionnaires/karmayoga-scale/pdf'
import { woffToSfnt } from '@/lib/questionnaires/karmayoga-scale/woff'

const REGULAR_WOFF_PATH = resolve(process.cwd(), 'src/fonts/playfair/PlayfairText-Regular.woff')
const DISPLAY_WOFF_PATH = resolve(process.cwd(), 'src/fonts/playfair/PlayfairDisplay-Medium.woff')

const WOFF_SIGNATURE = 0x774f4646 // 'wOFF'
const VALID_SFNT_SIGNATURES = new Set([0x00010000, 0x4f54544f, 0x74727565])

function readFontBytes(path: string): Uint8Array {
  return new Uint8Array(readFileSync(path))
}

type FontkitRuntime = Parameters<PDFDocument['registerFontkit']>[0]

function resolveFontkit(mod: unknown): FontkitRuntime {
  if (typeof mod === 'object' && mod !== null) {
    if ('create' in mod && typeof mod.create === 'function') {
      return mod as FontkitRuntime
    }
    if ('default' in mod) {
      const inner = (mod as { default: unknown }).default
      if (
        typeof inner === 'object' &&
        inner !== null &&
        'create' in inner &&
        typeof inner.create === 'function'
      ) {
        return inner as FontkitRuntime
      }
    }
  }
  throw new Error('Unable to resolve @pdf-lib/fontkit runtime.')
}

function pdfMagic(bytes: Uint8Array): string {
  return new TextDecoder('ascii').decode(bytes.subarray(0, 5))
}

let regularWoff: Uint8Array
let displayWoff: Uint8Array
let fonts: KarmaYogaPdfFonts
let form: QuestionnaireFormView
let questionnaire: QuestionnaireView
let scoredResult: KarmaYogaResult

beforeAll(async () => {
  regularWoff = readFontBytes(REGULAR_WOFF_PATH)
  displayWoff = readFontBytes(DISPLAY_WOFF_PATH)
  fonts = { regular: regularWoff, display: displayWoff }

  const [loadedQuestionnaire, loadedForm] = await Promise.all([
    questionnaires.get('karmayoga-scale'),
    questionnaires.form('karmayoga-scale'),
  ])
  if (!loadedQuestionnaire || !loadedForm) {
    throw new Error('Expected karmayoga-scale questionnaire and form from @/content.')
  }
  questionnaire = loadedQuestionnaire
  form = loadedForm

  // Score mixed answers so High, Moderate, and Low bands all appear in the report.
  const answerByDimension: Readonly<Record<DimensionId, string>> = {
    MN: 'Never',
    SB: 'Always',
    PT: 'Neither agree nor disagree',
    SV: 'Strongly Agree',
    LS: 'Strongly Disagree',
  }
  const answers: Record<string, string> = {}
  for (const dimension of KARMA_YOGA_DIMENSIONS) {
    for (const id of dimension.itemIds) {
      answers[id] = answerByDimension[dimension.id]
    }
  }
  scoredResult = scoreKarmaYoga(form, answers)
})

describe('woffToSfnt', () => {
  it('decodes both self-hosted Playfair WOFF 1.0 fonts into valid SFNT headers', async () => {
    for (const woff of [regularWoff, displayWoff]) {
      const woffView = new DataView(woff.buffer, woff.byteOffset, woff.byteLength)
      expect(woffView.getUint32(0, false)).toBe(WOFF_SIGNATURE)
      const expectedTables = woffView.getUint16(12, false)

      const sfnt = await woffToSfnt(woff)
      expect(sfnt.byteLength).toBeGreaterThanOrEqual(12 + expectedTables * 16)

      const sfntView = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength)
      const sfntSignature = sfntView.getUint32(0, false)
      const numTables = sfntView.getUint16(4, false)
      const searchRange = sfntView.getUint16(6, false)
      const entrySelector = sfntView.getUint16(8, false)
      const rangeShift = sfntView.getUint16(10, false)

      expect(VALID_SFNT_SIGNATURES.has(sfntSignature)).toBe(true)
      expect(numTables).toBe(expectedTables)
      expect(numTables).toBeGreaterThan(0)
      expect(searchRange).toBe((1 << entrySelector) * 16)
      expect(rangeShift).toBe(numTables * 16 - searchRange)

      // OpenType requires SFNT table directory tags in ascending order.
      let previousTag = -1
      for (let i = 0; i < numTables; i += 1) {
        const tag = sfntView.getUint32(12 + i * 16, false)
        expect(tag).toBeGreaterThan(previousTag)
        previousTag = tag
      }

      // Already-decoded SFNT buffers pass through unchanged.
      expect(await woffToSfnt(sfnt)).toBe(sfnt)
    }
  })

  it('throws on bogus, truncated, or corrupted font bytes', async () => {
    await expect(woffToSfnt(new Uint8Array(0))).rejects.toThrow(/too short/i)
    await expect(woffToSfnt(new Uint8Array([0x01, 0x02, 0x03]))).rejects.toThrow(/too short/i)

    const bogusSignature = new Uint8Array(64)
    bogusSignature.set([0x4e, 0x4f, 0x50, 0x45], 0) // 'NOPE'
    await expect(woffToSfnt(bogusSignature)).rejects.toThrow(/Unsupported font signature/)

    const truncatedWoff = new Uint8Array(20)
    truncatedWoff.set([0x77, 0x4f, 0x46, 0x46], 0) // 'wOFF'
    await expect(woffToSfnt(truncatedWoff)).rejects.toThrow(/Truncated WOFF header/)

    // Valid WOFF header pointing to invalid zlib bytes for a single compressed table.
    const corruptPayload = new Uint8Array(44 + 20 + 8)
    const view = new DataView(corruptPayload.buffer)
    view.setUint32(0, WOFF_SIGNATURE, false)
    view.setUint32(4, 0x00010000, false)
    view.setUint32(8, corruptPayload.byteLength, false)
    view.setUint16(12, 1, false)
    view.setUint32(44, 0x68656164, false) // 'head'
    view.setUint32(48, 64, false) // offset
    view.setUint32(52, 8, false) // compLength
    view.setUint32(56, 32, false) // origLength (> compLength triggers inflate)
    view.setUint32(60, 0, false) // origChecksum
    corruptPayload.set([0xff, 0xff, 0xff, 0xff, 0xde, 0xad, 0xbe, 0xef], 64)
    await expect(woffToSfnt(corruptPayload)).rejects.toThrow(/Failed to decompress WOFF table/)
  })

  it('rejects truncated SFNT headers, invalid flavor/reserved, bad offsets, duplicates, overlaps, and inflation bombs', async () => {
    const makeWoff = (
      tables: ReadonlyArray<{
        tag: number
        offset: number
        compLength: number
        origLength: number
        data?: Uint8Array
      }>,
      {
        flavor = 0x00010000,
        reserved = 0,
        extraBytes = 0,
      }: { flavor?: number; reserved?: number; extraBytes?: number } = {},
    ): Uint8Array => {
      const directoryEnd = 44 + tables.length * 20
      let totalBytes = directoryEnd + extraBytes
      for (const table of tables) {
        totalBytes = Math.max(
          totalBytes,
          table.offset + (table.data?.byteLength ?? table.compLength),
        )
      }
      const bytes = new Uint8Array(totalBytes)
      const view = new DataView(bytes.buffer)
      view.setUint32(0, WOFF_SIGNATURE, false)
      view.setUint32(4, flavor, false)
      view.setUint32(8, totalBytes, false)
      view.setUint16(12, tables.length, false)
      view.setUint16(14, reserved, false)
      tables.forEach((table, index) => {
        const pos = 44 + index * 20
        view.setUint32(pos, table.tag, false)
        view.setUint32(pos + 4, table.offset, false)
        view.setUint32(pos + 8, table.compLength, false)
        view.setUint32(pos + 12, table.origLength, false)
        view.setUint32(pos + 16, 0, false)
        if (table.data) {
          bytes.set(table.data, table.offset)
        }
      })
      return bytes
    }

    // Truncated SFNT (< 12 bytes) must not pass through.
    const truncatedSfnt = new Uint8Array(8)
    new DataView(truncatedSfnt.buffer).setUint32(0, 0x00010000, false)
    await expect(woffToSfnt(truncatedSfnt)).rejects.toThrow(/Truncated SFNT header/)

    // Invalid flavor and non-zero reserved field.
    const badFlavor = makeWoff(
      [{ tag: 0x68656164, offset: 64, compLength: 4, origLength: 4, data: new Uint8Array(4) }],
      { flavor: 0x12345678 },
    )
    await expect(woffToSfnt(badFlavor)).rejects.toThrow(/unsupported SFNT flavor/)

    const badReserved = makeWoff(
      [{ tag: 0x68656164, offset: 64, compLength: 4, origLength: 4, data: new Uint8Array(4) }],
      { reserved: 1 },
    )
    await expect(woffToSfnt(badReserved)).rejects.toThrow(/reserved header field/)

    // Zero-length table whose offset points inside the header/directory.
    const zeroLenBadOffset = makeWoff([
      { tag: 0x68656164, offset: 12, compLength: 0, origLength: 0 },
    ])
    await expect(woffToSfnt(zeroLenBadOffset)).rejects.toThrow(/overlaps header or table directory/)

    // Duplicate table tags.
    const duplicateTags = makeWoff([
      { tag: 0x68656164, offset: 84, compLength: 4, origLength: 4, data: new Uint8Array(4) },
      { tag: 0x68656164, offset: 88, compLength: 4, origLength: 4, data: new Uint8Array(4) },
    ])
    await expect(woffToSfnt(duplicateTags)).rejects.toThrow(/duplicate table tag/)

    // Overlapping table byte ranges.
    const overlappingTables = makeWoff([
      { tag: 0x68656164, offset: 84, compLength: 8, origLength: 8, data: new Uint8Array(8) },
      { tag: 0x68686561, offset: 88, compLength: 8, origLength: 8, data: new Uint8Array(8) },
    ])
    await expect(woffToSfnt(overlappingTables)).rejects.toThrow(/overlaps another table/)

    // Reconstructed SFNT exceeding 16 MiB cap rejected before inflating.
    const oversizedSfnt = makeWoff([
      {
        tag: 0x68656164,
        offset: 64,
        compLength: 4,
        origLength: 17 * 1024 * 1024,
        data: new Uint8Array(4),
      },
    ])
    await expect(woffToSfnt(oversizedSfnt)).rejects.toThrow(/exceeds maximum allowed size/)

    // Zlib stream decompressing beyond declared origLength is aborted during streaming inflate.
    const bombBytes = new Uint8Array(deflateSync(new Uint8Array(64 * 1024)))
    const declaredOrig = Math.max(bombBytes.byteLength + 16, 256)
    const bombWoff = makeWoff([
      {
        tag: 0x68656164,
        offset: 64,
        compLength: bombBytes.byteLength,
        origLength: declaredOrig,
        data: bombBytes,
      },
    ])
    await expect(woffToSfnt(bombWoff)).rejects.toThrow(/Failed to decompress WOFF table/)
  })
})

describe('buildKarmaYogaPdfBytes', () => {
  const sampleLimitations = () => ({
    heading: 'What this is not',
    lead: 'Draft wording. The Psychology expert has not reviewed these limitations yet.',
    items: questionnaire.limitations?.items ?? [
      'This is a reflection exercise, not a clinical test.',
    ],
  })

  const sampleCitation =
    'Navare, A. V., & Pandey, A. (2022). Karma Yoga: Scale development and studies of the impact on positive psychological outcomes at the workplace. International Journal of Cross Cultural Management, 22(2), 271–299. https://doi.org/10.1177/14705958221111239'

  it('builds a valid multi-page PDF with Sanskrit diacritics and out-of-subset characters (emoji & CJK)', async () => {
    const details: BasicDetails = {
      name: 'Ānand Śarmā (Phalāśā Tyāga · Lokasaṃgraha)',
      email: 'anand.sharma@example.org',
      age: '34',
      gender: 'Non-binary',
      organization: 'Care4Mind 🧘 禅 Research Institute',
      experienceYears: '9.5',
      date: '2026-12-17',
    }

    const input: KarmaYogaPdfInput = {
      result: scoredResult,
      details,
      title: questionnaire.title,
      limitations: sampleLimitations(),
      sourceCitation: sampleCitation,
      generatedDate: '2026-12-17',
    }

    const bytes = await buildKarmaYogaPdfBytes(input, fonts)

    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(pdfMagic(bytes)).toBe('%PDF-')
    expect(bytes.byteLength).toBeGreaterThan(10_000)

    const loaded = await PDFDocument.load(bytes)
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(3)
    expect(loaded.getAuthor()).toBe('Care4Mind')
    expect(loaded.getTitle()).toContain('KarmaYoga Scale')

    for (const page of loaded.getPages()) {
      const { width, height } = page.getSize()
      expect(width).toBeCloseTo(595.28, 1)
      expect(height).toBeCloseTo(841.89, 1)
    }
  })

  it('builds a valid multi-page PDF when BasicDetails is completely empty', async () => {
    const input: KarmaYogaPdfInput = {
      result: scoredResult,
      details: emptyBasicDetails(),
      title: questionnaire.title,
      limitations: sampleLimitations(),
      sourceCitation: sampleCitation,
      generatedDate: '2026-12-17',
    }

    const bytes = await buildKarmaYogaPdfBytes(input, fonts)

    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(pdfMagic(bytes)).toBe('%PDF-')
    expect(bytes.byteLength).toBeGreaterThan(10_000)

    const loaded = await PDFDocument.load(bytes)
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(3)
  })

  it('sanitizes out-of-subset characters while preserving Sanskrit IAST glyphs supported by Playfair', async () => {
    const sfnt = await woffToSfnt(regularWoff)
    const doc = await PDFDocument.create()
    doc.registerFontkit(resolveFontkit(fontkitModule))
    const embedded = await doc.embedFont(sfnt, { subset: true })

    const sanitized = sanitizeForFont(
      'Phalāśā Tyāga · Lokasaṃgraha · kṛ\r\nOrg:\t🧘 禅\u200b',
      embedded,
    )
    expect(sanitized).toContain('Phalāśā Tyāga')
    expect(sanitized).toContain('Lokasaṃgraha')
    expect(sanitized).toContain('kṛ')
    expect(sanitized).not.toContain('🧘')
    expect(sanitized).not.toContain('禅')
    expect(sanitized).not.toContain('\u200b')
    expect(() => embedded.widthOfTextAtSize(sanitized.replace(/\n/g, ' '), 10)).not.toThrow()

    // Noncharacters (including cmap sentinel U+FFFF), soft hyphen, and bidi/format invisibles
    // must be dropped rather than passing through or emitting '?'; U+2028/U+2029 normalize to \n.
    const edgeInput = 'A\uffff\ufdd0\u00ad\u034f\u061c\u180e\u2066B\u2028C\u2029D'
    expect(sanitizeForFont(edgeInput, embedded)).toBe('AB\nC\nD')
  })

  it('bounds extreme BasicDetails, skips invisible-only details, and strips newlines from generatedDate', async () => {
    const emptyBytes = await buildKarmaYogaPdfBytes(
      {
        result: scoredResult,
        details: emptyBasicDetails(),
        title: questionnaire.title,
        limitations: sampleLimitations(),
        sourceCitation: sampleCitation,
        generatedDate: '2026-12-17',
      },
      fonts,
    )
    const emptyLoaded = await PDFDocument.load(emptyBytes)

    // Invisible-only details should produce the same page count without drawing empty detail rows.
    const invisibleDetails: BasicDetails = {
      name: '\u0000\u200b\ufeff\u00ad\uffff',
      email: '\u2066\u2069',
      age: '\u034f',
      gender: '\u061c',
      organization: '\u180e',
      experienceYears: '\u200c',
      date: '\u200d',
    }
    const invisibleBytes = await buildKarmaYogaPdfBytes(
      {
        result: scoredResult,
        details: invisibleDetails,
        title: questionnaire.title,
        limitations: sampleLimitations(),
        sourceCitation: sampleCitation,
        generatedDate: '2026-12-17\nExtra line\u2028Ignored break',
      },
      fonts,
    )
    const invisibleLoaded = await PDFDocument.load(invisibleBytes)
    expect(invisibleLoaded.getPageCount()).toBe(emptyLoaded.getPageCount())

    // Extreme multi-thousand-character BasicDetails must be bounded cleanly without overflowing pages.
    const hugeDetails: BasicDetails = {
      name: 'Ānand '.repeat(600),
      email: 'long.address+'.repeat(200) + '@example.org',
      age: '9'.repeat(5000),
      gender: 'Non-binary '.repeat(100),
      organization: 'Care4Mind Institute '.repeat(200),
      experienceYears: '1'.repeat(2000),
      date: '2026-12-17 '.repeat(50),
    }
    const hugeBytes = await buildKarmaYogaPdfBytes(
      {
        result: scoredResult,
        details: hugeDetails,
        title: questionnaire.title,
        limitations: sampleLimitations(),
        sourceCitation: sampleCitation,
        generatedDate: '2026-12-17\nInjected line',
      },
      fonts,
    )
    const hugeLoaded = await PDFDocument.load(hugeBytes)
    expect(hugeLoaded.getPageCount()).toBeGreaterThanOrEqual(3)
    expect(hugeLoaded.getPageCount()).toBeLessThanOrEqual(emptyLoaded.getPageCount() + 2)
  })
})
