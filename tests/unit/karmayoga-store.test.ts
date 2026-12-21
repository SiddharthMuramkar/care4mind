import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  BASIC_DETAILS_MAX_LENGTH,
  classifyBand,
  emptyBasicDetails,
  type BasicDetails,
  type DimensionId,
  type DimensionResult,
  type KarmaYogaResult,
  type SubFactorId,
  type SubFactorResult,
} from '@/lib/questionnaires/karmayoga-scale/scoring'

import {
  DIMENSION_IDS,
  SUB_FACTOR_IDS,
  StorageUnavailableError,
  SubmissionConflictError,
  computeDashboardStats,
  deleteSubmissionById,
  deleteSubmissionsByAccountUserId,
  getSubmissionById,
  isStorageConfigured,
  listAllSubmissionRecords,
  listSubmissions,
  saveSubmission,
  type DimensionScoresMap,
  type NewSubmissionInput,
  type SubFactorScoresMap,
  type SubmissionSummary,
} from '@/lib/questionnaires/karmayoga-scale/submissions-store'

const neonMocks = vi.hoisted(() => {
  const sql = vi.fn()
  const neon = vi.fn(() => sql)
  return { neon, sql }
})

vi.mock('@neondatabase/serverless', () => ({
  neon: neonMocks.neon,
}))

const SUB_FACTORS_BY_DIMENSION: Record<DimensionId, readonly SubFactorId[]> = {
  MN: ['MN1', 'MN2', 'MN3', 'MN4'],
  SB: ['SB1', 'SB2', 'SB3'],
  PT: ['PT1', 'PT2', 'PT3'],
  SV: ['SV1'],
  LS: ['LS1', 'LS2', 'LS3'],
}

function makeResult(
  score: number,
  overrides: Partial<Record<DimensionId, number>> = {},
): KarmaYogaResult {
  const dimensions: DimensionResult[] = DIMENSION_IDS.map((id) => {
    const dimScore = overrides[id] ?? score
    const subFactors: SubFactorResult[] = SUB_FACTORS_BY_DIMENSION[id].map((subId) => ({
      id: subId,
      name: subId,
      description: '',
      score: dimScore,
      rawScore: dimScore,
      band: classifyBand(dimScore),
      itemIds: [],
    }))
    return {
      id,
      name: id,
      iast: id,
      english: id,
      reversed: id === 'MN' || id === 'SB' || id === 'PT',
      score: dimScore,
      rawScore: dimScore,
      band: classifyBand(dimScore),
      definition: '',
      interpretation: '',
      itemIds: [],
      subFactors,
    }
  })

  return {
    overall: {
      score,
      rawScore: score,
      band: classifyBand(score),
      interpretation: '',
      overview: '',
    },
    dimensions,
    answersByPart: [],
  }
}

function makeInput(
  clientSubmissionId: string,
  overrides: Partial<Omit<NewSubmissionInput, 'clientSubmissionId' | 'details'>> & {
    details?: Partial<BasicDetails>
  } = {},
): NewSubmissionInput {
  return {
    clientSubmissionId,
    accountUserId: overrides.accountUserId ?? null,
    accountEmail: overrides.accountEmail ?? null,
    accountName: overrides.accountName ?? null,
    details: { ...emptyBasicDetails(), ...overrides.details },
    result: overrides.result ?? makeResult(3.5),
    answers: overrides.answers ?? { '13': 'Sometimes', '14': 'Often' },
  }
}

function makeDimensionScores(scores: Record<DimensionId, number>): DimensionScoresMap {
  return {
    MN: { score: scores.MN, band: classifyBand(scores.MN) },
    SB: { score: scores.SB, band: classifyBand(scores.SB) },
    PT: { score: scores.PT, band: classifyBand(scores.PT) },
    SV: { score: scores.SV, band: classifyBand(scores.SV) },
    LS: { score: scores.LS, band: classifyBand(scores.LS) },
  }
}

function makeSubFactorScores(score: number): SubFactorScoresMap {
  const entries = SUB_FACTOR_IDS.map((id) => [id, { score, band: classifyBand(score) }])
  return Object.fromEntries(entries) as SubFactorScoresMap
}

