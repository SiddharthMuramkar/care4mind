import { beforeAll, describe, expect, it } from 'vitest'

import { questionnaires, type QuestionnaireFormView } from '@/content'
import {
  ALL_KARMA_YOGA_ITEM_IDS,
  BASIC_DETAILS_MAX_LENGTH,
  DIMENSION_COPY,
  KARMA_YOGA_DIMENSIONS,
  KARMA_YOGA_OVERVIEW,
  OVERALL_INTERPRETATIONS,
  SUB_FACTOR_COPY,
  bandLabel,
  boundBasicDetailValue,
  classifyBand,
  emptyBasicDetails,
  formatScore,
  hasAnyBasicDetails,
  optionRating,
  roundScore,
  scoreKarmaYoga,
  type DimensionId,
  type DimensionResult,
  type KarmaYogaBand,
  type KarmaYogaResult,
  type SubFactorId,
  type SubFactorResult,
} from '@/lib/questionnaires/karmayoga-scale'

const EXPECTED_ITEM_IDS = Array.from({ length: 45 }, (_, index) => String(index + 13))

let form: QuestionnaireFormView

beforeAll(async () => {
  const loaded = await questionnaires.form('karmayoga-scale')
  if (!loaded) {
    throw new Error('Expected karmayoga-scale form to be available from @/content.')
  }
  form = loaded
})

function answersAtOptionIndex(
  sourceForm: QuestionnaireFormView,
  optionIndex: number,
): Record<string, string> {
  const answers: Record<string, string> = {}
  for (const part of sourceForm.parts) {
    for (const item of part.items) {
      const option = item.options[optionIndex]
      if (option === undefined) {
        throw new Error(`Item "${item.id}" has no option at index ${optionIndex}.`)
      }
      answers[item.id] = option
    }
  }
  return answers
}

function dimensionById(result: KarmaYogaResult, id: DimensionId): DimensionResult {
  const dimension = result.dimensions.find((entry) => entry.id === id)
  if (!dimension) {
    throw new Error(`Expected dimension "${id}" in KarmaYogaResult.`)
  }
  return dimension
}

function subFactorById(result: KarmaYogaResult, id: SubFactorId): SubFactorResult {
  for (const dimension of result.dimensions) {
    const subFactor = dimension.subFactors.find((entry) => entry.id === id)
    if (subFactor) return subFactor
  }
  throw new Error(`Expected sub-factor "${id}" in KarmaYogaResult.`)
}

function expectUniformResult(
  result: KarmaYogaResult,
  expectedScore: number,
  expectedBand: KarmaYogaBand,
): void {
  expect(result.overall.score).toBe(expectedScore)
  expect(result.overall.rawScore).toBe(expectedScore)
  expect(result.overall.band).toBe(expectedBand)
  expect(result.overall.interpretation).toBe(OVERALL_INTERPRETATIONS[expectedBand])
  expect(result.overall.overview).toBe(KARMA_YOGA_OVERVIEW)

  expect(result.dimensions).toHaveLength(5)
  let subFactorCount = 0
  for (const dimension of result.dimensions) {
    expect(dimension.score).toBe(expectedScore)
    expect(dimension.rawScore).toBe(expectedScore)
    expect(dimension.band).toBe(expectedBand)
    expect(dimension.interpretation).toBe(DIMENSION_COPY[dimension.id].bands[expectedBand])
    for (const subFactor of dimension.subFactors) {
      subFactorCount += 1
      expect(subFactor.score).toBe(expectedScore)
      expect(subFactor.rawScore).toBe(expectedScore)
      expect(subFactor.band).toBe(expectedBand)
      expect(subFactor.name).toBe(SUB_FACTOR_COPY[subFactor.id].name)
    }
  }
  expect(subFactorCount).toBe(14)
}

