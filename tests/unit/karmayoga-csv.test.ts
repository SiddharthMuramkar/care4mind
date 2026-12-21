import { describe, expect, it } from 'vitest'

import { buildSubmissionsCsv } from '@/lib/questionnaires/karmayoga-scale/csv'
import type { SubmissionRecord } from '@/lib/questionnaires/karmayoga-scale/submissions-store'

const EXPECTED_HEADERS = [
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
  'MN Score',
  'MN Band',
  'SB Score',
  'SB Band',
  'PT Score',
  'PT Band',
  'SV Score',
  'SV Band',
  'LS Score',
  'LS Band',
  'MN1 Score',
  'MN1 Band',
  'MN2 Score',
  'MN2 Band',
  'MN3 Score',
  'MN3 Band',
  'MN4 Score',
  'MN4 Band',
  'SB1 Score',
  'SB1 Band',
  'SB2 Score',
  'SB2 Band',
  'SB3 Score',
  'SB3 Band',
  'PT1 Score',
  'PT1 Band',
  'PT2 Score',
  'PT2 Band',
  'PT3 Score',
  'PT3 Band',
  'SV1 Score',
  'SV1 Band',
  'LS1 Score',
  'LS1 Band',
  'LS2 Score',
  'LS2 Band',
  'LS3 Score',
  'LS3 Band',
]

function sampleRecord(overrides: Partial<SubmissionRecord> = {}): SubmissionRecord {
  return {
    id: 'sub-1',
    clientSubmissionId: 'client-1',
    submittedAt: '2026-03-01T09:15:00.000Z',
    accountName: null,
    accountEmail: null,
    accountUserId: null,
    respondentName: 'Meera Nair',
    respondentEmail: 'meera@example.org',
    respondentAge: '29',
    respondentGender: 'Female',
    respondentOrganization: 'Care4Mind',
    respondentExperienceYears: '5',
    reportedDate: '2026-03-01',
    overallScore: 3.5,
    overallBand: 'moderate',
    dimensionScores: {
      MN: { score: 2, band: 'low' },
      SB: { score: 3.4, band: 'moderate' },
      PT: { score: 4.125, band: 'high' },
      SV: { score: 3, band: 'moderate' },
      LS: { score: 5, band: 'high' },
    },
    subFactorScores: {
      MN1: { score: 1.5, band: 'low' },
      MN2: { score: 2, band: 'low' },
      MN3: { score: 2.25, band: 'low' },
      MN4: { score: 2.33, band: 'low' },
      SB1: { score: 3, band: 'moderate' },
      SB2: { score: 3.5, band: 'moderate' },
      SB3: { score: 3.66, band: 'moderate' },
      PT1: { score: 4, band: 'high' },
      PT2: { score: 4.2, band: 'high' },
      PT3: { score: 4.175, band: 'high' },
      SV1: { score: 3, band: 'moderate' },
      LS1: { score: 5, band: 'high' },
      LS2: { score: 5, band: 'high' },
      LS3: { score: 5, band: 'high' },
    },
    answers: { '13': 'Sometimes' },
    ...overrides,
  }
}

describe('buildSubmissionsCsv', () => {
  it('prepends a UTF-8 BOM and emits all 52 headers for empty inputs', () => {
    const csv = buildSubmissionsCsv([])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv.slice(1)).toBe(EXPECTED_HEADERS.join(','))
  })

  it('formats scores to two decimals, labels bands, and maps null account fields to empty strings', () => {
    const csv = buildSubmissionsCsv([sampleRecord()])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    const lines = csv.slice(1).split('\r\n')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toBe(EXPECTED_HEADERS.join(','))

    const fields = lines[1]?.split(',') ?? []
    expect(fields).toHaveLength(EXPECTED_HEADERS.length)
    expect(fields.slice(0, 14)).toEqual([
      'sub-1',
      '2026-03-01T09:15:00.000Z',
      '',
      '',
      '',
      'Meera Nair',
      'meera@example.org',
      '29',
      'Female',
      'Care4Mind',
      '5',
      '2026-03-01',
      '3.50',
      'Moderate',
    ])
    expect(fields.slice(14, 24)).toEqual([
      '2.00',
      'Low',
      '3.40',
      'Moderate',
      '4.13',
      'High',
      '3.00',
      'Moderate',
      '5.00',
      'High',
    ])
    expect(fields.slice(24, 28)).toEqual(['1.50', 'Low', '2.00', 'Low'])
    expect(fields.slice(48, 52)).toEqual(['5.00', 'High', '5.00', 'High'])
  })

  it('neutralizes spreadsheet formulas and applies RFC 4180 quoting', () => {
    const csv = buildSubmissionsCsv([
      sampleRecord({
        accountName: '=SUM(A1:A2)',
        accountEmail: '+cmd',
        accountUserId: '-42',
        respondentName: '@admin',
        respondentEmail: '\t=1+1',
        respondentOrganization: 'Acme, "India"\nLab',
        reportedDate: '\r=HYPERLINK("x")',
      }),
    ])
    const dataLine = csv.slice(1).split('\r\n').slice(1).join('\r\n')
    expect(dataLine).toContain("'=SUM(A1:A2)")
    expect(dataLine).toContain("'+cmd")
    expect(dataLine).toContain("'-42")
    expect(dataLine).toContain("'@admin")
    expect(dataLine).toContain("'\t=1+1")
    expect(dataLine).toContain('"Acme, ""India""\nLab"')
    expect(dataLine).toContain('"\'\r=HYPERLINK(""x"")"')
  })
})