function makeSummary(overrides: Partial<SubmissionSummary>): SubmissionSummary {
  const overallScore = overrides.overallScore ?? 3
  return {
    id: overrides.id ?? 'sub-1',
    clientSubmissionId: overrides.clientSubmissionId ?? 'client-1',
    submittedAt: overrides.submittedAt ?? '2026-01-01T10:00:00.000Z',
    accountUserId: overrides.accountUserId ?? null,
    accountEmail: overrides.accountEmail ?? null,
    accountName: overrides.accountName ?? null,
    respondentName: overrides.respondentName ?? '',
    respondentEmail: overrides.respondentEmail ?? '',
    respondentAge: overrides.respondentAge ?? '',
    respondentGender: overrides.respondentGender ?? '',
    respondentOrganization: overrides.respondentOrganization ?? '',
    respondentExperienceYears: overrides.respondentExperienceYears ?? '',
    reportedDate: overrides.reportedDate ?? '',
    overallScore,
    overallBand: overrides.overallBand ?? classifyBand(overallScore),
    dimensionScores:
      overrides.dimensionScores ?? makeDimensionScores({ MN: 3, SB: 3, PT: 3, SV: 3, LS: 3 }),
  }
}

let tempDir: string | undefined

beforeEach(() => {
  neonMocks.neon.mockClear()
  neonMocks.sql.mockReset()
  vi.stubEnv('DATABASE_URL', '')
  vi.stubEnv('SURVEY_STORAGE_FILE', '')
  vi.stubEnv('VERCEL_ENV', 'preview')
})

afterEach(() => {
  vi.unstubAllEnvs()
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true })
    tempDir = undefined
  }
})

describe('storage configuration resolution', () => {
  it('detects Neon, non-production file storage, and unconfigured environments', () => {
    expect(isStorageConfigured()).toBe(false)

    vi.stubEnv('SURVEY_STORAGE_FILE', '/tmp/unused.json')
    expect(isStorageConfigured()).toBe(true)

    vi.stubEnv('VERCEL_ENV', 'production')
    expect(isStorageConfigured()).toBe(false)

    vi.stubEnv('DATABASE_URL', 'postgres://user:pass@host/db')
    expect(isStorageConfigured()).toBe(true)
  })

  it('throws StorageUnavailableError for every operation when unconfigured', async () => {
    await expect(saveSubmission(makeInput('client-1'))).rejects.toBeInstanceOf(
      StorageUnavailableError,
    )
    await expect(listSubmissions()).rejects.toBeInstanceOf(StorageUnavailableError)
    await expect(listAllSubmissionRecords()).rejects.toBeInstanceOf(StorageUnavailableError)
    await expect(getSubmissionById('id-1')).rejects.toBeInstanceOf(StorageUnavailableError)
    await expect(deleteSubmissionById('id-1')).rejects.toBeInstanceOf(StorageUnavailableError)
    await expect(deleteSubmissionsByAccountUserId('user-1')).rejects.toBeInstanceOf(
      StorageUnavailableError,
    )
  })
})

