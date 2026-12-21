import 'server-only'

import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { neon } from '@neondatabase/serverless'

import {
  BASIC_DETAILS_MAX_LENGTH,
  boundBasicDetailValue,
  roundScore,
  type BasicDetails,
  type DimensionId,
  type KarmaYogaBand,
  type KarmaYogaResult,
  type SubFactorId,
} from './scoring'

/** Ordered KarmaYoga dimension identifiers stored on every submission. */
export const DIMENSION_IDS = ['MN', 'SB', 'PT', 'SV', 'LS'] as const

/** Ordered KarmaYoga sub-factor identifiers stored on every submission. */
export const SUB_FACTOR_IDS = [
  'MN1',
  'MN2',
  'MN3',
  'MN4',
  'SB1',
  'SB2',
  'SB3',
  'PT1',
  'PT2',
  'PT3',
  'SV1',
  'LS1',
  'LS2',
  'LS3',
] as const

export interface StoredDimensionScore {
  score: number
  band: KarmaYogaBand
}

export type DimensionScoresMap = Record<DimensionId, StoredDimensionScore>
export type SubFactorScoresMap = Record<SubFactorId, StoredDimensionScore>

export interface SubmissionSummary {
  id: string
  clientSubmissionId: string
  submittedAt: string
  accountUserId: string | null
  accountEmail: string | null
  accountName: string | null
  respondentName: string
  respondentEmail: string
  respondentAge: string
  respondentGender: string
  respondentOrganization: string
  respondentExperienceYears: string
  reportedDate: string
  overallScore: number
  overallBand: KarmaYogaBand
  dimensionScores: DimensionScoresMap
}

export interface SubmissionRecord extends SubmissionSummary {
  subFactorScores: SubFactorScoresMap
  answers: Record<string, string>
}

export interface NewSubmissionInput {
  clientSubmissionId: string
  accountUserId: string | null
  accountEmail: string | null
  accountName: string | null
  details: BasicDetails
  result: KarmaYogaResult
  answers: Readonly<Record<string, string>>
}

export interface SaveSubmissionResult {
  id: string
  submittedAt: string
  created: boolean
}

export interface DashboardStats {
  totalSubmissions: number
  uniqueRespondents: number
  meanOverallScore: number | null
  bandCounts: Record<KarmaYogaBand, number>
  dimensionMeans: Record<DimensionId, number | null>
  latestSubmittedAt: string | null
}

/** Raised when no submission storage backend is configured for the current environment. */
export class StorageUnavailableError extends Error {
  constructor(message = 'KarmaYoga submission storage is not configured.') {
    super(message)
    this.name = 'StorageUnavailableError'
  }
}

/** Raised when a clientSubmissionId is already owned by a different account. */
export class SubmissionConflictError extends Error {
  constructor(message = 'Submission ID conflicts with an existing record.') {
    super(message)
    this.name = 'SubmissionConflictError'
  }
}

type StorageBackend = { kind: 'neon'; url: string } | { kind: 'file'; path: string }

function resolveStorage(): StorageBackend | null {
  const databaseUrl = process.env.DATABASE_URL?.trim()
  if (databaseUrl) return { kind: 'neon', url: databaseUrl }

  const storageFile = process.env.SURVEY_STORAGE_FILE?.trim()
  if (process.env.VERCEL_ENV !== 'production' && storageFile) {
    return { kind: 'file', path: storageFile }
  }

  return null
}

function requireStorage(): StorageBackend {
  const backend = resolveStorage()
  if (!backend) throw new StorageUnavailableError()
  return backend
}

/** Return `true` when either Neon (`DATABASE_URL`) or non-production file storage is configured. */
export function isStorageConfigured(): boolean {
  return resolveStorage() !== null
}

let fileWriteQueue: Promise<unknown> = Promise.resolve()

function enqueueFileWrite<T>(task: () => T): Promise<T> {
  const next = fileWriteQueue.then(task, task)
  fileWriteQueue = next.catch(() => {})
  return next
}

function readFileRecords(filePath: string): SubmissionRecord[] {
  try {
    const raw = readFileSync(filePath, 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      throw new Error(`Expected JSON array in survey storage file "${filePath}".`)
    }
    return parsed as SubmissionRecord[]
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return []
    }
    throw error
  }
}

