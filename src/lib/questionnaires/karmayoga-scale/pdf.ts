import * as fontkitModule from '@pdf-lib/fontkit'
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib'

import displayFontUrl from '@/fonts/playfair/PlayfairDisplay-Medium.woff'
import regularFontUrl from '@/fonts/playfair/PlayfairText-Regular.woff'

import {
  BASIC_DETAILS_MAX_LENGTH,
  bandLabel,
  boundBasicDetailValue,
  formatScore,
  hasAnyBasicDetails,
  type BasicDetails,
  type DimensionResult,
  type KarmaYogaBand,
  type KarmaYogaResult,
  type SubFactorResult,
} from './scoring'
import { woffToSfnt } from './woff'

/** Input data for building or downloading a KarmaYoga Scale PDF report. */
export interface KarmaYogaPdfInput {
  result: KarmaYogaResult
  details: BasicDetails
  title: string
  limitations?: { heading: string; lead: string; items: readonly string[] }
  sourceCitation?: string
  generatedDate: string
}

/** Raw WOFF (or SFNT) font buffers embedded into the generated PDF report. */
export interface KarmaYogaPdfFonts {
  regular: Uint8Array
  display: Uint8Array
}

// Standard 210 × 297 mm page geometry in PDF points (1 pt = 1/72 inch).
const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89
const MARGIN_X = 48
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2
const FIRST_PAGE_TOP = PAGE_HEIGHT - 44
const CONTINUATION_PAGE_TOP = PAGE_HEIGHT - 58
const CONTENT_BOTTOM = 54
const MAX_SINGLE_BOX_HEIGHT = CONTINUATION_PAGE_TOP - CONTENT_BOTTOM - 24

// Playfair vertical metrics (unitsPerEm = 1240, ascent = 1098, descent = -390, capHeight = 708).
const ASCENT_RATIO = 1098 / 1240
const DESCENT_RATIO = 390 / 1240
const CAP_HEIGHT_RATIO = 708 / 1240

// Score scale bounds and band cut-offs.
const SCALE_MIN = 1
const SCALE_MAX = 5
const LOW_CUTOFF = 2.33
const HIGH_CUTOFF = 3.67

// Kashi Kshetra editorial palette.
const COLOR_FOREST: RGB = rgb(0x1b / 255, 0x4d / 255, 0x3e / 255)
const COLOR_IVORY: RGB = rgb(0xf7 / 255, 0xf4 / 255, 0xec / 255)
const COLOR_IVORY_ALT: RGB = rgb(0xfa / 255, 0xf8 / 255, 0xf3 / 255)
const COLOR_INK: RGB = rgb(0x1f / 255, 0x24 / 255, 0x21 / 255)
const COLOR_MUTED: RGB = rgb(0x4f / 255, 0x5a / 255, 0x53 / 255)
const COLOR_BORDER: RGB = rgb(0xd5 / 255, 0xcf / 255, 0xc2 / 255)
const COLOR_TRACK: RGB = rgb(0xe6 / 255, 0xe1 / 255, 0xd6 / 255)
const COLOR_WHITE: RGB = rgb(1, 1, 1)

interface BandStyle {
  readonly fg: RGB
  readonly bg: RGB
  readonly border: RGB
}

const BAND_STYLES: Readonly<Record<KarmaYogaBand, BandStyle>> = {
  high: {
    fg: rgb(0x1b / 255, 0x4d / 255, 0x3e / 255),
    bg: rgb(0xe3 / 255, 0xef / 255, 0xe9 / 255),
    border: rgb(0xb7 / 255, 0xd5 / 255, 0xc8 / 255),
  },
  moderate: {
    fg: rgb(0x7a / 255, 0x4f / 255, 0x0b / 255),
    bg: rgb(0xf7 / 255, 0xee / 255, 0xdb / 255),
    border: rgb(0xdf / 255, 0xc8 / 255, 0x9b / 255),
  },
  low: {
    fg: rgb(0x6b / 255, 0x42 / 255, 0x36 / 255),
    bg: rgb(0xf4 / 255, 0xe7 / 255, 0xe2 / 255),
    border: rgb(0xd9 / 255, 0xbe / 255, 0xb4 / 255),
  },
}

const SYMBOL_FALLBACKS: ReadonlyMap<number, string> = new Map([
  [0x2264, '<='], // ≤
  [0x2265, '>='], // ≥
  [0x2260, '!='], // ≠
  [0x2192, '->'], // →
  [0x2190, '<-'], // ←
  [0x2194, '<->'], // ↔
  [0x221e, 'infinity'], // ∞
  [0x00b0, ' deg'], // °
])

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const NUMERIC_PATTERN = /^\d+(?:\.\d+)?$/
const COMBINING_MARKS_PATTERN = /\p{Mark}/gu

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
  throw new Error('Unable to initialize @pdf-lib/fontkit runtime.')
}

const characterSetCache = new WeakMap<PDFFont, ReadonlySet<number>>()

function characterSetOf(font: PDFFont): ReadonlySet<number> {
  let set = characterSetCache.get(font)
  if (!set) {
    set = new Set(font.getCharacterSet())
    characterSetCache.set(font, set)
  }
  return set
}

function isDroppedControlOrInvisible(codePoint: number): boolean {
  return (
    (codePoint >= 0x00 && codePoint <= 0x1f && codePoint !== 0x0a) ||
    (codePoint >= 0x7f && codePoint <= 0x9f) ||
    codePoint === 0x00ad ||
    codePoint === 0x034f ||
    codePoint === 0x061c ||
    codePoint === 0x180e ||
    (codePoint >= 0x200b && codePoint <= 0x200f) ||
    (codePoint >= 0x202a && codePoint <= 0x202e) ||
    (codePoint >= 0x2060 && codePoint <= 0x206f) ||
    (codePoint >= 0xfdd0 && codePoint <= 0xfdef) ||
    (codePoint >= 0xfe00 && codePoint <= 0xfe0f) ||
    codePoint === 0xfeff ||
    (codePoint & 0xffff) >= 0xfffe ||
    (codePoint >= 0xe0100 && codePoint <= 0xe01ef)
  )
}

function isAlternateSpace(codePoint: number): boolean {
  return (
    codePoint === 0x00a0 ||
    (codePoint >= 0x2000 && codePoint <= 0x200a) ||
    codePoint === 0x202f ||
    codePoint === 0x205f ||
    codePoint === 0x3000
  )
}

/**
 * Sanitize text for safe rendering with an embedded subsetted `PDFFont`.
 *
 * Normalizes to NFC, converts `\r\n`/`\r` to `\n` and `\t` to space, drops control and
 * zero-width characters, preserves supported Unicode glyphs (including IAST diacritics),
 * and falls back via NFKD base-character stripping or `'?'` for unsupported code points
 * so `PDFPage.drawText()` never throws.
 */
export function sanitizeForFont(text: string, font: PDFFont): string {
  const charSet = characterSetOf(font)
  const normalized = text
    .replace(/\r\n?|\u2028|\u2029/g, '\n')
    .replace(/\t/g, ' ')
    .normalize('NFC')
  const fallbackChar = charSet.has(0x3f) ? '?' : ''
  const spaceChar = charSet.has(0x20) ? ' ' : ''
  let output = ''

  for (const ch of normalized) {
    if (ch === '\n') {
      output += '\n'
      continue
    }

    const codePoint = ch.codePointAt(0)
    if (codePoint === undefined || isDroppedControlOrInvisible(codePoint)) {
      continue
    }

    if (isAlternateSpace(codePoint)) {
      output += spaceChar
      continue
    }

    if (charSet.has(codePoint)) {
      output += ch
      continue
    }

    const mapped = SYMBOL_FALLBACKS.get(codePoint)
    if (mapped !== undefined) {
      for (const piece of mapped) {
        const pieceCp = piece.codePointAt(0)
        if (pieceCp !== undefined && charSet.has(pieceCp)) {
          output += piece
        }
      }
      continue
    }

    // Drop standalone unsupported combining marks rather than emitting placeholder '?'.
    if (/^\p{Mark}$/u.test(ch)) {
      continue
    }

    const stripped = ch.normalize('NFKD').replace(COMBINING_MARKS_PATTERN, '')
    let emitted = ''
    for (const baseCh of stripped) {
      const baseCp = baseCh.codePointAt(0)
      if (baseCp !== undefined && charSet.has(baseCp)) {
        emitted += baseCh
      }
    }

    output += emitted.length > 0 ? emitted : fallbackChar
  }

  return output
}