describe('file storage backend', () => {
  function enableTempFile(): string {
    tempDir = mkdtempSync(join(tmpdir(), 'c4m-ky-store-'))
    const filePath = join(tempDir, 'nested', 'submissions.json')
    vi.stubEnv('SURVEY_STORAGE_FILE', filePath)
    return filePath
  }

  it('returns empty lists on ENOENT, updates same-owner resubmissions, and rejects cross-owner conflicts', async () => {
    enableTempFile()
    expect(await listSubmissions()).toEqual([])
    expect(await listAllSubmissionRecords()).toEqual([])

    const first = await saveSubmission(
      makeInput('11111111-1111-4111-8111-111111111111', {
        accountUserId: '  user_1  ',
        accountEmail: '   ',
        accountName: 'Asha',
        details: {
          name: `  ${'A'.repeat(BASIC_DETAILS_MAX_LENGTH.name + 20)}  `,
          email: 'asha@example.org',
          organization: 'Institute',
        },
      }),
    )
    expect(first.created).toBe(true)

    const updated = await saveSubmission(
      makeInput('11111111-1111-4111-8111-111111111111', {
        accountUserId: 'user_1',
        accountEmail: 'asha@example.org',
        accountName: 'Asha',
        details: {
          name: 'Asha Updated',
          email: 'asha@example.org',
          organization: 'Revised Institute',
        },
        result: makeResult(4.25),
        answers: { '13': 'Always', '14': 'Often' },
      }),
    )
    expect(updated).toEqual({
      id: first.id,
      submittedAt: first.submittedAt,
      created: false,
    })

    await expect(
      saveSubmission(
        makeInput('11111111-1111-4111-8111-111111111111', {
          accountUserId: 'other_user',
          details: { name: 'Intruder' },
        }),
      ),
    ).rejects.toBeInstanceOf(SubmissionConflictError)

    const summaries = await listSubmissions()
    expect(summaries).toHaveLength(1)
    const summary = summaries[0]
    expect(summary?.accountUserId).toBe('user_1')
    expect(summary?.accountEmail).toBe('asha@example.org')
    expect(summary?.respondentName).toBe('Asha Updated')
    expect(summary?.respondentOrganization).toBe('Revised Institute')
    expect(summary?.overallScore).toBe(4.25)
    expect(summary && 'answers' in summary).toBe(false)
    expect(summary && 'subFactorScores' in summary).toBe(false)

    const full = await getSubmissionById(first.id)
    expect(full?.answers).toEqual({ '13': 'Always', '14': 'Often' })
    expect(full?.subFactorScores.MN1).toEqual({ score: 4.25, band: 'high' })
    expect(await getSubmissionById('missing')).toBeNull()
  })

  it('serializes concurrent writes and supports ordering and deletion', async () => {
    enableTempFile()
    const results = await Promise.all([
      saveSubmission(
        makeInput('11111111-1111-4111-8111-111111111111', { accountUserId: 'user-a' }),
      ),
      saveSubmission(
        makeInput('22222222-2222-4222-8222-222222222222', { accountUserId: 'user-a' }),
      ),
      saveSubmission(
        makeInput('33333333-3333-4333-8333-333333333333', { accountUserId: 'user-b' }),
      ),
    ])

    const all = await listAllSubmissionRecords()
    expect(all).toHaveLength(3)
    const firstId = results[0]?.id ?? ''
    expect(await deleteSubmissionById('nonexistent')).toBe(false)
    expect(await deleteSubmissionById(firstId)).toBe(true)
    expect(await deleteSubmissionsByAccountUserId('user-a')).toBe(1)
    expect(await deleteSubmissionsByAccountUserId('user-a')).toBe(0)

    const remaining = await listSubmissions()
    expect(remaining).toHaveLength(1)
    expect(remaining[0]?.accountUserId).toBe('user-b')
  })
})

