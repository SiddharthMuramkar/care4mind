import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import postcss, { type AtRule, type Node, type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

import { layoutMap, litRules } from '@/components/map'
import { hrefFor, type ConceptMap } from '@/content'

// Touch screens hold :hover after a tap until the reader touches elsewhere. Every :hover rule in
// the site's stylesheets — including the Concept map's generated rules in `src/components/map/layout.ts` —
// must therefore live inside `@media (hover: hover)` (exempting `@media (forced-colors: active)`),
// leaving `:focus-visible` outside so keyboard focus rings remain unaffected.

const HOVER_PSEUDO = /:hover(?![\w-])/i
const HOVER_MEDIA = /\(\s*hover\s*:\s*hover\s*\)/i
const NEGATED_HOVER_MEDIA = /\bnot\s*\(\s*hover\s*:\s*hover\s*\)/i
const FORCED_COLORS_MEDIA = /\(\s*forced-colors\s*:\s*active\s*\)/i
const NEGATED_FORCED_COLORS = /\bnot\s*\(\s*forced-colors\s*:\s*active\s*\)/i

const cssFiles = readdirSync('src', { withFileTypes: true, recursive: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
  .map((entry) => join(entry.parentPath, entry.name))
  .toSorted()

/** Split a media query list on top-level commas, respecting nested parentheses. */
function splitMediaBranches(params: string): string[] {
  const cleaned = params.replace(/\/\*[\s\S]*?\*\//g, '')
  const branches: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < cleaned.length; index += 1) {
    const ch = cleaned[index]
    if (ch === '(') depth += 1
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (ch === ',' && depth === 0) {
      branches.push(cleaned.slice(start, index).trim())
      start = index + 1
    }
  }
  const tail = cleaned.slice(start).trim()
  if (tail) branches.push(tail)
  return branches
}

/** True when every branch of a `@media` query guards hover or targets forced-colors mode. */
function mediaGuardsHover(params: string): boolean {
  const branches = splitMediaBranches(params)
  if (branches.length === 0) return false
  return branches.every((branch) => {
    if (/^\s*not\b/i.test(branch)) return false
    const hoverGuarded = HOVER_MEDIA.test(branch) && !NEGATED_HOVER_MEDIA.test(branch)
    const forcedColors = FORCED_COLORS_MEDIA.test(branch) && !NEGATED_FORCED_COLORS.test(branch)
    return hoverGuarded || forcedColors
  })
}

const isAtRule = (node: Node): node is AtRule => node.type === 'atrule'

/** True when a CSS rule sits inside an enclosing `@media (hover: hover)` or `@media (forced-colors: active)`. */
function isGuarded(rule: Rule): boolean {
  let parent: Node | undefined = rule.parent
  while (parent) {
    if (isAtRule(parent) && parent.name.toLowerCase() === 'media') {
      if (mediaGuardsHover(parent.params)) return true
    }
    parent = parent.parent
  }
  return false
}

/** Parse CSS and return every unguarded `:hover` rule as `file:line: selector`. */
function unguardedHoverRules(css: string, source: string): { total: number; unguarded: string[] } {
  const root = postcss.parse(css, { from: source })
  let total = 0
  const unguarded: string[] = []
  root.walkRules((rule) => {
    const selector = rule.selector.replace(/\/\*[\s\S]*?\*\//g, '')
    if (!HOVER_PSEUDO.test(selector)) return
    total += 1
    if (isGuarded(rule)) return
    const line = rule.source?.start?.line ?? 1
    const compact = selector.replace(/\s+/g, ' ').trim()
    unguarded.push(`${source}:${line}: ${compact}`)
  })
  return { total, unguarded }
}

const SAMPLE_TOPICS = [{ slug: 'mind', name: 'Mind', order: 1 }]
const SAMPLE_MAP: ConceptMap = {
  nodes: [
    {
      slug: 'citta',
      name: 'Citta',
      href: hrefFor({ kind: 'concept', id: 'citta' }),
      topic: 'mind',
      topics: ['mind'],
    },
    {
      slug: 'vikshepa',
      name: 'Vikṣepa',
      href: hrefFor({ kind: 'concept', id: 'vikshepa' }),
      topic: 'mind',
      topics: ['mind'],
    },
  ],
  edges: [
    {
      source: 'citta',
      target: 'vikshepa',
      kind: 'passage',
      via: 'ys/1.30',
      reason: 'Both quote Yoga Sūtra 1.30',
    },
  ],
}

describe('hover media guard', () => {
  it('catches unguarded :hover rules and accepts (hover: hover) and (forced-colors: active)', () => {
    const sample = `
      .bare:hover { color: red; }
      .mixed:is(:hover, :focus-visible) { color: red; }
      @media (hover: hover) {
        .safe:hover { color: green; }
      }
      @media (hover: hover) and (prefers-reduced-motion: no-preference) {
        .compound:hover { color: green; }
      }
      @media (forced-colors: active) {
        .contrast:hover { background: none; }
      }
      @media (hover: hover), (pointer: fine) {
        .leaky:hover { color: orange; }
      }
      @media not (hover: hover) {
        .inverted:hover { color: orange; }
      }
    `
    expect(unguardedHoverRules(sample, 'sample.css').unguarded).toEqual([
      'sample.css:2: .bare:hover',
      'sample.css:3: .mixed:is(:hover, :focus-visible)',
      'sample.css:14: .leaky:hover',
      'sample.css:17: .inverted:hover',
    ])
  })

  it('guards every :hover rule in src/ stylesheets with @media (hover: hover)', () => {
    let totalHoverRules = 0
    const violations: string[] = []
    for (const file of cssFiles) {
      const { total, unguarded } = unguardedHoverRules(readFileSync(file, 'utf8'), file)
      totalHoverRules += total
      violations.push(...unguarded)
    }
    expect(totalHoverRules).toBeGreaterThan(20)
    expect(violations).toEqual([])
  })

  it('guards generated :hover rules in the Concept map stylesheet with @media (hover: hover)', () => {
    const generated = litRules(layoutMap(SAMPLE_MAP, SAMPLE_TOPICS))
    expect(generated.length).toBeGreaterThan(0)
    const { unguarded } = unguardedHoverRules(generated, 'src/components/map/layout.ts')
    expect(unguarded).toEqual([])
  })
})