function measureWidth(text: string, font: PDFFont, size: number): number {
  if (text.length === 0) return 0
  return font.widthOfTextAtSize(text, size)
}

function splitLongToken(token: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const chars = Array.from(token)
  const chunks: string[] = []
  let current = ''

  for (const ch of chars) {
    const candidate = current + ch
    if (current.length > 0 && measureWidth(candidate, font, size) > maxWidth) {
      chunks.push(current)
      current = ch
    } else {
      current = candidate
    }
  }

  if (current.length > 0) {
    chunks.push(current)
  }

  return chunks
}

function wrapSingleLine(line: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const trimmed = line.trim()
  if (trimmed.length === 0) return []

  const safeWidth = Math.max(maxWidth, size)
  const words = trimmed.split(/\s+/)
  const wrapped: string[] = []
  let current = ''

  for (const word of words) {
    if (measureWidth(word, font, size) > safeWidth) {
      if (current.length > 0) {
        wrapped.push(current)
        current = ''
      }
      const chunks = splitLongToken(word, font, size, safeWidth)
      for (let i = 0; i < chunks.length - 1; i += 1) {
        const chunk = chunks[i]
        if (chunk !== undefined) wrapped.push(chunk)
      }
      current = chunks[chunks.length - 1] ?? ''
      continue
    }

    const candidate = current.length > 0 ? `${current} ${word}` : word
    if (measureWidth(candidate, font, size) <= safeWidth) {
      current = candidate
    } else {
      if (current.length > 0) wrapped.push(current)
      current = word
    }
  }

  if (current.length > 0) {
    wrapped.push(current)
  }

  return wrapped
}

/**
 * Word-wrap text into paragraphs of lines fitting within `maxWidth`.
 * Handles explicit paragraph breaks (`\n\n`), line breaks (`\n`), and long unbroken tokens.
 */
function wrapParagraphs(text: string, font: PDFFont, size: number, maxWidth: number): string[][] {
  const clean = sanitizeForFont(text, font)
  const rawParagraphs = clean.split(/\n\s*\n/)
  const paragraphs: string[][] = []

  for (const rawParagraph of rawParagraphs) {
    const lines: string[] = []
    for (const rawLine of rawParagraph.split('\n')) {
      const wrapped = wrapSingleLine(rawLine, font, size, maxWidth)
      lines.push(...wrapped)
    }
    if (lines.length > 0) {
      paragraphs.push(lines)
    }
  }

  return paragraphs
}

function wrapFlat(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = sanitizeForFont(text, font).replace(/\n+/g, ' ')
  return wrapSingleLine(clean, font, size, maxWidth)
}

function paragraphsHeight(
  paragraphs: readonly (readonly string[])[],
  lineHeight: number,
  paragraphGap: number,
): number {
  if (paragraphs.length === 0) return 0
  let total = 0
  for (let i = 0; i < paragraphs.length; i += 1) {
    const lines = paragraphs[i]
    if (!lines) continue
    total += lines.length * lineHeight
    if (i < paragraphs.length - 1) total += paragraphGap
  }
  return total
}

function baselineForLineTop(lineTop: number, size: number, lineHeight: number): number {
  const ascent = size * ASCENT_RATIO
  const descent = size * DESCENT_RATIO
  const extraLeading = Math.max(0, lineHeight - (ascent + descent))
  return lineTop - ascent - extraLeading / 2
}

function centeredBaseline(boxBottom: number, boxHeight: number, size: number): number {
  return boxBottom + (boxHeight - size * CAP_HEIGHT_RATIO) / 2
}

function formatWithUnit(value: string, singular: string, plural: string): string {
  const trimmed = value.trim()
  if (!NUMERIC_PATTERN.test(trimmed)) return trimmed
  const parsed = Number(trimmed)
  return `${trimmed} ${parsed === 1 ? singular : plural}`
}

function buildReportTitle(rawTitle: string): string {
  const trimmed = rawTitle.trim()
  if (trimmed.length === 0) {
    return 'KarmaYoga Scale (KYM Scale) — Results Report'
  }
  if (/KYM\s+Scale/i.test(trimmed)) {
    return `${trimmed} — Results Report`
  }
  return `${trimmed} (KYM Scale) — Results Report`
}