function writeFileRecords(filePath: string, records: readonly SubmissionRecord[]): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`
  writeFileSync(tmpPath, `${JSON.stringify(records, null, 2)}\n`, 'utf8')
  renameSync(tmpPath, filePath)
}

function normalizeNullableText(value: string | null): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function normalizeDetails(details: BasicDetails) {
  return {
    respondentName: boundBasicDetailValue(details.name.trim(), BASIC_DETAILS_MAX_LENGTH.name),
    respondentEmail: boundBasicDetailValue(details.email.trim(), BASIC_DETAILS_MAX_LENGTH.email),
    respondentAge: boundBasicDetailValue(details.age.trim(), BASIC_DETAILS_MAX_LENGTH.age),
    respondentGender: boundBasicDetailValue(details.gender.trim(), BASIC_DETAILS_MAX_LENGTH.gender),
    respondentOrganization: boundBasicDetailValue(
      details.organization.trim(),
      BASIC_DETAILS_MAX_LENGTH.organization,
    ),
    respondentExperienceYears: boundBasicDetailValue(
      details.experienceYears.trim(),
      BASIC_DETAILS_MAX_LENGTH.experienceYears,
    ),
    reportedDate: boundBasicDetailValue(details.date.trim(), BASIC_DETAILS_MAX_LENGTH.date),
  }
}

function extractScores(result: KarmaYogaResult): {
  dimensionScores: DimensionScoresMap
  subFactorScores: SubFactorScoresMap
} {
  const dimMap = new Map<DimensionId, StoredDimensionScore>()
  const subMap = new Map<SubFactorId, StoredDimensionScore>()

  for (const dimension of result.dimensions) {
    dimMap.set(dimension.id, { score: roundScore(dimension.score), band: dimension.band })
    for (const subFactor of dimension.subFactors) {
      subMap.set(subFactor.id, { score: roundScore(subFactor.score), band: subFactor.band })
    }
  }

  const getDim = (id: DimensionId): StoredDimensionScore => {
    const entry = dimMap.get(id)
    if (!entry) throw new Error(`Missing dimension score for "${id}".`)
    return entry
  }
  const getSub = (id: SubFactorId): StoredDimensionScore => {
    const entry = subMap.get(id)
    if (!entry) throw new Error(`Missing sub-factor score for "${id}".`)
    return entry
  }

  return {
    dimensionScores: {
      MN: getDim('MN'),
      SB: getDim('SB'),
      PT: getDim('PT'),
      SV: getDim('SV'),
      LS: getDim('LS'),
    },
    subFactorScores: {
      MN1: getSub('MN1'),
      MN2: getSub('MN2'),
      MN3: getSub('MN3'),
      MN4: getSub('MN4'),
      SB1: getSub('SB1'),
      SB2: getSub('SB2'),
      SB3: getSub('SB3'),
      PT1: getSub('PT1'),
      PT2: getSub('PT2'),
      PT3: getSub('PT3'),
      SV1: getSub('SV1'),
      LS1: getSub('LS1'),
      LS2: getSub('LS2'),
      LS3: getSub('LS3'),
    },
  }
}

function toIsoTimestamp(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value)
}

function toNullableString(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value)
}

function toText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value)
}

function parseJson<T>(value: unknown): T {
  if (typeof value === 'string') return JSON.parse(value) as T
  if (value === null || value === undefined) {
    throw new Error('Expected JSONB value in karmayoga_submissions row.')
  }
  return value as T
}

function toBand(value: unknown): KarmaYogaBand {
  if (value === 'low' || value === 'moderate' || value === 'high') return value
  throw new Error(`Invalid overall_band value in karmayoga_submissions row: ${String(value)}`)
}

function toSummary(record: SubmissionRecord): SubmissionSummary {
  return {
    id: record.id,
    clientSubmissionId: record.clientSubmissionId,
    submittedAt: record.submittedAt,
    accountUserId: record.accountUserId,
    accountEmail: record.accountEmail,
    accountName: record.accountName,
    respondentName: record.respondentName,
    respondentEmail: record.respondentEmail,
    respondentAge: record.respondentAge,
    respondentGender: record.respondentGender,
    respondentOrganization: record.respondentOrganization,
    respondentExperienceYears: record.respondentExperienceYears,
    reportedDate: record.reportedDate,
    overallScore: record.overallScore,
    overallBand: record.overallBand,
    dimensionScores: record.dimensionScores,
  }
}

function mapSummaryRow(row: Record<string, unknown>): SubmissionSummary {
  return {
    id: String(row.id),
    clientSubmissionId: String(row.client_submission_id),
    submittedAt: toIsoTimestamp(row.submitted_at),
    accountUserId: toNullableString(row.account_user_id),
    accountEmail: toNullableString(row.account_email),
    accountName: toNullableString(row.account_name),
    respondentName: toText(row.respondent_name),
    respondentEmail: toText(row.respondent_email),
    respondentAge: toText(row.respondent_age),
    respondentGender: toText(row.respondent_gender),
    respondentOrganization: toText(row.respondent_organization),
    respondentExperienceYears: toText(row.respondent_experience_years),
    reportedDate: toText(row.reported_date),
    overallScore: Number(row.overall_score),
    overallBand: toBand(row.overall_band),
    dimensionScores: parseJson<DimensionScoresMap>(row.dimension_scores),
  }
}

function mapRecordRow(row: Record<string, unknown>): SubmissionRecord {
  return {
    ...mapSummaryRow(row),
    subFactorScores: parseJson<SubFactorScoresMap>(row.sub_factor_scores),
    answers: parseJson<Record<string, string>>(row.answers),
  }
}

function compareSubmittedAtDesc(a: SubmissionSummary, b: SubmissionSummary): number {
  const aMs = Date.parse(a.submittedAt)
  const bMs = Date.parse(b.submittedAt)
  if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
    return bMs - aMs
  }
  return b.submittedAt.localeCompare(a.submittedAt)
}

/** Persist a scored KarmaYoga submission idempotently on `clientSubmissionId`, updating in place for the same owner. */
export async function saveSubmission(input: NewSubmissionInput): Promise<SaveSubmissionResult> {
  const backend = requireStorage()
  const accountUserId = normalizeNullableText(input.accountUserId)
  const accountEmail = normalizeNullableText(input.accountEmail)
  const accountName = normalizeNullableText(input.accountName)
  const details = normalizeDetails(input.details)
  const overallScore = roundScore(input.result.overall.score)
  const overallBand = input.result.overall.band
  const { dimensionScores, subFactorScores } = extractScores(input.result)
  const answers: Record<string, string> = { ...input.answers }

  if (backend.kind === 'neon') {
    const sql = neon(backend.url)
    const rows = await sql`
      INSERT INTO karmayoga_submissions (
        client_submission_id,
        account_user_id,
        account_email,
        account_name,
        respondent_name,
        respondent_email,
        respondent_age,
        respondent_gender,
        respondent_organization,
        respondent_experience_years,
        reported_date,
        overall_score,
        overall_band,
        dimension_scores,
        sub_factor_scores,
        answers
      ) VALUES (
        ${input.clientSubmissionId},
        ${accountUserId},
        ${accountEmail},
        ${accountName},
        ${details.respondentName},
        ${details.respondentEmail},
        ${details.respondentAge},
        ${details.respondentGender},
        ${details.respondentOrganization},
        ${details.respondentExperienceYears},
        ${details.reportedDate},
        ${overallScore},
        ${overallBand},
        ${JSON.stringify(dimensionScores)}::jsonb,
        ${JSON.stringify(subFactorScores)}::jsonb,
        ${JSON.stringify(answers)}::jsonb
      )
      ON CONFLICT (client_submission_id) DO UPDATE SET
        account_email = EXCLUDED.account_email,
        account_name = EXCLUDED.account_name,
        respondent_name = EXCLUDED.respondent_name,
        respondent_email = EXCLUDED.respondent_email,
        respondent_age = EXCLUDED.respondent_age,
        respondent_gender = EXCLUDED.respondent_gender,
        respondent_organization = EXCLUDED.respondent_organization,
        respondent_experience_years = EXCLUDED.respondent_experience_years,
        reported_date = EXCLUDED.reported_date,
        overall_score = EXCLUDED.overall_score,
        overall_band = EXCLUDED.overall_band,
        dimension_scores = EXCLUDED.dimension_scores,
        sub_factor_scores = EXCLUDED.sub_factor_scores,
        answers = EXCLUDED.answers
      WHERE karmayoga_submissions.account_user_id IS NOT DISTINCT FROM EXCLUDED.account_user_id
      RETURNING id, submitted_at, (xmax = 0) AS created
    `
    const row = rows[0]
    if (!row) {
      throw new SubmissionConflictError()
    }
    return {
      id: String(row.id),
      submittedAt: toIsoTimestamp(row.submitted_at),
      created: Boolean(row.created),
    }
  }

  return enqueueFileWrite(() => {
    const records = readFileRecords(backend.path)
    const existingIndex = records.findIndex(
      (record) => record.clientSubmissionId === input.clientSubmissionId,
    )
    if (existingIndex !== -1) {
      const existing = records[existingIndex]
      if (!existing || existing.accountUserId !== accountUserId) {
        throw new SubmissionConflictError()
      }
      const updated: SubmissionRecord = {
        id: existing.id,
        clientSubmissionId: existing.clientSubmissionId,
        submittedAt: existing.submittedAt,
        accountUserId: existing.accountUserId,
        accountEmail,
        accountName,
        ...details,
        overallScore,
        overallBand,
        dimensionScores,
        subFactorScores,
        answers,
      }
      records[existingIndex] = updated
      writeFileRecords(backend.path, records)
      return { id: updated.id, submittedAt: updated.submittedAt, created: false }
    }

    const record: SubmissionRecord = {
      id: randomUUID(),
      clientSubmissionId: input.clientSubmissionId,
      submittedAt: new Date().toISOString(),
      accountUserId,
      accountEmail,
      accountName,
      ...details,
      overallScore,
      overallBand,
      dimensionScores,
      subFactorScores,
      answers,
    }
    records.push(record)
    writeFileRecords(backend.path, records)
    return { id: record.id, submittedAt: record.submittedAt, created: true }
  })
}

/** Return summary rows for all submissions ordered newest first. */
export async function listSubmissions(): Promise<SubmissionSummary[]> {
  const backend = requireStorage()
  if (backend.kind === 'neon') {
    const sql = neon(backend.url)
    const rows = await sql`
      SELECT
        id,
        client_submission_id,
        submitted_at,
        account_user_id,
        account_email,
        account_name,
        respondent_name,
        respondent_email,
        respondent_age,
        respondent_gender,
        respondent_organization,
        respondent_experience_years,
        reported_date,
        overall_score,
        overall_band,
        dimension_scores
      FROM karmayoga_submissions
      ORDER BY submitted_at DESC
    `
    return rows.map((row) => mapSummaryRow(row))
  }

  return readFileRecords(backend.path).sort(compareSubmittedAtDesc).map(toSummary)
}

/** Return complete submission records including sub-factors and answers, newest first. */
export async function listAllSubmissionRecords(): Promise<SubmissionRecord[]> {
  const backend = requireStorage()
  if (backend.kind === 'neon') {
    const sql = neon(backend.url)
    const rows = await sql`
      SELECT
        id,
        client_submission_id,
        submitted_at,
        account_user_id,
        account_email,
        account_name,
        respondent_name,
        respondent_email,
        respondent_age,
        respondent_gender,
        respondent_organization,
        respondent_experience_years,
        reported_date,
        overall_score,
        overall_band,
        dimension_scores,
        sub_factor_scores,
        answers
      FROM karmayoga_submissions
      ORDER BY submitted_at DESC
    `
    return rows.map((row) => mapRecordRow(row))
  }

  return readFileRecords(backend.path).sort(compareSubmittedAtDesc)
}

/** Look up a single submission record by ID, returning `null` if not found. */
export async function getSubmissionById(id: string): Promise<SubmissionRecord | null> {
  const backend = requireStorage()
  if (backend.kind === 'neon') {
    const sql = neon(backend.url)
    const rows = await sql`
      SELECT
        id,
        client_submission_id,
        submitted_at,
        account_user_id,
        account_email,
        account_name,
        respondent_name,
        respondent_email,
        respondent_age,
        respondent_gender,
        respondent_organization,
        respondent_experience_years,
        reported_date,
        overall_score,
        overall_band,
        dimension_scores,
        sub_factor_scores,
        answers
      FROM karmayoga_submissions
      WHERE id = ${id}
      LIMIT 1
    `
    const row = rows[0]
    return row ? mapRecordRow(row) : null
  }

  return readFileRecords(backend.path).find((record) => record.id === id) ?? null
}

/** Delete a single submission by ID and return whether a row was removed. */
export async function deleteSubmissionById(id: string): Promise<boolean> {
  const backend = requireStorage()
  if (backend.kind === 'neon') {
    const sql = neon(backend.url)
    const rows = await sql`
      DELETE FROM karmayoga_submissions
      WHERE id = ${id}
      RETURNING id
    `
    return rows.length > 0
  }

  return enqueueFileWrite(() => {
    const records = readFileRecords(backend.path)
    const remaining = records.filter((record) => record.id !== id)
    if (remaining.length === records.length) return false
    writeFileRecords(backend.path, remaining)
    return true
  })
}

/** Delete every submission associated with an account user ID and return the deleted count. */
export async function deleteSubmissionsByAccountUserId(accountUserId: string): Promise<number> {
  const backend = requireStorage()
  if (backend.kind === 'neon') {
    const sql = neon(backend.url)
    const rows = await sql`
      DELETE FROM karmayoga_submissions
      WHERE account_user_id = ${accountUserId}
      RETURNING id
    `
    return rows.length
  }

  return enqueueFileWrite(() => {
    const records = readFileRecords(backend.path)
    const remaining = records.filter((record) => record.accountUserId !== accountUserId)
    const deletedCount = records.length - remaining.length
    if (deletedCount > 0) writeFileRecords(backend.path, remaining)
    return deletedCount
  })
}

/** Compute aggregate dashboard metrics from submission summaries. */
export function computeDashboardStats(rows: readonly SubmissionSummary[]): DashboardStats {
  const bandCounts: Record<KarmaYogaBand, number> = { low: 0, moderate: 0, high: 0 }
  if (rows.length === 0) {
    return {
      totalSubmissions: 0,
      uniqueRespondents: 0,
      meanOverallScore: null,
      bandCounts,
      dimensionMeans: { MN: null, SB: null, PT: null, SV: null, LS: null },
      latestSubmittedAt: null,
    }
  }

  const respondents = new Set<string>()
  let overallSum = 0
  const dimSums: Record<DimensionId, number> = { MN: 0, SB: 0, PT: 0, SV: 0, LS: 0 }
  let latestSubmittedAt: string | null = null
  let latestMs = Number.NEGATIVE_INFINITY

  for (const row of rows) {
    const respondentKey = [row.accountEmail, row.respondentEmail, row.accountUserId, row.id]
      .map((value) => value?.trim() ?? '')
      .find((value) => value.length > 0)
    if (respondentKey) respondents.add(respondentKey.toLowerCase())

    overallSum += row.overallScore
    bandCounts[row.overallBand] += 1

    for (const id of DIMENSION_IDS) {
      dimSums[id] += row.dimensionScores[id].score
    }

    const rowMs = Date.parse(row.submittedAt)
    if (latestSubmittedAt === null) {
      latestSubmittedAt = row.submittedAt
      latestMs = rowMs
    } else if (Number.isFinite(rowMs) && Number.isFinite(latestMs)) {
      if (rowMs > latestMs) {
        latestSubmittedAt = row.submittedAt
        latestMs = rowMs
      }
    } else if (row.submittedAt > latestSubmittedAt) {
      latestSubmittedAt = row.submittedAt
      latestMs = rowMs
    }
  }

  const count = rows.length
  return {
    totalSubmissions: count,
    uniqueRespondents: respondents.size,
    meanOverallScore: roundScore(overallSum / count),
    bandCounts,
    dimensionMeans: {
      MN: roundScore(dimSums.MN / count),
      SB: roundScore(dimSums.SB / count),
      PT: roundScore(dimSums.PT / count),
      SV: roundScore(dimSums.SV / count),
      LS: roundScore(dimSums.LS / count),
    },
    latestSubmittedAt,
  }
}
