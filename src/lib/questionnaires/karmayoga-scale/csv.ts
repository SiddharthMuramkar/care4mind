import { bandLabel, formatScore, type DimensionId, type SubFactorId } from './scoring'
import type { SubmissionRecord } from './submissions-store'

const CSV_DIMENSION_IDS: readonly DimensionId[] = ['MN', 'SB', 'PT', 'SV', 'LS']

const CSV_SUB_FACTOR_IDS: readonly SubFactorId[] = [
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
]

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/

const BASE_HEADERS = [
  'Submission ID',
  'Submitted At',
  'Account Name',
  'Account Email',
  'Account User ID',
  'Respondent Name',
  'Respondent Email',
  'Age',
  'Gender',
  'Organization',
  'Work Experience (Years)',
  'Reported Date',
  'Overall Score',
  'Overall Band',
] as const

const CSV_HEADERS: readonly string[] = [
  ...BASE_HEADERS,
  ...CSV_DIMENSION_IDS.flatMap((id) => [`${id} Score`, `${id} Band`]),
  ...CSV_SUB_FACTOR_IDS.flatMap((id) => [`${id} Score`, `${id} Band`]),
]

function csvCell(value: string): string {
  const neutralized = FORMULA_PREFIX_RE.test(value) ? `'${value}` : value
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replaceAll('"', '""')}"`
  }
  return neutralized
}

function csvRow(cells: readonly string[]): string {
  return cells.map(csvCell).join(',')
}

/** Serialize KarmaYoga submissions into a UTF-8 BOM RFC 4180 CSV with formula neutralization. */
export function buildSubmissionsCsv(rows: readonly SubmissionRecord[]): string {
  const lines: string[] = [csvRow(CSV_HEADERS)]

  for (const row of rows) {
    const cells: string[] = [
      row.id,
      row.submittedAt,
      row.accountName ?? '',
      row.accountEmail ?? '',
      row.accountUserId ?? '',
      row.respondentName,
      row.respondentEmail,
      row.respondentAge,
      row.respondentGender,
      row.respondentOrganization,
      row.respondentExperienceYears,
      row.reportedDate,
      formatScore(row.overallScore),
      bandLabel(row.overallBand),
      ...CSV_DIMENSION_IDS.flatMap((id) => {
        const entry = row.dimensionScores[id]
        return [formatScore(entry.score), bandLabel(entry.band)]
      }),
      ...CSV_SUB_FACTOR_IDS.flatMap((id) => {
        const entry = row.subFactorScores[id]
        return [formatScore(entry.score), bandLabel(entry.band)]
      }),
    ]
    lines.push(csvRow(cells))
  }

  return `\uFEFF${lines.join('\r\n')}`
}