describe('Neon storage backend', () => {
  beforeEach(() => {
    vi.stubEnv('DATABASE_URL', 'postgres://user:pass@host/db')
  })

  it('handles insert creation, same-owner upsert, and cross-owner conflict', async () => {
    const createdAt = new Date('2026-02-01T12:00:00.000Z')
    neonMocks.sql.mockResolvedValueOnce([{ id: 'row-1', submitted_at: createdAt, created: true }])

    const created = await saveSubmission(makeInput('client-1'))
    expect(created).toEqual({
      id: 'row-1',
      submittedAt: '2026-02-01T12:00:00.000Z',
      created: true,
    })
    expect(neonMocks.neon).toHaveBeenCalledWith('postgres://user:pass@host/db')
    const insertValues = neonMocks.sql.mock.calls[0]?.slice(1) ?? []
    expect(insertValues).toContain(JSON.stringify({ '13': 'Sometimes', '14': 'Often' }))

    neonMocks.sql.mockResolvedValueOnce([
      { id: 'row-1', submitted_at: '2026-02-01T12:00:00.000Z', created: false },
    ])

    const existing = await saveSubmission(makeInput('client-1'))
    expect(existing).toEqual({
      id: 'row-1',
      submittedAt: '2026-02-01T12:00:00.000Z',
      created: false,
    })

    neonMocks.sql.mockResolvedValueOnce([])
    await expect(
      saveSubmission(makeInput('client-1', { accountUserId: 'other-user' })),
    ).rejects.toBeInstanceOf(SubmissionConflictError)
  })

  it('coerces NUMERIC, TIMESTAMPTZ, and JSONB values on reads and returns delete counts', async () => {
    const dimScores = makeDimensionScores({ MN: 4, SB: 3, PT: 2, SV: 5, LS: 4 })
    const subScores = makeSubFactorScores(3.5)
    const row = {
      id: 'row-1',
      client_submission_id: 'client-1',
      submitted_at: new Date('2026-02-02T08:30:00.000Z'),
      account_user_id: 'user-1',
      account_email: 'user@example.org',
      account_name: 'Dev',
      respondent_name: 'Dev',
      respondent_email: 'dev@example.org',
      respondent_age: '31',
      respondent_gender: 'Non-binary',
      respondent_organization: 'Lab',
      respondent_experience_years: '6',
      reported_date: '2026-02-02',
      overall_score: '3.60',
      overall_band: 'moderate',
      dimension_scores: JSON.stringify(dimScores),
      sub_factor_scores: subScores,
      answers: JSON.stringify({ '13': 'Always' }),
    }

    neonMocks.sql.mockResolvedValueOnce([row])
    const summaries = await listSubmissions()
    expect(summaries[0]?.overallScore).toBe(3.6)
    expect(summaries[0]?.submittedAt).toBe('2026-02-02T08:30:00.000Z')
    expect(summaries[0]?.dimensionScores.SV).toEqual({ score: 5, band: 'high' })

    neonMocks.sql.mockResolvedValueOnce([row])
    const records = await listAllSubmissionRecords()
    expect(records[0]?.subFactorScores.MN1).toEqual({ score: 3.5, band: 'moderate' })
    expect(records[0]?.answers).toEqual({ '13': 'Always' })

    neonMocks.sql.mockResolvedValueOnce([])
    expect(await getSubmissionById('missing')).toBeNull()

    neonMocks.sql.mockResolvedValueOnce([{ id: 'row-1' }])
    expect(await deleteSubmissionById('row-1')).toBe(true)

    neonMocks.sql.mockResolvedValueOnce([])
    expect(await deleteSubmissionById('missing')).toBe(false)

    neonMocks.sql.mockResolvedValueOnce([{ id: 'row-1' }, { id: 'row-2' }])
    expect(await deleteSubmissionsByAccountUserId('user-1')).toBe(2)
  })
})

describe('computeDashboardStats', () => {
  it('returns zeroed counts and null means when given no submissions', () => {
    expect(computeDashboardStats([])).toEqual({
      totalSubmissions: 0,
      uniqueRespondents: 0,
      meanOverallScore: null,
      bandCounts: { low: 0, moderate: 0, high: 0 },
      dimensionMeans: { MN: null, SB: null, PT: null, SV: null, LS: null },
      latestSubmittedAt: null,
    })
  })

  it('deduplicates respondents by normalized identity fallback and averages scores', () => {
    const stats = computeDashboardStats([
      makeSummary({
        id: '1',
        submittedAt: '2026-01-01T10:00:00.000Z',
        accountEmail: '  Alice@Example.com ',
        overallScore: 2.0,
        overallBand: 'low',
        dimensionScores: makeDimensionScores({ MN: 1, SB: 2, PT: 2, SV: 2, LS: 3 }),
      }),
      makeSummary({
        id: '2',
        submittedAt: '2026-01-03T12:00:00.000Z',
        accountEmail: '   ',
        respondentEmail: 'ALICE@example.com',
        overallScore: 4.0,
        overallBand: 'high',
        dimensionScores: makeDimensionScores({ MN: 5, SB: 4, PT: 4, SV: 4, LS: 3 }),
      }),
      makeSummary({
        id: '3',
        submittedAt: '2026-01-02T11:00:00.000Z',
        accountUserId: 'user-bob',
        overallScore: 3.1,
        overallBand: 'moderate',
        dimensionScores: makeDimensionScores({ MN: 3, SB: 3, PT: 4, SV: 3, LS: 2.5 }),
      }),
      makeSummary({
        id: '4',
        submittedAt: '2026-01-02T09:00:00.000Z',
        overallScore: 2.9,
        overallBand: 'moderate',
        dimensionScores: makeDimensionScores({ MN: 3, SB: 3, PT: 2, SV: 3, LS: 3.5 }),
      }),
    ])

    expect(stats).toEqual({
      totalSubmissions: 4,
      uniqueRespondents: 3,
      meanOverallScore: 3,
      bandCounts: { low: 1, moderate: 2, high: 1 },
      dimensionMeans: { MN: 3, SB: 3, PT: 3, SV: 3, LS: 3 },
      latestSubmittedAt: '2026-01-03T12:00:00.000Z',
    })
  })
})