function resolveReportDate(generatedDate: string): string {
  const trimmed = generatedDate.trim()
  const match = ISO_DATE_PATTERN.exec(trimmed)
  if (match) {
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const parsed = new Date(Date.UTC(year, month - 1, day))
    if (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    ) {
      return trimmed
    }
  }

  const now = new Date()
  const yyyy = String(now.getFullYear())
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

interface Fonts {
  readonly regular: PDFFont
  readonly display: PDFFont
}

/** Stateful top-down page cursor with orphan-safe pagination helpers. */
class PdfLayout {
  readonly doc: PDFDocument
  readonly fonts: Fonts
  readonly pages: PDFPage[] = []
  page: PDFPage
  y: number
  private atFreshPageTop: boolean

  constructor(doc: PDFDocument, fonts: Fonts) {
    this.doc = doc
    this.fonts = fonts
    this.page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    this.pages.push(this.page)
    this.y = FIRST_PAGE_TOP
    this.atFreshPageTop = true
  }

  addPage(): PDFPage {
    this.page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
    this.pages.push(this.page)
    this.y = CONTINUATION_PAGE_TOP
    this.atFreshPageTop = true
    return this.page
  }

  /** Advance to a fresh page when less than `neededHeight` remains above the footer margin. */
  ensureSpace(neededHeight: number): boolean {
    if (this.y - neededHeight < CONTENT_BOTTOM) {
      this.addPage()
      return true
    }
    return false
  }

  /** Add vertical spacing unless the cursor is already at the top of a fresh page. */
  gap(points: number): void {
    if (this.atFreshPageTop) return
    this.y -= points
  }

  /** Mark that content has been drawn on the current page. */
  markDrawn(): void {
    this.atFreshPageTop = false
  }

  drawSafeText(
    text: string,
    options: {
      x: number
      y: number
      font: PDFFont
      size: number
      color: RGB
      align?: 'left' | 'right' | 'center'
      maxWidth?: number
    },
  ): void {
    const clean = sanitizeForFont(text, options.font).replace(/\n+/g, ' ')
    if (clean.length === 0) return

    let drawX = options.x
    if (options.align === 'right') {
      drawX = options.x - measureWidth(clean, options.font, options.size)
    } else if (options.align === 'center') {
      drawX = options.x - measureWidth(clean, options.font, options.size) / 2
    }

    this.page.drawText(clean, {
      x: drawX,
      y: options.y,
      font: options.font,
      size: options.size,
      color: options.color,
    })
    this.markDrawn()
  }

  /** Draw wrapped paragraphs flowing cleanly across page breaks. */
  drawFlowingParagraphs(
    paragraphs: readonly (readonly string[])[],
    options: {
      x: number
      font: PDFFont
      size: number
      lineHeight: number
      color: RGB
      paragraphGap?: number
      leftRule?: { x: number; thickness: number; color: RGB }
    },
  ): void {
    const paragraphGap = options.paragraphGap ?? 6
    const { leftRule } = options

    for (let pIndex = 0; pIndex < paragraphs.length; pIndex += 1) {
      const lines = paragraphs[pIndex]
      if (!lines || lines.length === 0) continue

      if (pIndex > 0) {
        if (this.y - (paragraphGap + options.lineHeight) < CONTENT_BOTTOM) {
          this.addPage()
        } else {
          if (leftRule) {
            this.page.drawLine({
              start: { x: leftRule.x, y: this.y },
              end: { x: leftRule.x, y: this.y - paragraphGap },
              thickness: leftRule.thickness,
              color: leftRule.color,
            })
          }
          this.y -= paragraphGap
        }
      }

      for (const line of lines) {
        this.ensureSpace(options.lineHeight)
        const lineTop = this.y
        const baseline = baselineForLineTop(lineTop, options.size, options.lineHeight)
        this.drawSafeText(line, {
          x: options.x,
          y: baseline,
          font: options.font,
          size: options.size,
          color: options.color,
        })
        if (leftRule) {
          this.page.drawLine({
            start: { x: leftRule.x, y: lineTop },
            end: { x: leftRule.x, y: lineTop - options.lineHeight },
            thickness: leftRule.thickness,
            color: leftRule.color,
          })
        }
        this.y -= options.lineHeight
      }
    }
  }

  /** Draw a section heading with an editorial forest-green accent hairline underneath. */
  drawSectionHeading(title: string, keepWithHeight: number): void {
    const headingHeight = 22
    const ruleGap = 10
    this.ensureSpace(headingHeight + ruleGap + keepWithHeight)

    const baseline = baselineForLineTop(this.y, 13.5, headingHeight)
    this.drawSafeText(title, {
      x: MARGIN_X,
      y: baseline,
      font: this.fonts.display,
      size: 13.5,
      color: COLOR_FOREST,
    })
    this.y -= headingHeight

    // Hairline border across the full column with a forest-green lead accent.
    const ruleY = this.y + 3
    this.page.drawLine({
      start: { x: MARGIN_X, y: ruleY },
      end: { x: PAGE_WIDTH - MARGIN_X, y: ruleY },
      thickness: 0.6,
      color: COLOR_BORDER,
    })
    this.page.drawLine({
      start: { x: MARGIN_X, y: ruleY },
      end: { x: MARGIN_X + 44, y: ruleY },
      thickness: 1.8,
      color: COLOR_FOREST,
    })
    this.y -= ruleGap
  }

  /** Draw a band badge aligned by its right edge and return its rendered width. */
  drawBandBadge(
    band: KarmaYogaBand,
    options: {
      rightX?: number
      leftX?: number
      bottomY: number
      height: number
      fontSize: number
      padX?: number
    },
  ): number {
    const label = bandLabel(band)
    const style = BAND_STYLES[band]
    const padX = options.padX ?? 9
    const textWidth = measureWidth(label, this.fonts.display, options.fontSize)
    const width = textWidth + padX * 2
    const x =
      options.leftX !== undefined ? options.leftX : (options.rightX ?? MARGIN_X + width) - width

    this.page.drawRectangle({
      x,
      y: options.bottomY,
      width,
      height: options.height,
      color: style.bg,
      borderColor: style.border,
      borderWidth: 0.65,
    })

    this.drawSafeText(label, {
      x: x + width / 2,
      y: centeredBaseline(options.bottomY, options.height, options.fontSize),
      font: this.fonts.display,
      size: options.fontSize,
      color: style.fg,
      align: 'center',
    })

    return width
  }

  /** Draw a static 1.00–5.00 horizontal scale bar with 2.33 and 3.67 threshold ticks. */
  drawScaleBar(options: {
    x: number
    bottomY: number
    width: number
    height: number
    score: number
    band: KarmaYogaBand
    showTickLabels?: boolean
  }): void {
    const { x, bottomY, width, height, score, band, showTickLabels = false } = options
    const clamped = Math.max(SCALE_MIN, Math.min(SCALE_MAX, score))
    const fraction = (clamped - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)
    const style = BAND_STYLES[band]

    // Track
    this.page.drawRectangle({
      x,
      y: bottomY,
      width,
      height,
      color: COLOR_TRACK,
      borderColor: COLOR_BORDER,
      borderWidth: 0.5,
    })

    // Fill (at least a slim marker even at 1.00 so the position remains visible)
    const fillWidth = Math.max(2.5, width * fraction)
    this.page.drawRectangle({
      x,
      y: bottomY,
      width: Math.min(width, fillWidth),
      height,
      color: style.fg,
    })

    // Threshold ticks at 2.33 and 3.67
    const tickOverhang = showTickLabels ? 2 : 1.5
    for (const cutoff of [LOW_CUTOFF, HIGH_CUTOFF]) {
      const tickX = x + width * ((cutoff - SCALE_MIN) / (SCALE_MAX - SCALE_MIN))
      this.page.drawLine({
        start: { x: tickX, y: bottomY - tickOverhang },
        end: { x: tickX, y: bottomY + height + tickOverhang },
        thickness: 0.75,
        color: COLOR_MUTED,
      })
    }

    if (showTickLabels) {
      const labelY = bottomY - 11
      this.drawSafeText('1.00', {
        x,
        y: labelY,
        font: this.fonts.regular,
        size: 7.5,
        color: COLOR_MUTED,
        align: 'left',
      })
      this.drawSafeText('2.33', {
        x: x + width * ((LOW_CUTOFF - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)),
        y: labelY,
        font: this.fonts.regular,
        size: 7.5,
        color: COLOR_MUTED,
        align: 'center',
      })
      this.drawSafeText('3.67', {
        x: x + width * ((HIGH_CUTOFF - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)),
        y: labelY,
        font: this.fonts.regular,
        size: 7.5,
        color: COLOR_MUTED,
        align: 'center',
      })
      this.drawSafeText('5.00', {
        x: x + width,
        y: labelY,
        font: this.fonts.regular,
        size: 7.5,
        color: COLOR_MUTED,
        align: 'right',
      })
    }

    this.markDrawn()
  }
}

function drawTitleBanner(layout: PdfLayout, input: KarmaYogaPdfInput, reportTitle: string): void {
  const { fonts } = layout

  // Top forest-green editorial accent bar
  layout.page.drawRectangle({
    x: MARGIN_X,
    y: layout.y - 3,
    width: CONTENT_WIDTH,
    height: 3,
    color: COLOR_FOREST,
  })
  layout.y -= 15

  // Kicker left + generated date right
  const kickerLineHeight = 14
  const kickerBaseline = baselineForLineTop(layout.y, 10, kickerLineHeight)
  layout.drawSafeText('Care4Mind', {
    x: MARGIN_X,
    y: kickerBaseline,
    font: fonts.display,
    size: 10,
    color: COLOR_FOREST,
  })
  const displayDate = boundBasicDetailValue(
    input.generatedDate.trim(),
    BASIC_DETAILS_MAX_LENGTH.date,
  )
  layout.drawSafeText(`Generated: ${displayDate}`, {
    x: PAGE_WIDTH - MARGIN_X,
    y: kickerBaseline,
    font: fonts.regular,
    size: 9,
    color: COLOR_MUTED,
    align: 'right',
  })
  layout.y -= kickerLineHeight + 4

  // Report main title (wrapped safely in case of custom long titles)
  const titleLines = wrapFlat(reportTitle, fonts.display, 19.5, CONTENT_WIDTH)
  const titleLineHeight = 24
  for (const line of titleLines) {
    layout.drawSafeText(line, {
      x: MARGIN_X,
      y: baselineForLineTop(layout.y, 19.5, titleLineHeight),
      font: fonts.display,
      size: 19.5,
      color: COLOR_INK,
    })
    layout.y -= titleLineHeight
  }

  // Subtle double accent rule beneath the banner
  layout.y -= 6
  layout.page.drawLine({
    start: { x: MARGIN_X, y: layout.y },
    end: { x: PAGE_WIDTH - MARGIN_X, y: layout.y },
    thickness: 0.75,
    color: COLOR_FOREST,
  })
  layout.page.drawLine({
    start: { x: MARGIN_X, y: layout.y - 2.5 },
    end: { x: PAGE_WIDTH - MARGIN_X, y: layout.y - 2.5 },
    thickness: 0.4,
    color: COLOR_BORDER,
  })
  layout.y -= 16
}

interface DetailEntry {
  readonly label: string
  readonly value: string
}

function collectDetailEntries(details: BasicDetails): DetailEntry[] {
  const name = boundBasicDetailValue(details.name.trim(), BASIC_DETAILS_MAX_LENGTH.name)
  const email = boundBasicDetailValue(details.email.trim(), BASIC_DETAILS_MAX_LENGTH.email)
  const date = boundBasicDetailValue(details.date.trim(), BASIC_DETAILS_MAX_LENGTH.date)
  const age = boundBasicDetailValue(details.age.trim(), BASIC_DETAILS_MAX_LENGTH.age)
  const gender = boundBasicDetailValue(details.gender.trim(), BASIC_DETAILS_MAX_LENGTH.gender)
  const organization = boundBasicDetailValue(
    details.organization.trim(),
    BASIC_DETAILS_MAX_LENGTH.organization,
  )
  const experienceYears = boundBasicDetailValue(
    details.experienceYears.trim(),
    BASIC_DETAILS_MAX_LENGTH.experienceYears,
  )
  const candidates: readonly DetailEntry[] = [
    { label: 'Name', value: name },
    { label: 'Email', value: email },
    { label: 'Date', value: date },
    { label: 'Age', value: formatWithUnit(age, 'year', 'years') },
    { label: 'Gender', value: gender },
    { label: 'Current Organization', value: organization },
    {
      label: 'Total Work Experience',
      value: formatWithUnit(experienceYears, 'year', 'years'),
    },
  ]
  return candidates.filter((entry) => entry.value.length > 0)
}

function drawRespondentDetails(layout: PdfLayout, details: BasicDetails): void {
  if (!hasAnyBasicDetails(details)) return

  const entries = collectDetailEntries(details)
  if (entries.length === 0) return

  const { fonts } = layout
  const padX = 14
  const padTop = 10
  const padBottom = 10
  const colGap = 18
  const innerWidth = CONTENT_WIDTH - padX * 2
  const colWidth = (innerWidth - colGap) / 2
  const headerHeight = 16
  const labelHeight = 11
  const valueLineHeight = 12.5
  const rowGap = 7

  const wrappedEntries = entries
    .map((entry) => ({
      label: entry.label,
      lines: wrapFlat(entry.value, fonts.regular, 9.2, colWidth),
    }))
    .filter((entry) => entry.lines.length > 0)

  if (wrappedEntries.length === 0) return

  const rows: {
    left: { label: string; lines: string[] }
    right?: { label: string; lines: string[] }
    height: number
  }[] = []

  for (let i = 0; i < wrappedEntries.length; i += 2) {
    const leftEntry = wrappedEntries[i]
    if (!leftEntry) continue
    const rightEntry = wrappedEntries[i + 1]
    const maxValueLines = Math.max(1, leftEntry.lines.length, rightEntry?.lines.length ?? 0)
    const height = labelHeight + maxValueLines * valueLineHeight

    rows.push({
      left: leftEntry,
      right: rightEntry,
      height,
    })
  }

  let contentHeight = headerHeight + 4
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]
    if (!row) continue
    contentHeight += row.height
    if (i < rows.length - 1) contentHeight += rowGap
  }

  const boxHeight = padTop + contentHeight + padBottom

  if (boxHeight <= MAX_SINGLE_BOX_HEIGHT) {
    layout.ensureSpace(boxHeight)

    const boxTop = layout.y
    const boxBottom = boxTop - boxHeight

    layout.page.drawRectangle({
      x: MARGIN_X,
      y: boxBottom,
      width: CONTENT_WIDTH,
      height: boxHeight,
      color: COLOR_IVORY,
      borderColor: COLOR_BORDER,
      borderWidth: 0.65,
    })
    layout.page.drawRectangle({
      x: MARGIN_X,
      y: boxBottom,
      width: 2.5,
      height: boxHeight,
      color: COLOR_FOREST,
    })

    let cursorY = boxTop - padTop
    layout.drawSafeText('Respondent Details', {
      x: MARGIN_X + padX,
      y: baselineForLineTop(cursorY, 10, headerHeight),
      font: fonts.display,
      size: 10,
      color: COLOR_FOREST,
    })
    cursorY -= headerHeight + 4

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i]
      if (!row) continue

      const drawCell = (cell: { label: string; lines: string[] }, cellX: number) => {
        layout.drawSafeText(cell.label, {
          x: cellX,
          y: baselineForLineTop(cursorY, 7.8, labelHeight),
          font: fonts.regular,
          size: 7.8,
          color: COLOR_MUTED,
        })
        let lineY = cursorY - labelHeight
        for (const line of cell.lines) {
          layout.drawSafeText(line, {
            x: cellX,
            y: baselineForLineTop(lineY, 9.2, valueLineHeight),
            font: fonts.regular,
            size: 9.2,
            color: COLOR_INK,
          })
          lineY -= valueLineHeight
        }
      }

      drawCell(row.left, MARGIN_X + padX)
      if (row.right) {
        drawCell(row.right, MARGIN_X + padX + colWidth + colGap)
      }

      cursorY -= row.height + (i < rows.length - 1 ? rowGap : 0)
    }

    layout.y = boxBottom
  } else {
    // Multi-page fallback when wrapped details exceed a single page height.
    const drawFlowingEntry = (cell: { label: string; lines: string[] }) => {
      layout.ensureSpace(labelHeight + valueLineHeight)
      const labelTop = layout.y
      layout.drawSafeText(cell.label, {
        x: MARGIN_X + padX,
        y: baselineForLineTop(labelTop, 7.8, labelHeight),
        font: fonts.regular,
        size: 7.8,
        color: COLOR_MUTED,
      })
      layout.page.drawLine({
        start: { x: MARGIN_X + 1.25, y: labelTop },
        end: { x: MARGIN_X + 1.25, y: labelTop - labelHeight },
        thickness: 2.5,
        color: COLOR_FOREST,
      })
      layout.y -= labelHeight

      for (const line of cell.lines) {
        layout.ensureSpace(valueLineHeight)
        const lineTop = layout.y
        layout.drawSafeText(line, {
          x: MARGIN_X + padX,
          y: baselineForLineTop(lineTop, 9.2, valueLineHeight),
          font: fonts.regular,
          size: 9.2,
          color: COLOR_INK,
        })
        layout.page.drawLine({
          start: { x: MARGIN_X + 1.25, y: lineTop },
          end: { x: MARGIN_X + 1.25, y: lineTop - valueLineHeight },
          thickness: 2.5,
          color: COLOR_FOREST,
        })
        layout.y -= valueLineHeight
      }
      layout.gap(rowGap)
    }

    layout.ensureSpace(headerHeight + 4 + labelHeight + valueLineHeight)
    const headingTop = layout.y
    layout.drawSafeText('Respondent Details', {
      x: MARGIN_X + padX,
      y: baselineForLineTop(headingTop, 10, headerHeight),
      font: fonts.display,
      size: 10,
      color: COLOR_FOREST,
    })
    layout.page.drawLine({
      start: { x: MARGIN_X + 1.25, y: headingTop },
      end: { x: MARGIN_X + 1.25, y: headingTop - headerHeight },
      thickness: 2.5,
      color: COLOR_FOREST,
    })
    layout.y -= headerHeight + 4

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i]
      if (!row) continue
      if (row.height <= MAX_SINGLE_BOX_HEIGHT) {
        layout.ensureSpace(row.height)
        const rowTop = layout.y
        const drawCell = (cell: { label: string; lines: string[] }, cellX: number) => {
          layout.drawSafeText(cell.label, {
            x: cellX,
            y: baselineForLineTop(rowTop, 7.8, labelHeight),
            font: fonts.regular,
            size: 7.8,
            color: COLOR_MUTED,
          })
          let lineY = rowTop - labelHeight
          for (const line of cell.lines) {
            layout.drawSafeText(line, {
              x: cellX,
              y: baselineForLineTop(lineY, 9.2, valueLineHeight),
              font: fonts.regular,
              size: 9.2,
              color: COLOR_INK,
            })
            lineY -= valueLineHeight
          }
        }
        drawCell(row.left, MARGIN_X + padX)
        if (row.right) {
          drawCell(row.right, MARGIN_X + padX + colWidth + colGap)
        }
        layout.page.drawLine({
          start: { x: MARGIN_X + 1.25, y: rowTop },
          end: { x: MARGIN_X + 1.25, y: rowTop - row.height },
          thickness: 2.5,
          color: COLOR_FOREST,
        })
        layout.y -= row.height
        if (i < rows.length - 1) layout.gap(rowGap)
      } else {
        drawFlowingEntry(row.left)
        if (row.right) drawFlowingEntry(row.right)
      }
    }
  }

  layout.gap(16)
}

