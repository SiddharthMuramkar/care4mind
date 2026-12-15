import { describe, expect, it } from 'vitest'

import { features, type Features, proposalsPageOn, readFeatures } from '@/config/features'

import { flagsOff, flagsOn } from '../flags'

// Each flag, the variable that forces it, and the other flags, which an override must leave alone.
const FLAGS = [
  { flag: 'questionnairePreview', variable: 'FEATURE_QUESTIONNAIRE_PREVIEW' },
  { flag: 'conceptMap', variable: 'FEATURE_CONCEPT_MAP' },
  { flag: 'startHere', variable: 'FEATURE_START_HERE' },
  { flag: 'whatsOnYourMind', variable: 'FEATURE_WHATS_ON_YOUR_MIND' },
  { flag: 'proposals', variable: 'FEATURE_PROPOSALS' },
  { flag: 'login', variable: 'FEATURE_LOGIN' },
  { flag: 'draftArt', variable: 'FEATURE_DRAFT_ART' },
] as const satisfies readonly { flag: keyof Features; variable: string }[]

// The three environments a build runs in, as Vercel names them in VERCEL_ENV.
const ENVIRONMENTS = [
  { name: 'a local run', env: {} },
  { name: 'a Vercel preview', env: { VERCEL_ENV: 'preview' } },
  { name: 'Vercel production', env: { VERCEL_ENV: 'production' } },
] as const

// What each flag is in each environment, with its variable unset, forced on (1) and forced off (0).
const EXPECTED = {
  'a local run': { unset: true, on: true, off: false },
  'a Vercel preview': { unset: true, on: true, off: false },
  'Vercel production': { unset: false, on: true, off: false },
} as const

describe('feature flags', () => {
  for (const { flag, variable } of FLAGS) {
    describe(flag, () => {
      for (const { name, env } of ENVIRONMENTS) {
        const expected = EXPECTED[name]

        it(`is ${expected.unset ? 'on' : 'off'} in ${name}`, () => {
          expect(readFeatures(env)[flag]).toBe(expected.unset)
        })

        it(`is forced on by ${variable}=1 in ${name}`, () => {
          expect(readFeatures({ ...env, [variable]: '1' })[flag]).toBe(expected.on)
        })

        it(`is forced off by ${variable}=0 in ${name}`, () => {
          expect(readFeatures({ ...env, [variable]: '0' })[flag]).toBe(expected.off)
        })
      }

      it(`leaves the other flags alone when ${variable} forces it`, () => {
        const others = FLAGS.filter((other) => other.flag !== flag).map((other) => other.flag)
        for (const { env } of ENVIRONMENTS) {
          const plain = readFeatures(env)
          for (const value of ['0', '1']) {
            const forced = readFeatures({ ...env, [variable]: value })
            for (const other of others) expect(forced[other]).toBe(plain[other])
          }
        }
      })

      it(`treats an empty ${variable} as unset`, () => {
        expect(readFeatures({ VERCEL_ENV: 'production', [variable]: '' })[flag]).toBe(false)
        expect(readFeatures({ [variable]: '' })[flag]).toBe(true)
      })

      it(`refuses a ${variable} that is neither 1 nor 0, naming it`, () => {
        for (const value of ['true', 'on', 'yes', '2', ' 1']) {
          expect(() => readFeatures({ [variable]: value })).toThrow(variable)
        }
      })
    })
  }

  it('counts `vercel dev` (VERCEL_ENV=development) as a local run', () => {
    expect(readFeatures({ VERCEL_ENV: 'development' })).toEqual({
      questionnairePreview: true,
      conceptMap: true,
      startHere: true,
      whatsOnYourMind: true,
      proposals: true,
      login: true,
      draftArt: true,
    })
  })

  it('switches every flag off together in production', () => {
    expect(readFeatures({ VERCEL_ENV: 'production' })).toEqual({
      questionnairePreview: false,
      conceptMap: false,
      startHere: false,
      whatsOnYourMind: false,
      proposals: false,
      login: false,
      draftArt: false,
    })
  })

  it('shows the proposals page only when proposals and at least one proposal feature are on', () => {
    const off = flagsOff()
    expect(proposalsPageOn(off)).toBe(false)
    expect(proposalsPageOn({ ...off, proposals: true })).toBe(false)
    expect(proposalsPageOn({ ...off, proposals: true, questionnairePreview: true })).toBe(false)
    expect(proposalsPageOn({ ...off, proposals: true, draftArt: true })).toBe(false)
    expect(proposalsPageOn({ ...off, conceptMap: true })).toBe(false)
    expect(proposalsPageOn({ ...off, startHere: true })).toBe(false)
    expect(proposalsPageOn({ ...off, whatsOnYourMind: true })).toBe(false)
    expect(proposalsPageOn({ ...off, proposals: true, conceptMap: true })).toBe(true)
    expect(proposalsPageOn({ ...off, proposals: true, startHere: true })).toBe(true)
    expect(proposalsPageOn({ ...off, proposals: true, whatsOnYourMind: true })).toBe(true)
    expect(proposalsPageOn(flagsOn())).toBe(true)
  })

  it('reads the flags once, from this process’s environment', () => {
    expect(features).toEqual(readFeatures(process.env))
  })
})
