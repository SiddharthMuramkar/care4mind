import type { QuestionnaireFormView } from '@/content'

import {
  DIMENSION_COPY,
  KARMA_YOGA_OVERVIEW,
  OVERALL_INTERPRETATIONS,
  SUB_FACTOR_COPY,
} from './interpretations'

/**
 * Pure scoring engine for the 45-item KarmaYoga Scale (Navare & Pandey).
 *
 * Maps item responses to 1–5 ratings, computes sub-factor and dimension averages
 * (reversing Manonigraha, Samabuddhi, and Phalāśā Tyāga via `6 - avg`), derives
 * the unweighted overall score across the five dimensions, and classifies each
 * score into Low, Moderate, or High bands.
 */

/** Score interpretation band on the 1.00–5.00 KarmaYoga Scale. */
export type KarmaYogaBand = 'low' | 'moderate' | 'high'

/** Short identifier for each of the five KarmaYoga dimensions, in display order. */
export type DimensionId = 'MN' | 'SB' | 'PT' | 'SV' | 'LS'

/** Short identifier for each of the fourteen KarmaYoga sub-factors. */
export type SubFactorId =
  | 'MN1'
  | 'MN2'
  | 'MN3'
  | 'MN4'
  | 'SB1'
  | 'SB2'
  | 'SB3'
  | 'PT1'
  | 'PT2'
  | 'PT3'
  | 'SV1'
  | 'LS1'
  | 'LS2'
  | 'LS3'

/** Optional respondent details captured before the questionnaire statements. */
export interface BasicDetails {
  name: string
  email: string
  age: string
  gender: string
  organization: string
  experienceYears: string
  date: string
}

/** Maximum character length for each optional `BasicDetails` field across UI and PDF rendering. */
export const BASIC_DETAILS_MAX_LENGTH: Readonly<Record<keyof BasicDetails, number>> = {
  name: 120,
  email: 160,
  age: 12,
  gender: 60,
  organization: 160,
  experienceYears: 12,
  date: 32,
}

/** Bound a string to `maxLength` UTF-16 code units without splitting a trailing surrogate pair. */
export function boundBasicDetailValue(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value
  let end = maxLength
  const lastCode = value.charCodeAt(end - 1)
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) end -= 1
  return value.slice(0, end)
}

/** Static scoring configuration for a single sub-factor. */
export interface SubFactorConfig {
  readonly id: SubFactorId
  readonly itemIds: readonly string[]
}

/** Static scoring configuration for a single KarmaYoga dimension. */
export interface DimensionConfig {
  readonly id: DimensionId
  readonly reversed: boolean
  readonly itemIds: readonly string[]
  readonly subFactors: readonly SubFactorConfig[]
}

/** Scored result for one KarmaYoga sub-factor. */
export interface SubFactorResult {
  id: SubFactorId
  name: string
  description: string
  score: number
  rawScore: number
  band: KarmaYogaBand
  itemIds: readonly string[]
}

/** Scored result for one KarmaYoga dimension, including its sub-factors. */
export interface DimensionResult {
  id: DimensionId
  name: string
  iast: string
  english: string
  reversed: boolean
  score: number
  rawScore: number
  band: KarmaYogaBand
  definition: string
  interpretation: string
  itemIds: readonly string[]
  subFactors: readonly SubFactorResult[]
}

/** Respondent answers grouped by questionnaire part, with resolved 1–5 ratings. */
export interface AnswerSummaryPart {
  id: string
  title: string
  items: readonly { id: string; text: string; answer: string; rating: number }[]
}

/** Complete KarmaYoga Scale scoring output: overall summary, dimensions, and part-wise answers. */
export interface KarmaYogaResult {
  overall: {
    score: number
    rawScore: number
    band: KarmaYogaBand
    interpretation: string
    overview: string
  }
  dimensions: readonly DimensionResult[]
  answersByPart: readonly AnswerSummaryPart[]
}

function defineDimension(
  id: DimensionId,
  reversed: boolean,
  subFactors: readonly SubFactorConfig[],
): DimensionConfig {
  return {
    id,
    reversed,
    itemIds: subFactors.flatMap((subFactor) => subFactor.itemIds),
    subFactors,
  }
}

/**
 * Authoritative five-dimension, fourteen-sub-factor scoring key for the 45-item
 * KarmaYoga Scale, ordered `['MN', 'SB', 'PT', 'SV', 'LS']`.
 */