function drawOverallSection(layout: PdfLayout, result: KarmaYogaResult): void {
  const { fonts } = layout
  const { overall } = result
  const style = BAND_STYLES[overall.band]

  const cardPadX = 16
  const cardPadTop = 14
  const cardPadBottom = 12
  const scoreRowHeight = 32
  const barGap = 10
  const barHeight = 8
  const tickLabelsHeight = 14
  const legendGap = 8
  const legendHeight = 12
  const cardHeight =
    cardPadTop +
    scoreRowHeight +
    barGap +
    barHeight +
    tickLabelsHeight +
    legendGap +
    legendHeight +
    cardPadBottom

  layout.drawSectionHeading('Overall Karma Yoga Score', cardHeight)

  const cardTop = layout.y
  const cardBottom = cardTop - cardHeight

  layout.page.drawRectangle({
    x: MARGIN_X,
    y: cardBottom,
    width: CONTENT_WIDTH,
    height: cardHeight,
    color: COLOR_IVORY,
    borderColor: COLOR_BORDER,
    borderWidth: 0.75,
  })
  // Semantic accent bar along the top edge of the card
  layout.page.drawRectangle({
    x: MARGIN_X,
    y: cardTop - 2.5,
    width: CONTENT_WIDTH,
    height: 2.5,
    color: style.fg,
  })

  // Large numeric score + "/ 5.00" + Band badge
  const scoreRowTop = cardTop - cardPadTop
  const scoreText = formatScore(overall.score)
  const scoreBaseline = scoreRowTop - 26 * ASCENT_RATIO
  layout.drawSafeText(scoreText, {
    x: MARGIN_X + cardPadX,
    y: scoreBaseline,
    font: fonts.display,
    size: 26,
    color: style.fg,
  })
  const scoreWidth = measureWidth(scoreText, fonts.display, 26)
  layout.drawSafeText(' / 5.00', {
    x: MARGIN_X + cardPadX + scoreWidth + 2,
    y: scoreBaseline,
    font: fonts.regular,
    size: 11.5,
    color: COLOR_MUTED,
  })

  const badgeHeight = 20
  const badgeBottom = scoreRowTop - scoreRowHeight / 2 - badgeHeight / 2
  layout.drawBandBadge(overall.band, {
    rightX: PAGE_WIDTH - MARGIN_X - cardPadX,
    bottomY: badgeBottom,
    height: badgeHeight,
    fontSize: 9.5,
    padX: 12,
  })

  // Static horizontal scale bar
  const barBottom = scoreRowTop - scoreRowHeight - barGap - barHeight
  layout.drawScaleBar({
    x: MARGIN_X + cardPadX,
    bottomY: barBottom,
    width: CONTENT_WIDTH - cardPadX * 2,
    height: barHeight,
    score: overall.score,
    band: overall.band,
    showTickLabels: true,
  })

  // Band cut-off legend
  const legendTop = barBottom - tickLabelsHeight - legendGap
  layout.drawSafeText('Band cut-offs: Low <= 2.33 · Moderate 2.34–3.66 · High >= 3.67', {
    x: MARGIN_X + cardPadX,
    y: baselineForLineTop(legendTop, 8.3, legendHeight),
    font: fonts.regular,
    size: 8.3,
    color: COLOR_MUTED,
  })

  layout.y = cardBottom
  layout.gap(14)

  // Overall interpretation
  const interpParagraphs = wrapParagraphs(overall.interpretation, fonts.regular, 9.5, CONTENT_WIDTH)
  if (interpParagraphs.length > 0) {
    layout.ensureSpace(16 + 14 * 2)
    layout.drawSafeText('Overall Interpretation', {
      x: MARGIN_X,
      y: baselineForLineTop(layout.y, 10.5, 16),
      font: fonts.display,
      size: 10.5,
      color: COLOR_FOREST,
    })
    layout.y -= 18
    layout.drawFlowingParagraphs(interpParagraphs, {
      x: MARGIN_X,
      font: fonts.regular,
      size: 9.5,
      lineHeight: 14,
      color: COLOR_INK,
      paragraphGap: 6,
    })
    layout.gap(12)
  }

  // What is Karma Yoga?
  const overviewParagraphs = wrapParagraphs(
    overall.overview,
    fonts.regular,
    9.2,
    CONTENT_WIDTH - 12,
  )
  if (overviewParagraphs.length > 0) {
    layout.ensureSpace(16 + 13.5 * 2)
    layout.drawSafeText('What is Karma Yoga?', {
      x: MARGIN_X,
      y: baselineForLineTop(layout.y, 10.5, 16),
      font: fonts.display,
      size: 10.5,
      color: COLOR_FOREST,
    })
    layout.y -= 18

    layout.drawFlowingParagraphs(overviewParagraphs, {
      x: MARGIN_X + 10,
      font: fonts.regular,
      size: 9.2,
      lineHeight: 13.5,
      color: COLOR_MUTED,
      paragraphGap: 6,
      leftRule: { x: MARGIN_X + 2, thickness: 1.5, color: COLOR_BORDER },
    })
    layout.gap(18)
  }
}