describe('KarmaYoga Scale scoring key coverage', () => {
  it('covers all 45 item IDs (13..57) across 5 dimensions and 14 sub-factors with zero duplicates or omissions', () => {
    expect(KARMA_YOGA_DIMENSIONS.map((dimension) => dimension.id)).toEqual([
      'MN',
      'SB',
      'PT',
      'SV',
      'LS',
    ])

    const allSubFactors = KARMA_YOGA_DIMENSIONS.flatMap((dimension) => dimension.subFactors)
    expect(allSubFactors).toHaveLength(14)
    expect(new Set(allSubFactors.map((subFactor) => subFactor.id)).size).toBe(14)

    for (const dimension of KARMA_YOGA_DIMENSIONS) {
      expect(dimension.itemIds).toEqual(
        dimension.subFactors.flatMap((subFactor) => subFactor.itemIds),
      )
    }

    const dimensionItemIds = KARMA_YOGA_DIMENSIONS.flatMap((dimension) => dimension.itemIds)
    const subFactorItemIds = allSubFactors.flatMap((subFactor) => subFactor.itemIds)
    const formItemIds = form.parts.flatMap((part) => part.items.map((item) => item.id))

    for (const ids of [ALL_KARMA_YOGA_ITEM_IDS, dimensionItemIds, subFactorItemIds, formItemIds]) {
      expect(ids).toHaveLength(45)
      expect(new Set(ids).size).toBe(45)
      expect([...ids].sort((a, b) => Number(a) - Number(b))).toEqual(EXPECTED_ITEM_IDS)
    }
  })
})

describe('optionRating', () => {
  it.each([
    ['Never', 1],
    ['Rarely', 2],
    ['Sometimes', 3],
    ['Often', 4],
    ['Always', 5],
    ['Strongly Disagree', 1],
    ['Disagree', 2],
    ['Neither agree nor disagree', 3],
    ['Neither agree or disagree', 3],
    ['Agree', 4],
    ['Strongly Agree', 5],
  ] as const)('maps "%s" to %i', (label, expected) => {
    expect(optionRating(label)).toBe(expected)
  })

  it.each([
    ['never', 1],
    ['  RARELY  ', 2],
    ['sOmEtImEs', 3],
    ['OFTEN', 4],
    ['  always\t', 5],
    ['STRONGLY DISAGREE', 1],
    ['  disagree ', 2],
    ['NEITHER AGREE NOR DISAGREE', 3],
    ['neither agree or disagree', 3],
    ['  Agree  ', 4],
    ['strongly agree', 5],
  ] as const)('matches "%s" case-insensitively with trimming -> %i', (label, expected) => {
    expect(optionRating(label)).toBe(expected)
  })

  it.each(['', '   ', 'Maybe', 'Neutral', 'Very Often', '5', 'Neither'])(
    'throws on unknown label "%s"',
    (unknownLabel) => {
      expect(() => optionRating(unknownLabel)).toThrow(/Unrecognized KarmaYoga Scale option label/)
    },
  )
})

describe('classifyBand and score helpers', () => {
  it.each([
    [1.0, 'low'],
    [2.33, 'low'],
    [2.334, 'low'],
    [2.335, 'moderate'],
    [2.34, 'moderate'],
    [3.0, 'moderate'],
    [3.66, 'moderate'],
    [3.664, 'moderate'],
    [3.665, 'high'],
    [3.67, 'high'],
    [5.0, 'high'],
  ] as const)('classifies %s as %s at exact equal-thirds cut-offs', (score, expected) => {
    expect(classifyBand(score)).toBe(expected)
  })

  it('throws on non-finite scores', () => {
    expect(() => classifyBand(Number.NaN)).toThrow(RangeError)
    expect(() => classifyBand(Number.POSITIVE_INFINITY)).toThrow(RangeError)
    expect(() => classifyBand(Number.NEGATIVE_INFINITY)).toThrow(RangeError)
  })

  it('formats labels, rounded scores, and basic detail presence', () => {
    expect(bandLabel('low')).toBe('Low')
    expect(bandLabel('moderate')).toBe('Moderate')
    expect(bandLabel('high')).toBe('High')
    expect(roundScore(2.335)).toBe(2.34)
    expect(roundScore(-0)).toBe(0)
    expect(formatScore(3)).toBe('3.00')
    expect(hasAnyBasicDetails(emptyBasicDetails())).toBe(false)
    expect(hasAnyBasicDetails({ ...emptyBasicDetails(), name: '   ' })).toBe(false)
    expect(hasAnyBasicDetails({ ...emptyBasicDetails(), organization: 'Care4Mind' })).toBe(true)
  })
})