export const KARMA_YOGA_DIMENSIONS: readonly DimensionConfig[] = [
  defineDimension('MN', true, [
    { id: 'MN1', itemIds: ['15', '16'] },
    { id: 'MN2', itemIds: ['17', '18'] },
    { id: 'MN3', itemIds: ['19', '20'] },
    { id: 'MN4', itemIds: ['21', '22', '13', '14'] },
  ]),
  defineDimension('SB', true, [
    { id: 'SB1', itemIds: ['23', '24', '25'] },
    { id: 'SB2', itemIds: ['29', '30'] },
    { id: 'SB3', itemIds: ['26', '27', '28', '31', '32', '33'] },
  ]),
  defineDimension('PT', true, [
    { id: 'PT1', itemIds: ['34', '35'] },
    { id: 'PT2', itemIds: ['36', '37', '38'] },
    { id: 'PT3', itemIds: ['39', '40', '41', '42'] },
  ]),
  defineDimension('SV', false, [{ id: 'SV1', itemIds: ['43', '44', '45', '46', '47'] }]),
  defineDimension('LS', false, [
    { id: 'LS1', itemIds: ['52', '53', '54'] },
    { id: 'LS2', itemIds: ['55', '56', '57'] },
    { id: 'LS3', itemIds: ['48', '49', '50', '51'] },
  ]),
]

/** All 45 unique KarmaYoga Scale item IDs (`'13'` through `'57'`), derived from the scoring key. */
export const ALL_KARMA_YOGA_ITEM_IDS: readonly string[] = KARMA_YOGA_DIMENSIONS.flatMap(
  (dimension) => dimension.itemIds,
)

const REQUIRED_ITEM_IDS: ReadonlySet<string> = new Set(ALL_KARMA_YOGA_ITEM_IDS)

const BAND_LABELS: Readonly<Record<KarmaYogaBand, 'Low' | 'Moderate' | 'High'>> = {
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
}

const OPTION_RATINGS: ReadonlyMap<string, number> = new Map([
  ['never', 1],
  ['rarely', 2],
  ['sometimes', 3],
  ['often', 4],
  ['always', 5],
  ['strongly disagree', 1],
  ['disagree', 2],
  ['neither agree nor disagree', 3],
  ['neither agree or disagree', 3],
  ['agree', 4],
  ['strongly agree', 5],
])

/** Return an empty `BasicDetails` record with every field initialized to `''`. */
export function emptyBasicDetails(): BasicDetails {
  return {
    name: '',
    email: '',
    age: '',
    gender: '',
    organization: '',
    experienceYears: '',
    date: '',
  }
}

/** Return `true` when at least one `BasicDetails` field contains non-whitespace text. */
export function hasAnyBasicDetails(details: BasicDetails): boolean {
  return (
    details.name.trim().length > 0 ||
    details.email.trim().length > 0 ||
    details.age.trim().length > 0 ||
    details.gender.trim().length > 0 ||
    details.organization.trim().length > 0 ||
    details.experienceYears.trim().length > 0 ||
    details.date.trim().length > 0
  )
}

/** Round a numeric score to two decimal places. */
export function roundScore(value: number): number {
  const rounded = Math.round(value * 100) / 100
  return rounded === 0 ? 0 : rounded
}

/** Format a numeric score to two fixed decimal places after rounding. */
export function formatScore(value: number): string {
  return roundScore(value).toFixed(2)
}

/**
 * Classify a KarmaYoga score into `'low'`, `'moderate'`, or `'high'` after rounding
 * to two decimal places (`<= 2.33` low, `2.34–3.66` moderate, `>= 3.67` high).
 */
export function classifyBand(score: number): KarmaYogaBand {
  if (!Number.isFinite(score)) {
    throw new RangeError(`Cannot classify non-finite KarmaYoga score: ${String(score)}`)
  }
  const rounded = roundScore(score)
  if (rounded <= 2.33) return 'low'
  if (rounded <= 3.66) return 'moderate'
  return 'high'
}

/** Return the display label (`'Low'`, `'Moderate'`, or `'High'`) for a band. */
export function bandLabel(band: KarmaYogaBand): 'Low' | 'Moderate' | 'High' {
  return BAND_LABELS[band]
}

/**
 * Resolve a frequency or agreement option label (trimmed, case-insensitive) to its
 * 1–5 integer rating. Throws an `Error` for any unrecognized label.
 */
export function optionRating(label: string): number {
  const rating = OPTION_RATINGS.get(label.trim().toLowerCase())
  if (rating === undefined) {
    throw new Error(`Unrecognized KarmaYoga Scale option label: "${label}"`)
  }
  return rating
}