function drawDimensionsSummaryTable(
  layout: PdfLayout,
  dimensions: readonly DimensionResult[],
): void {
  const { fonts } = layout
  const headerHeight = 22
  const rowHeight = 26
  const totalTableHeight = headerHeight + dimensions.length * rowHeight

  layout.drawSectionHeading('Five Dimensions at a Glance', totalTableHeight)

  const tableTop = layout.y
  const headerBottom = tableTop - headerHeight

  // Column x coordinates
  const colDimX = MARGIN_X + 10
  const colBarX = MARGIN_X + 278
  const colBarWidth = 74
  const colScoreRightX = MARGIN_X + 418
  const colBandRightX = PAGE_WIDTH - MARGIN_X - 10

  // Table header row
  layout.page.drawRectangle({
    x: MARGIN_X,
    y: headerBottom,
    width: CONTENT_WIDTH,
    height: headerHeight,
    color: COLOR_IVORY,
  })
  layout.page.drawLine({
    start: { x: MARGIN_X, y: tableTop },
    end: { x: PAGE_WIDTH - MARGIN_X, y: tableTop },
    thickness: 0.9,
    color: COLOR_FOREST,
  })
  layout.page.drawLine({
    start: { x: MARGIN_X, y: headerBottom },
    end: { x: PAGE_WIDTH - MARGIN_X, y: headerBottom },
    thickness: 0.7,
    color: COLOR_BORDER,
  })

  const headerBaseline = centeredBaseline(headerBottom, headerHeight, 8.5)
  layout.drawSafeText('Dimension', {
    x: colDimX,
    y: headerBaseline,
    font: fonts.display,
    size: 8.5,
    color: COLOR_FOREST,
  })
  layout.drawSafeText('Scale (1–5)', {
    x: colBarX,
    y: headerBaseline,
    font: fonts.display,
    size: 8.5,
    color: COLOR_FOREST,
  })
  layout.drawSafeText('Score', {
    x: colScoreRightX,
    y: headerBaseline,
    font: fonts.display,
    size: 8.5,
    color: COLOR_FOREST,
    align: 'right',
  })
  layout.drawSafeText('Band', {
    x: colBandRightX,
    y: headerBaseline,
    font: fonts.display,
    size: 8.5,
    color: COLOR_FOREST,
    align: 'right',
  })

  let rowTop = headerBottom
  for (let i = 0; i < dimensions.length; i += 1) {
    const dim = dimensions[i]
    if (!dim) continue
    const rowBottom = rowTop - rowHeight

    layout.page.drawRectangle({
      x: MARGIN_X,
      y: rowBottom,
      width: CONTENT_WIDTH,
      height: rowHeight,
      color: i % 2 === 1 ? COLOR_IVORY_ALT : COLOR_WHITE,
    })

    // Dimension name + English gloss
    const dimBaseline = centeredBaseline(rowBottom, rowHeight, 9.5)
    const nameClean = sanitizeForFont(dim.iast, fonts.display)
    layout.drawSafeText(nameClean, {
      x: colDimX,
      y: dimBaseline,
      font: fonts.display,
      size: 9.5,
      color: COLOR_INK,
    })
    const nameW = measureWidth(nameClean, fonts.display, 9.5)
    layout.drawSafeText(` — ${dim.english}`, {
      x: colDimX + nameW,
      y: dimBaseline,
      font: fonts.regular,
      size: 8.5,
      color: COLOR_MUTED,
    })

    // Compact horizontal scale bar
    layout.drawScaleBar({
      x: colBarX,
      bottomY: rowBottom + (rowHeight - 4.5) / 2,
      width: colBarWidth,
      height: 4.5,
      score: dim.score,
      band: dim.band,
      showTickLabels: false,
    })

    // Score value
    layout.drawSafeText(`${formatScore(dim.score)} / 5.00`, {
      x: colScoreRightX,
      y: centeredBaseline(rowBottom, rowHeight, 9),
      font: fonts.regular,
      size: 9,
      color: COLOR_INK,
      align: 'right',
    })

    // Band badge
    const badgeHeight = 15
    layout.drawBandBadge(dim.band, {
      rightX: colBandRightX,
      bottomY: rowBottom + (rowHeight - badgeHeight) / 2,
      height: badgeHeight,
      fontSize: 8,
      padX: 7,
    })

    layout.page.drawLine({
      start: { x: MARGIN_X, y: rowBottom },
      end: { x: PAGE_WIDTH - MARGIN_X, y: rowBottom },
      thickness: i === dimensions.length - 1 ? 0.8 : 0.45,
      color: COLOR_BORDER,
    })

    rowTop = rowBottom
  }

  layout.y = rowTop
  layout.gap(20)
}