describe('scoreKarmaYoga', () => {
  it('scores clicking UI option index 0 on every real form item as 1.00 (low) everywhere', () => {
    const result = scoreKarmaYoga(form, answersAtOptionIndex(form, 0))
    expectUniformResult(result, 1, 'low')
  })

  it('scores clicking UI option index 4 on every real form item as 5.00 (high) everywhere', () => {
    const result = scoreKarmaYoga(form, answersAtOptionIndex(form, 4))
    expectUniformResult(result, 5, 'high')
  })

  it('scores clicking UI option index 2 (neutral) on every real form item as 3.00 (moderate) everywhere', () => {
    const answers = answersAtOptionIndex(form, 2)
    for (const answer of Object.values(answers)) {
      expect(['Sometimes', 'Neither agree nor disagree']).toContain(answer)
    }
    const result = scoreKarmaYoga(form, answers)
    expectUniformResult(result, 3, 'moderate')
  })

  it('computes mixed known answers using dimension reversal and an unweighted 5-dimension overall mean', () => {
    const answers: Record<string, string> = {}
    const answerByDimension: Readonly<Record<DimensionId, string>> = {
      MN: 'Never', // reversed: 6 - 1 = 5.00 (high)
      SB: 'Always', // reversed: 6 - 5 = 1.00 (low)
      PT: 'Neither agree nor disagree', // reversed: 6 - 3 = 3.00 (moderate)
      SV: 'Strongly Agree', // direct: 5.00 (high)
      LS: 'Strongly Disagree', // direct: 1.00 (low)
    }

    for (const dimension of KARMA_YOGA_DIMENSIONS) {
      for (const id of dimension.itemIds) {
        answers[id] = answerByDimension[dimension.id]
      }
    }

    const result = scoreKarmaYoga(form, answers)

    expect(dimensionById(result, 'MN')).toMatchObject({ score: 5, rawScore: 5, band: 'high' })
    expect(dimensionById(result, 'SB')).toMatchObject({ score: 1, rawScore: 1, band: 'low' })
    expect(dimensionById(result, 'PT')).toMatchObject({ score: 3, rawScore: 3, band: 'moderate' })
    expect(dimensionById(result, 'SV')).toMatchObject({ score: 5, rawScore: 5, band: 'high' })
    expect(dimensionById(result, 'LS')).toMatchObject({ score: 1, rawScore: 1, band: 'low' })

    // Unweighted mean of [5, 1, 3, 5, 1] = 3.00 (not the item-weighted 123/45 = 2.73).
    expect(result.overall.score).toBe(3)
    expect(result.overall.rawScore).toBe(3)
    expect(result.overall.band).toBe('moderate')

    // Verify LS also scores direct 1.00 (low) when answered with 'Never'.
    const lsNeverAnswers: Record<string, string> = { ...answers }
    const lsConfig = KARMA_YOGA_DIMENSIONS.find((dimension) => dimension.id === 'LS')
    if (!lsConfig) throw new Error('Expected LS dimension config.')
    for (const id of lsConfig.itemIds) {
      lsNeverAnswers[id] = 'Never'
    }
    const lsNeverResult = scoreKarmaYoga(form, lsNeverAnswers)
    expect(dimensionById(lsNeverResult, 'LS')).toMatchObject({ score: 1, rawScore: 1, band: 'low' })
    expect(lsNeverResult.overall).toMatchObject({ score: 3, rawScore: 3, band: 'moderate' })
  })

  it('respects Part 2 swapped item order (57, 53, 54, 55, 56, 52) when scoring LS1 and LS2', () => {
    const part2 = form.parts[1]
    if (!part2) throw new Error('Expected Part 2 in karmayoga-scale form.')
    expect(part2.items.map((item) => item.id)).toEqual(['57', '53', '54', '55', '56', '52'])

    const baseline = answersAtOptionIndex(form, 2)
    const answersWithFrequencyLabels: Record<string, string> = {
      ...baseline,
      '52': 'Always',
      '53': 'Always',
      '54': 'Always',
      '55': 'Never',
      '56': 'Never',
      '57': 'Never',
    }

    const result = scoreKarmaYoga(form, answersWithFrequencyLabels)
    expect(subFactorById(result, 'LS1')).toMatchObject({ score: 5, rawScore: 5, band: 'high' })
    expect(subFactorById(result, 'LS2')).toMatchObject({ score: 1, rawScore: 1, band: 'low' })
    expect(subFactorById(result, 'LS3')).toMatchObject({ score: 3, rawScore: 3, band: 'moderate' })
    expect(dimensionById(result, 'LS')).toMatchObject({ score: 3, rawScore: 3, band: 'moderate' })

    // Presentation order in answersByPart remains 57, 53, 54, 55, 56, 52.
    expect(result.answersByPart[1]?.items.map(({ id, rating }) => ({ id, rating }))).toEqual([
      { id: '57', rating: 1 },
      { id: '53', rating: 5 },
      { id: '54', rating: 5 },
      { id: '55', rating: 1 },
      { id: '56', rating: 1 },
      { id: '52', rating: 5 },
    ])

    // Agreement labels on Part 2 produce identical LS1 / LS2 scores.
    const answersWithAgreementLabels: Record<string, string> = {
      ...baseline,
      '52': 'Strongly Agree',
      '53': 'Strongly Agree',
      '54': 'Strongly Agree',
      '55': 'Strongly Disagree',
      '56': 'Strongly Disagree',
      '57': 'Strongly Disagree',
    }
    const agreementResult = scoreKarmaYoga(form, answersWithAgreementLabels)
    expect(subFactorById(agreementResult, 'LS1')).toMatchObject({ score: 5, band: 'high' })
    expect(subFactorById(agreementResult, 'LS2')).toMatchObject({ score: 1, band: 'low' })
  })

  it('throws descriptive errors when answers are missing, unmapped, or invalid', () => {
    const complete = answersAtOptionIndex(form, 2)

    const { '27': _removed, ...missingOne } = complete
    expect(_removed).toBeDefined()
    expect(() => scoreKarmaYoga(form, missingOne)).toThrow(
      /Missing KarmaYoga Scale answers for item IDs: 27/,
    )

    const { '13': _first, '57': _last, ...missingTwo } = complete
    expect(_first).toBeDefined()
    expect(_last).toBeDefined()
    expect(() => scoreKarmaYoga(form, missingTwo)).toThrow(
      /Missing KarmaYoga Scale answers for item IDs:.*13.*57|Missing KarmaYoga Scale answers for item IDs:.*57.*13/,
    )

    expect(() => scoreKarmaYoga(form, {})).toThrow(/Missing KarmaYoga Scale answers for item IDs:/)

    expect(() => scoreKarmaYoga(form, { ...complete, '99': 'Always' })).toThrow(
      /Unmapped KarmaYoga Scale answer item IDs: 99/,
    )

    expect(() => scoreKarmaYoga(form, { ...complete, '15': 'Not a valid option' })).toThrow(
      /Invalid KarmaYoga Scale answer for item ID "15"/,
    )
  })

  it('bounds basic detail values without splitting surrogate pairs', () => {
    expect(boundBasicDetailValue('short', BASIC_DETAILS_MAX_LENGTH.name)).toBe('short')
    expect(boundBasicDetailValue('a'.repeat(500), BASIC_DETAILS_MAX_LENGTH.name)).toHaveLength(
      BASIC_DETAILS_MAX_LENGTH.name,
    )
    // A 2-code-unit emoji straddling the boundary must not leave a lone high surrogate.
    const withSurrogate = 'abc🧘def'
    expect(boundBasicDetailValue(withSurrogate, 4)).toBe('abc')
    expect(boundBasicDetailValue(withSurrogate, 5)).toBe('abc🧘')
  })
})