function computeRawScore(
  itemIds: readonly string[],
  ratingsById: ReadonlyMap<string, number>,
  reversed: boolean,
): number {
  let sum = 0
  for (const id of itemIds) {
    const rating = ratingsById.get(id)
    if (rating === undefined) {
      throw new Error(`Missing rating for KarmaYoga Scale item ID "${id}"`)
    }
    sum += rating
  }
  const average = sum / itemIds.length
  return reversed ? 6 - average : average
}

/**
 * Score a completed KarmaYoga Scale submission against the 45-item scoring key.
 *
 * Validates that every required item ID (`'13'`–`'57'`) has a recognized answer and
 * that neither `answers` nor `form.parts` contains unmapped item IDs.
 */
export function scoreKarmaYoga(
  form: Pick<QuestionnaireFormView, 'parts'>,
  answers: Readonly<Record<string, string>>,
): KarmaYogaResult {
  const missingIds: string[] = []
  for (const id of ALL_KARMA_YOGA_ITEM_IDS) {
    if (!Object.hasOwn(answers, id)) {
      missingIds.push(id)
    }
  }
  if (missingIds.length > 0) {
    throw new Error(`Missing KarmaYoga Scale answers for item IDs: ${missingIds.join(', ')}`)
  }

  const unmappedAnswerIds = Object.keys(answers).filter((id) => !REQUIRED_ITEM_IDS.has(id))
  if (unmappedAnswerIds.length > 0) {
    throw new Error(`Unmapped KarmaYoga Scale answer item IDs: ${unmappedAnswerIds.join(', ')}`)
  }

  const ratingsById = new Map<string, number>()
  for (const id of ALL_KARMA_YOGA_ITEM_IDS) {
    const answer = answers[id]
    if (answer === undefined) {
      throw new Error(`Missing KarmaYoga Scale answer for item ID "${id}"`)
    }
    try {
      ratingsById.set(id, optionRating(answer))
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new Error(`Invalid KarmaYoga Scale answer for item ID "${id}": ${detail}`)
    }
  }

  const seenFormItemIds = new Set<string>()
  const answersByPart: AnswerSummaryPart[] = form.parts.map((part) => ({
    id: part.id,
    title: part.title,
    items: part.items.map((item) => {
      if (!REQUIRED_ITEM_IDS.has(item.id)) {
        throw new Error(`Unmapped KarmaYoga Scale form item ID "${item.id}" in part "${part.id}"`)
      }
      if (seenFormItemIds.has(item.id)) {
        throw new Error(`Duplicate KarmaYoga Scale form item ID "${item.id}" in part "${part.id}"`)
      }
      seenFormItemIds.add(item.id)
      const answer = answers[item.id]
      const rating = ratingsById.get(item.id)
      if (answer === undefined || rating === undefined) {
        throw new Error(`Missing KarmaYoga Scale answer for item ID "${item.id}"`)
      }
      return { id: item.id, text: item.text, answer, rating }
    }),
  }))

  const dimensions: DimensionResult[] = KARMA_YOGA_DIMENSIONS.map((dimension) => {
    const copy = DIMENSION_COPY[dimension.id]
    const rawScore = computeRawScore(dimension.itemIds, ratingsById, dimension.reversed)
    const band = classifyBand(rawScore)
    const subFactors: SubFactorResult[] = dimension.subFactors.map((subFactor) => {
      const subCopy = SUB_FACTOR_COPY[subFactor.id]
      const subRawScore = computeRawScore(subFactor.itemIds, ratingsById, dimension.reversed)
      return {
        id: subFactor.id,
        name: subCopy.name,
        description: subCopy.description,
        score: roundScore(subRawScore),
        rawScore: subRawScore,
        band: classifyBand(subRawScore),
        itemIds: subFactor.itemIds,
      }
    })
    return {
      id: dimension.id,
      name: copy.name,
      iast: copy.iast,
      english: copy.english,
      reversed: dimension.reversed,
      score: roundScore(rawScore),
      rawScore,
      band,
      definition: copy.definition,
      interpretation: copy.bands[band],
      itemIds: dimension.itemIds,
      subFactors,
    }
  })

  const overallRawScore =
    dimensions.reduce((total, dimension) => total + dimension.rawScore, 0) / dimensions.length
  const overallBand = classifyBand(overallRawScore)

  return {
    overall: {
      score: roundScore(overallRawScore),
      rawScore: overallRawScore,
      band: overallBand,
      interpretation: OVERALL_INTERPRETATIONS[overallBand],
      overview: KARMA_YOGA_OVERVIEW,
    },
    dimensions,
    answersByPart,
  }
}