function measureSubFactorBlock(
  subFactor: SubFactorResult,
  fonts: Fonts,
  innerWidth: number,
): { descLines: string[]; height: number } {
  const descLines = wrapFlat(subFactor.description, fonts.regular, 8.7, innerWidth)
  const topRowHeight = 15
  const descLineHeight = 12
  const padTop = 6
  const padBottom = 6
  const height = padTop + topRowHeight + 2 + descLines.length * descLineHeight + padBottom
  return { descLines, height }
}

function drawSubFactorBlock(
  layout: PdfLayout,
  subFactor: SubFactorResult,
  precomputed: { descLines: string[]; height: number },
): void {
  const { fonts } = layout
  const indentX = MARGIN_X + 10
  const boxWidth = CONTENT_WIDTH - 10
  const padLeft = 10
  const padRight = 8
  const padTop = 6
  const topRowHeight = 15
  const descLineHeight = 12
  const style = BAND_STYLES[subFactor.band]

  layout.ensureSpace(precomputed.height)

  const boxTop = layout.y
  const boxBottom = boxTop - precomputed.height

  layout.page.drawRectangle({
    x: indentX,
    y: boxBottom,
    width: boxWidth,
    height: precomputed.height,
    color: COLOR_IVORY_ALT,
    borderColor: COLOR_BORDER,
    borderWidth: 0.45,
  })
  layout.page.drawRectangle({
    x: indentX,
    y: boxBottom,
    width: 2,
    height: precomputed.height,
    color: style.fg,
  })

  // Top line: sub-factor name left, score + band badge right
  const topLineY = boxTop - padTop
  const badgeHeight = 13.5
  const badgeWidth = layout.drawBandBadge(subFactor.band, {
    rightX: indentX + boxWidth - padRight,
    bottomY: topLineY - topRowHeight + (topRowHeight - badgeHeight) / 2,
    height: badgeHeight,
    fontSize: 7.5,
    padX: 6,
  })

  const scoreText = `${formatScore(subFactor.score)} / 5.00`
  const scoreRightX = indentX + boxWidth - padRight - badgeWidth - 8
  layout.drawSafeText(scoreText, {
    x: scoreRightX,
    y: baselineForLineTop(topLineY, 8.8, topRowHeight),
    font: fonts.regular,
    size: 8.8,
    color: COLOR_INK,
    align: 'right',
  })

  layout.drawSafeText(subFactor.name, {
    x: indentX + padLeft,
    y: baselineForLineTop(topLineY, 9.5, topRowHeight),
    font: fonts.display,
    size: 9.5,
    color: COLOR_INK,
  })

  // Description lines
  let descY = topLineY - topRowHeight - 2
  for (const line of precomputed.descLines) {
    layout.drawSafeText(line, {
      x: indentX + padLeft,
      y: baselineForLineTop(descY, 8.7, descLineHeight),
      font: fonts.regular,
      size: 8.7,
      color: COLOR_MUTED,
    })
    descY -= descLineHeight
  }

  layout.y = boxBottom
  layout.gap(5)
}

function drawDetailedDimensions(layout: PdfLayout, dimensions: readonly DimensionResult[]): void {
  const { fonts } = layout
  const dimHeaderHeight = 46

  // Keep section heading together with the first dimension header and opening lines
  layout.drawSectionHeading('Detailed Dimension & Sub-Factor Breakdown', dimHeaderHeight + 52)

  const subFactorInnerWidth = CONTENT_WIDTH - 10 - 10 - 8

  for (let i = 0; i < dimensions.length; i += 1) {
    const dim = dimensions[i]
    if (!dim) continue
    const style = BAND_STYLES[dim.band]

    // Prevent orphan dimension header at bottom of page
    layout.ensureSpace(dimHeaderHeight + 54)

    const headerTop = layout.y
    const headerBottom = headerTop - dimHeaderHeight
    const padX = 12

    // Dimension header band
    layout.page.drawRectangle({
      x: MARGIN_X,
      y: headerBottom,
      width: CONTENT_WIDTH,
      height: dimHeaderHeight,
      color: COLOR_IVORY,
      borderColor: COLOR_BORDER,
      borderWidth: 0.65,
    })
    layout.page.drawRectangle({
      x: MARGIN_X,
      y: headerBottom,
      width: 3,
      height: dimHeaderHeight,
      color: style.fg,
    })

    // Row 1 inside dimension header: index + name + English gloss | score + band badge
    const row1Top = headerTop - 8
    const row1Height = 18
    const badgeHeight = 16
    const badgeWidth = layout.drawBandBadge(dim.band, {
      rightX: PAGE_WIDTH - MARGIN_X - padX,
      bottomY: row1Top - row1Height + (row1Height - badgeHeight) / 2,
      height: badgeHeight,
      fontSize: 8.3,
      padX: 8,
    })

    layout.drawSafeText(`${formatScore(dim.score)} / 5.00`, {
      x: PAGE_WIDTH - MARGIN_X - padX - badgeWidth - 10,
      y: baselineForLineTop(row1Top, 10.5, row1Height),
      font: fonts.display,
      size: 10.5,
      color: COLOR_INK,
      align: 'right',
    })

    const titlePrefix = sanitizeForFont(`${i + 1}. ${dim.iast}`, fonts.display)
    const titleBaseline = baselineForLineTop(row1Top, 12.5, row1Height)
    layout.drawSafeText(titlePrefix, {
      x: MARGIN_X + padX + 2,
      y: titleBaseline,
      font: fonts.display,
      size: 12.5,
      color: COLOR_FOREST,
    })
    const prefixW = measureWidth(titlePrefix, fonts.display, 12.5)
    layout.drawSafeText(`  —  ${dim.english}`, {
      x: MARGIN_X + padX + 2 + prefixW,
      y: titleBaseline,
      font: fonts.regular,
      size: 9.2,
      color: COLOR_MUTED,
    })

    // Row 2 inside dimension header: static scale bar
    layout.drawScaleBar({
      x: MARGIN_X + padX + 2,
      bottomY: headerBottom + 9,
      width: CONTENT_WIDTH - padX * 2 - 2,
      height: 5.5,
      score: dim.score,
      band: dim.band,
      showTickLabels: false,
    })

    layout.y = headerBottom
    layout.gap(10)

    // What it measures
    const defParagraphs = wrapParagraphs(dim.definition, fonts.regular, 9.2, CONTENT_WIDTH)
    if (defParagraphs.length > 0) {
      layout.ensureSpace(15 + 13.5 * 2)
      layout.drawSafeText('What it measures', {
        x: MARGIN_X,
        y: baselineForLineTop(layout.y, 9.5, 14),
        font: fonts.display,
        size: 9.5,
        color: COLOR_FOREST,
      })
      layout.y -= 15
      layout.drawFlowingParagraphs(defParagraphs, {
        x: MARGIN_X,
        font: fonts.regular,
        size: 9.2,
        lineHeight: 13.5,
        color: COLOR_INK,
        paragraphGap: 5,
      })
      layout.gap(8)
    }

    // Matched band interpretation
    const bandParagraphs = wrapParagraphs(dim.interpretation, fonts.regular, 9.2, CONTENT_WIDTH)
    if (bandParagraphs.length > 0) {
      layout.ensureSpace(15 + 13.5 * 2)
      layout.drawSafeText(`Interpretation (${bandLabel(dim.band)} Band)`, {
        x: MARGIN_X,
        y: baselineForLineTop(layout.y, 9.5, 14),
        font: fonts.display,
        size: 9.5,
        color: style.fg,
      })
      layout.y -= 15
      layout.drawFlowingParagraphs(bandParagraphs, {
        x: MARGIN_X,
        font: fonts.regular,
        size: 9.2,
        lineHeight: 13.5,
        color: COLOR_INK,
        paragraphGap: 5,
      })
      layout.gap(10)
    }

    // Nested sub-factors
    if (dim.subFactors.length > 0) {
      const measuredSubFactors = dim.subFactors.map((sf) => ({
        subFactor: sf,
        measured: measureSubFactorBlock(sf, fonts, subFactorInnerWidth),
      }))
      const firstHeight = measuredSubFactors[0]?.measured.height ?? 36
      layout.ensureSpace(16 + firstHeight)

      layout.drawSafeText(dim.subFactors.length === 1 ? 'Sub-Factor' : 'Sub-Factors', {
        x: MARGIN_X,
        y: baselineForLineTop(layout.y, 9.5, 14),
        font: fonts.display,
        size: 9.5,
        color: COLOR_FOREST,
      })
      layout.y -= 16

      for (const { subFactor, measured } of measuredSubFactors) {
        drawSubFactorBlock(layout, subFactor, measured)
      }
    }

    layout.gap(i < dimensions.length - 1 ? 14 : 16)
  }
}

function drawNotesAndSourceSection(layout: PdfLayout, input: KarmaYogaPdfInput): void {
  const hasLimitations = input.limitations !== undefined
  const citation = input.sourceCitation?.trim() ?? ''
  const hasCitation = citation.length > 0

  if (!hasLimitations && !hasCitation) return

  const { fonts } = layout
  layout.drawSectionHeading('Important Notes, Limitations & Source', 56)

  if (input.limitations) {
    const { heading, lead, items } = input.limitations
    const padX = 14
    const padY = 11
    const innerWidth = CONTENT_WIDTH - padX * 2
    const bulletIndent = 11
    const headingLines = heading.trim() ? wrapFlat(heading, fonts.display, 10.5, innerWidth) : []
    const leadParagraphs = lead.trim() ? wrapParagraphs(lead, fonts.regular, 9, innerWidth) : []
    const wrappedItems = items
      .map((item) => wrapFlat(item, fonts.regular, 9, innerWidth - bulletIndent))
      .filter((lines) => lines.length > 0)

    const headingHeight = headingLines.length * 14
    const leadHeight = paragraphsHeight(leadParagraphs, 13, 5)
    let itemsHeight = 0
    for (let i = 0; i < wrappedItems.length; i += 1) {
      const lines = wrappedItems[i]
      if (!lines) continue
      itemsHeight += lines.length * 13 + (i < wrappedItems.length - 1 ? 4 : 0)
    }

    const totalInner =
      headingHeight +
      (headingHeight > 0 && (leadHeight > 0 || itemsHeight > 0) ? 5 : 0) +
      leadHeight +
      (leadHeight > 0 && itemsHeight > 0 ? 7 : 0) +
      itemsHeight
    const boxHeight = padY * 2 + totalInner

    if (boxHeight <= MAX_SINGLE_BOX_HEIGHT) {
      layout.ensureSpace(boxHeight)
      const boxTop = layout.y
      const boxBottom = boxTop - boxHeight

      layout.page.drawRectangle({
        x: MARGIN_X,
        y: boxBottom,
        width: CONTENT_WIDTH,
        height: boxHeight,
        color: COLOR_IVORY,
        borderColor: COLOR_BORDER,
        borderWidth: 0.65,
      })
      layout.page.drawRectangle({
        x: MARGIN_X,
        y: boxBottom,
        width: 2.5,
        height: boxHeight,
        color: COLOR_MUTED,
      })

      let cursorY = boxTop - padY
      for (const line of headingLines) {
        layout.drawSafeText(line, {
          x: MARGIN_X + padX,
          y: baselineForLineTop(cursorY, 10.5, 14),
          font: fonts.display,
          size: 10.5,
          color: COLOR_FOREST,
        })
        cursorY -= 14
      }
      if (headingLines.length > 0 && (leadParagraphs.length > 0 || wrappedItems.length > 0)) {
        cursorY -= 5
      }

      for (let pIndex = 0; pIndex < leadParagraphs.length; pIndex += 1) {
        const lines = leadParagraphs[pIndex]
        if (!lines) continue
        if (pIndex > 0) cursorY -= 5
        for (const line of lines) {
          layout.drawSafeText(line, {
            x: MARGIN_X + padX,
            y: baselineForLineTop(cursorY, 9, 13),
            font: fonts.regular,
            size: 9,
            color: COLOR_MUTED,
          })
          cursorY -= 13
        }
      }
      if (leadParagraphs.length > 0 && wrappedItems.length > 0) {
        cursorY -= 7
      }

      for (let i = 0; i < wrappedItems.length; i += 1) {
        const lines = wrappedItems[i]
        if (!lines) continue
        layout.drawSafeText('•', {
          x: MARGIN_X + padX,
          y: baselineForLineTop(cursorY, 9, 13),
          font: fonts.regular,
          size: 9,
          color: COLOR_FOREST,
        })
        for (const line of lines) {
          layout.drawSafeText(line, {
            x: MARGIN_X + padX + bulletIndent,
            y: baselineForLineTop(cursorY, 9, 13),
            font: fonts.regular,
            size: 9,
            color: COLOR_INK,
          })
          cursorY -= 13
        }
        if (i < wrappedItems.length - 1) cursorY -= 4
      }

      layout.y = boxBottom
    } else {
      // Multi-page fallback when limitations copy exceeds a single page
      for (const line of headingLines) {
        layout.ensureSpace(14)
        layout.drawSafeText(line, {
          x: MARGIN_X,
          y: baselineForLineTop(layout.y, 10.5, 14),
          font: fonts.display,
          size: 10.5,
          color: COLOR_FOREST,
        })
        layout.y -= 14
      }
      if (headingLines.length > 0) layout.gap(5)
      layout.drawFlowingParagraphs(leadParagraphs, {
        x: MARGIN_X,
        font: fonts.regular,
        size: 9,
        lineHeight: 13,
        color: COLOR_MUTED,
        paragraphGap: 5,
      })
      if (leadParagraphs.length > 0) layout.gap(6)
      for (const lines of wrappedItems) {
        layout.ensureSpace(13)
        layout.drawSafeText('•', {
          x: MARGIN_X,
          y: baselineForLineTop(layout.y, 9, 13),
          font: fonts.regular,
          size: 9,
          color: COLOR_FOREST,
        })
        for (const line of lines) {
          layout.ensureSpace(13)
          layout.drawSafeText(line, {
            x: MARGIN_X + bulletIndent,
            y: baselineForLineTop(layout.y, 9, 13),
            font: fonts.regular,
            size: 9,
            color: COLOR_INK,
          })
          layout.y -= 13
        }
        layout.gap(4)
      }
    }

    layout.gap(12)
  }

  if (hasCitation) {
    const citationParagraphs = wrapParagraphs(citation, fonts.regular, 9, CONTENT_WIDTH)
    layout.ensureSpace(16 + 13 * 2)
    layout.drawSafeText('Source', {
      x: MARGIN_X,
      y: baselineForLineTop(layout.y, 10, 15),
      font: fonts.display,
      size: 10,
      color: COLOR_FOREST,
    })
    layout.y -= 16
    layout.drawFlowingParagraphs(citationParagraphs, {
      x: MARGIN_X,
      font: fonts.regular,
      size: 9,
      lineHeight: 13,
      color: COLOR_MUTED,
      paragraphGap: 5,
    })
    layout.gap(16)
  }
}

function drawPartHeaderBanner(layout: PdfLayout, label: string): void {
  const height = 22
  const top = layout.y
  const bottom = top - height

  layout.page.drawRectangle({
    x: MARGIN_X,
    y: bottom,
    width: CONTENT_WIDTH,
    height,
    color: COLOR_IVORY,
  })
  layout.page.drawLine({
    start: { x: MARGIN_X, y: top },
    end: { x: PAGE_WIDTH - MARGIN_X, y: top },
    thickness: 0.85,
    color: COLOR_FOREST,
  })
  layout.page.drawLine({
    start: { x: MARGIN_X, y: bottom },
    end: { x: PAGE_WIDTH - MARGIN_X, y: bottom },
    thickness: 0.6,
    color: COLOR_BORDER,
  })

  layout.drawSafeText(label, {
    x: MARGIN_X + 8,
    y: centeredBaseline(bottom, height, 9.5),
    font: layout.fonts.display,
    size: 9.5,
    color: COLOR_FOREST,
  })

  layout.y = bottom
}

function drawResponseSummarySection(layout: PdfLayout, result: KarmaYogaResult): void {
  const { fonts } = layout
  const parts = result.answersByPart
  if (parts.length === 0) return

  const totalItems = parts.reduce((sum, part) => sum + part.items.length, 0)
  layout.drawSectionHeading('Complete Response Summary', 62)

  layout.drawSafeText(
    `All ${totalItems} statements in the order presented, alongside your selected response.`,
    {
      x: MARGIN_X,
      y: baselineForLineTop(layout.y, 9, 13),
      font: fonts.regular,
      size: 9,
      color: COLOR_MUTED,
    },
  )
  layout.y -= 18

  const numColX = MARGIN_X + 6
  const stmtColX = MARGIN_X + 30
  const stmtColWidth = 326
  const ansColRightX = PAGE_WIDTH - MARGIN_X - 8
  const ansColWidth = 128
  const rowLineHeight = 11.8
  const rowPadY = 4.5

  let itemNumber = 0

  for (let pIndex = 0; pIndex < parts.length; pIndex += 1) {
    const part = parts[pIndex]
    if (!part) continue

    const partHeading = `Part ${pIndex + 1} — ${part.title}`
    const firstItem = part.items[0]
    const firstRowHeight = firstItem
      ? Math.max(
          1,
          wrapFlat(firstItem.text, fonts.regular, 8.7, stmtColWidth).length,
          wrapFlat(firstItem.answer, fonts.regular, 8.5, ansColWidth).length,
        ) *
          rowLineHeight +
        rowPadY * 2
      : 22

    layout.ensureSpace(22 + firstRowHeight)
    drawPartHeaderBanner(layout, partHeading)

    for (let i = 0; i < part.items.length; i += 1) {
      const item = part.items[i]
      if (!item) continue
      itemNumber += 1

      const stmtLines = wrapFlat(item.text, fonts.regular, 8.7, stmtColWidth)
      const ansLines = wrapFlat(item.answer, fonts.regular, 8.5, ansColWidth)
      const lineCount = Math.max(1, stmtLines.length, ansLines.length)
      const rowHeight = lineCount * rowLineHeight + rowPadY * 2

      const brokePage = layout.ensureSpace(rowHeight)
      if (brokePage) {
        drawPartHeaderBanner(layout, `${partHeading} (continued)`)
      }

      const rowTop = layout.y
      const rowBottom = rowTop - rowHeight

      layout.page.drawRectangle({
        x: MARGIN_X,
        y: rowBottom,
        width: CONTENT_WIDTH,
        height: rowHeight,
        color: i % 2 === 1 ? COLOR_IVORY_ALT : COLOR_WHITE,
      })

      // Item number
      const textTop = rowTop - rowPadY
      layout.drawSafeText(`${itemNumber}.`, {
        x: numColX,
        y: baselineForLineTop(textTop, 8.5, rowLineHeight),
        font: fonts.regular,
        size: 8.5,
        color: COLOR_MUTED,
      })

      // Statement lines
      let stmtY = textTop
      for (const line of stmtLines) {
        layout.drawSafeText(line, {
          x: stmtColX,
          y: baselineForLineTop(stmtY, 8.7, rowLineHeight),
          font: fonts.regular,
          size: 8.7,
          color: COLOR_INK,
        })
        stmtY -= rowLineHeight
      }

      // Selected answer label (right-aligned)
      let ansY = textTop
      for (const line of ansLines) {
        layout.drawSafeText(line, {
          x: ansColRightX,
          y: baselineForLineTop(ansY, 8.5, rowLineHeight),
          font: fonts.display,
          size: 8.5,
          color: COLOR_FOREST,
          align: 'right',
        })
        ansY -= rowLineHeight
      }

      layout.page.drawLine({
        start: { x: MARGIN_X, y: rowBottom },
        end: { x: PAGE_WIDTH - MARGIN_X, y: rowBottom },
        thickness: i === part.items.length - 1 ? 0.7 : 0.4,
        color: COLOR_BORDER,
      })

      layout.y = rowBottom
    }

    layout.gap(12)
  }
}

function stampRunningHeadersAndFooters(layout: PdfLayout, generatedDate: string): void {
  const { pages, fonts } = layout
  const totalPages = pages.length
  const headerText = sanitizeForFont('Care4Mind · KarmaYoga Scale Report', fonts.regular).replace(
    /\n+/g,
    ' ',
  )
  const dateText = sanitizeForFont(
    boundBasicDetailValue(generatedDate.trim(), BASIC_DETAILS_MAX_LENGTH.date),
    fonts.regular,
  )
    .replace(/\n+/g, ' ')
    .trim()
  const footerLeft = sanitizeForFont(
    'Self-report assessment — not a clinical diagnosis',
    fonts.regular,
  )

  for (let i = 0; i < totalPages; i += 1) {
    const page = pages[i]
    if (!page) continue

    // Running header on pages 2+
    if (i >= 1) {
      const headerY = PAGE_HEIGHT - 28
      const ruleY = PAGE_HEIGHT - 36
      page.drawText(headerText, {
        x: MARGIN_X,
        y: headerY,
        font: fonts.regular,
        size: 8,
        color: COLOR_MUTED,
      })
      if (dateText.length > 0) {
        const dateWidth = measureWidth(dateText, fonts.regular, 8)
        page.drawText(dateText, {
          x: PAGE_WIDTH - MARGIN_X - dateWidth,
          y: headerY,
          font: fonts.regular,
          size: 8,
          color: COLOR_MUTED,
        })
      }
      page.drawLine({
        start: { x: MARGIN_X, y: ruleY },
        end: { x: PAGE_WIDTH - MARGIN_X, y: ruleY },
        thickness: 0.5,
        color: COLOR_BORDER,
      })
    }

    // Running footer on every page
    const footerRuleY = 38
    const footerY = 24
    page.drawLine({
      start: { x: MARGIN_X, y: footerRuleY },
      end: { x: PAGE_WIDTH - MARGIN_X, y: footerRuleY },
      thickness: 0.5,
      color: COLOR_BORDER,
    })
    page.drawText(footerLeft, {
      x: MARGIN_X,
      y: footerY,
      font: fonts.regular,
      size: 8,
      color: COLOR_MUTED,
    })

    const pageLabel = sanitizeForFont(`Page ${i + 1} of ${totalPages}`, fonts.regular)
    const pageLabelWidth = measureWidth(pageLabel, fonts.regular, 8)
    page.drawText(pageLabel, {
      x: PAGE_WIDTH - MARGIN_X - pageLabelWidth,
      y: footerY,
      font: fonts.regular,
      size: 8,
      color: COLOR_MUTED,
    })
  }
}

/**
 * Build a multi-page KarmaYoga Scale PDF report as raw bytes.
 *
 * Accepts raw WOFF (or SFNT) font buffers so this function works identically in
 * browser downloads and headless Node/Vitest unit tests without network fetches.
 */
export async function buildKarmaYogaPdfBytes(
  input: KarmaYogaPdfInput,
  fonts: KarmaYogaPdfFonts,
): Promise<Uint8Array> {
  const [regularSfnt, displaySfnt] = await Promise.all([
    woffToSfnt(fonts.regular),
    woffToSfnt(fonts.display),
  ])

  const doc = await PDFDocument.create()
  doc.registerFontkit(resolveFontkit(fontkitModule))

  const [regularFont, displayFont] = await Promise.all([
    doc.embedFont(regularSfnt, { subset: true }),
    doc.embedFont(displaySfnt, { subset: true }),
  ])

  const reportTitle = buildReportTitle(input.title)
  doc.setTitle(reportTitle)
  doc.setAuthor('Care4Mind')
  doc.setSubject('KarmaYoga Scale Results Report')

  const layout = new PdfLayout(doc, { regular: regularFont, display: displayFont })

  drawTitleBanner(layout, input, reportTitle)
  drawRespondentDetails(layout, input.details)
  drawOverallSection(layout, input.result)
  drawDimensionsSummaryTable(layout, input.result.dimensions)
  drawDetailedDimensions(layout, input.result.dimensions)
  drawNotesAndSourceSection(layout, input)
  drawResponseSummarySection(layout, input.result)
  stampRunningHeadersAndFooters(layout, input.generatedDate)

  return doc.save()
}

async function fetchFontAsset(url: string, label: string): Promise<Uint8Array> {
  let response: Response
  try {
    response = await fetch(url)
  } catch (cause) {
    throw new Error(`Failed to fetch PDF ${label} font asset from "${url}".`, { cause })
  }
  if (!response.ok) {
    throw new Error(
      `Failed to fetch PDF ${label} font asset: HTTP ${response.status} ${response.statusText}.`,
    )
  }
  return new Uint8Array(await response.arrayBuffer())
}

/**
 * Fetch Care4Mind's self-hosted Playfair WOFF fonts, generate the KarmaYoga Scale PDF
 * report in memory, and trigger a browser download. Returns the downloaded filename.
 */
export async function downloadKarmaYogaPdf(input: KarmaYogaPdfInput): Promise<string> {
  const [regular, display] = await Promise.all([
    fetchFontAsset(regularFontUrl, 'body'),
    fetchFontAsset(displayFontUrl, 'display'),
  ])

  const bytes = await buildKarmaYogaPdfBytes(input, { regular, display })
  const filename = `karmayoga-scale-results-${resolveReportDate(input.generatedDate)}.pdf`

  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)

  try {
    anchor.click()
  } finally {
    anchor.remove()
    setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 1000)
  }

  return filename
}
