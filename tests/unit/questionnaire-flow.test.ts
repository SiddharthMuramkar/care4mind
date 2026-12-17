import { beforeAll, describe, expect, it } from 'vitest'

import type { Features } from '@/config/features'
import type { QuestionnaireFormView } from '@/content'
import {
  createContent,
  defineConcept,
  defineQuestionnaire,
  defineTopic,
  localSource,
  memorySource,
  type ContentSource,
} from '@/content/testing'
import {
  addressOf,
  entryAt,
  flowReducer,
  placeOf,
  progressOf,
  progressText,
  startFlow,
  startStepOf,
  stepFromAddress,
  unsaved,
  type FlowAction,
  type FlowState,
  type StepId,
} from '@/components/questionnaire'
import { statusWords } from '@/components/StatusBadge'
import { emptyBasicDetails, type BasicDetails } from '@/lib/questionnaires/karmayoga-scale'

import { flagsOn } from '../flags'

// The KarmaYoga flow's state, kept only in a reducer, and the
// Questionnaire gate. Two seams: the pure flow module (what each press does to the flow) and the
// public content interface built with explicit flags (whether the flow exists at all). Expected
// values come from the ticket and the spec: four parts of 12, 6, 9 and 18 statements, 45 in all.

const ON = flagsOn()
const OFF = flagsOn({ questionnairePreview: false })

let form: QuestionnaireFormView

beforeAll(async () => {
  const offered = await createContent(localSource, OFF).questionnaires.form('karmayoga-scale')
  if (!offered) throw new Error('The KarmaYoga Scale has no form.')
  form = offered
})

/** The item at `index` (from the end when negative); a missing one fails the test. */
function nth<T>(list: readonly T[], index: number): T {
  const item = list.at(index)
  if (item === undefined) throw new Error(`Nothing at ${index} of ${list.length}.`)
  return item
}

/** A part's statements (parts from 1). */
const itemsOf = (part: number) => nth(form.parts, part - 1).items

/** Run presses in order from the start of the flow. */
const play = (...actions: FlowAction[]): FlowState => actions.reduce(flowReducer, startFlow(form))

/** Run presses in order from the start of a flow with the optional basic-details screen. */
const playWithDetails = (...actions: FlowAction[]): FlowState =>
  actions.reduce(flowReducer, startFlow(form, { includeDetails: true }))

const sampleDetails: BasicDetails = {
  name: 'Asha Rao',
  email: 'asha@example.org',
  age: '34',
  gender: 'Female',
  organization: 'Care4Mind',
  experienceYears: '10',
  date: '2026-12-17',
}

/** Answer every statement of a part (1-based) with each statement's first option. */
const answerPart = (part: number): FlowAction[] =>
  itemsOf(part).map((item) => ({
    type: 'answer',
    item: item.id,
    option: nth(item.options, 0),
  }))

/** Answer every part up to and including `last`, pressing Next after each. */
const through = (last: number): FlowAction[] =>
  Array.from({ length: last }, (_, i) => [...answerPart(i + 1), { type: 'next' } as const]).flat()

describe('the flow', () => {
  it('starts a statement whose id is constructor unanswered', () => {
    const madeUp = {
      parts: [
        {
          id: 'only',
          title: 'Only',
          instructions: 'Answer.',
          items: [{ id: 'constructor', text: 'A statement.', options: ['Yes', 'No'] }],
        },
      ],
    }
    const state = startFlow(madeUp)
    expect(progressOf(state).answered).toBe(0)
    expect(progressText(progressOf(state))).toBe('Part 1 of 1 · 0 of 1 answered')
    expect(flowReducer(state, { type: 'next' }).missing).toEqual(['constructor'])
    const given = flowReducer(state, { type: 'answer', item: 'constructor', option: 'Yes' })
    expect(progressOf(given).answered).toBe(1)
  })

  it('starts on part 1 with nothing answered', () => {
    const state = startFlow(form)
    expect(state.step).toBe('part-1')
    expect(state.answers).toEqual({})
    expect(progressText(progressOf(state))).toBe('Part 1 of 4 · 0 of 45 answered')
  })

  it('counts each statement answered, once however often it changes', () => {
    const [first, second] = [nth(itemsOf(1), 0), nth(itemsOf(1), 1)]
    const state = play(
      { type: 'answer', item: first.id, option: 'Always' },
      { type: 'answer', item: first.id, option: 'Never' },
      { type: 'answer', item: second.id, option: 'Often' },
    )
    expect(state.answers).toEqual({ [first.id]: 'Never', [second.id]: 'Often' })
    expect(state.step).toBe('part-1')
    expect(progressText(progressOf(state))).toBe('Part 1 of 4 · 2 of 45 answered')
  })

  it('refuses Next on an unfinished part, naming each statement left, and keeps every answer', () => {
    const items = itemsOf(1)
    const given = answerPart(1).slice(0, 9)
    const state = play(...given, { type: 'next' })
    expect(state.step).toBe('part-1')
    expect(state.missing).toEqual(items.slice(9).map(({ id }) => id))
    expect(Object.keys(state.answers)).toHaveLength(9)
    expect(state.refusals).toBe(1)
  })

  it('counts each refusal, so the summary can take focus again', () => {
    expect(play({ type: 'next' }, { type: 'next' }).refusals).toBe(2)
  })

  it('drops a statement from the missing ones once it is answered', () => {
    const [first, ...rest] = [nth(itemsOf(1), 0), ...itemsOf(1).slice(1)]
    const state = play({ type: 'next' }, { type: 'answer', item: first.id, option: 'Rarely' })
    expect(state.missing).toEqual(rest.map(({ id }) => id))
  })

  it('moves through the four parts of 12, 6, 9 and 18 statements, then to review', () => {
    expect(form.parts.map(({ items }) => items.length)).toEqual([12, 6, 9, 18])
    expect(play(...through(1)).step).toBe('part-2')
    expect(progressText(progressOf(play(...through(1))))).toBe('Part 2 of 4 · 12 of 45 answered')
    expect(play(...through(3)).step).toBe('part-4')
    const review = play(...through(4))
    expect(review.step).toBe('review')
    expect(review.missing).toEqual([])
    expect(progressText(progressOf(review))).toBe('Review · 45 of 45 answered')
  })

  it('finishes from review to the end screen', () => {
    expect(play(...through(4), { type: 'next' }).step).toBe('end')
  })

  it('goes back a part with every answer kept, and no further than part 1', () => {
    const state = play(...through(2), ...answerPart(3).slice(0, 4), { type: 'back' })
    expect(state.step).toBe('part-2')
    expect(Object.keys(state.answers)).toHaveLength(12 + 6 + 4)
    expect(play({ type: 'back' }).step).toBe('part-1')
    expect(play(...through(4), { type: 'back' }).step).toBe('part-4')
    expect(play(...through(4), { type: 'next' }, { type: 'back' }).step).toBe('review')
  })

  it('clears a refusal when the part changes', () => {
    const state = play(...through(1), { type: 'next' }, { type: 'back' })
    expect(state.step).toBe('part-1')
    expect(state.missing).toEqual([])
  })

  it('goes to any step already open, as browser Back, Forward and Change do', () => {
    const done = play(...through(4))
    expect(flowReducer(done, { type: 'go', step: 'part-2' }).step).toBe('part-2')
    expect(flowReducer(done, { type: 'go', step: 'end' }).step).toBe('end')
    const second = play(...through(1))
    expect(flowReducer(second, { type: 'go', step: 'part-1' }).step).toBe('part-1')
  })

  it('never opens a step past the first unfinished part', () => {
    expect(play({ type: 'go', step: 'part-3' }).step).toBe('part-1')
    expect(play({ type: 'go', step: 'end' }).step).toBe('part-1')
    expect(play(...through(2), { type: 'go', step: 'review' }).step).toBe('part-3')
    expect(play({ type: 'go', step: 'part-9' as 'part-1' }).step).toBe('part-1')
  })

  it('clears every answer on Retake and returns to part 1', () => {
    const state = play(...through(4), { type: 'next' }, { type: 'retake' })
    expect(state.step).toBe('part-1')
    expect(state.answers).toEqual({})
    expect(state.missing).toEqual([])
  })

  it('warns before leaving while answers are given and the end screen is not reached', () => {
    expect(unsaved(startFlow(form))).toBe(false)
    expect(unsaved(play(...answerPart(1).slice(0, 1)))).toBe(true)
    expect(unsaved(play(...through(4)))).toBe(true)
    expect(unsaved(play(...through(4), { type: 'next' }))).toBe(false)
    expect(unsaved(play(...through(4), { type: 'next' }, { type: 'retake' }))).toBe(false)
  })
})

describe('the flow with basic details', () => {
  it('starts at details with empty basic details and reports optional progress', () => {
    const state = startFlow(form, { includeDetails: true })
    expect(state.includeDetails).toBe(true)
    expect(state.step).toBe('details')
    expect(startStepOf(state)).toBe('details')
    expect(startStepOf({ includeDetails: false })).toBe('part-1')
    expect(state.details).toEqual(emptyBasicDetails())
    expect(state.answers).toEqual({})
    expect(state.missing).toEqual([])
    expect(state.refusals).toBe(0)
    expect(progressOf(state)).toEqual({
      step: 'details',
      part: null,
      parts: 4,
      answered: 0,
      total: 45,
    })
    expect(progressText(progressOf(state))).toBe('Basic details (optional) · 0 of 45 answered')

    const singleItem = startFlow(
      {
        parts: [
          {
            id: 'only',
            title: 'Only',
            instructions: 'Answer.',
            items: [{ id: '1', text: 'A statement.', options: ['Yes', 'No'] }],
          },
        ],
      },
      { includeDetails: true },
    )
    expect(progressText(progressOf(singleItem))).toBe('Basic details (optional) · 0 of 1 answered')

    const returned = playWithDetails({ type: 'next' }, ...answerPart(1), { type: 'back' })
    expect(progressText(progressOf(returned))).toBe('Basic details (optional) · 12 of 45 answered')
  })

  it('moves from details to part 1 on Next with zero fields filled, and stays at details on Back', () => {
    const next = playWithDetails({ type: 'next' })
    expect(next.step).toBe('part-1')
    expect(next.missing).toEqual([])
    expect(next.refusals).toBe(0)
    expect(playWithDetails({ type: 'back' }).step).toBe('details')
  })

  it('updates details without making unsaved true when zero statements are answered', () => {
    const updated = playWithDetails({ type: 'set-details', details: sampleDetails })
    expect(updated.step).toBe('details')
    expect(updated.details).toEqual(sampleDetails)
    expect(unsaved(updated)).toBe(false)

    const onPartOne = flowReducer(updated, { type: 'next' })
    expect(onPartOne.step).toBe('part-1')
    expect(onPartOne.details).toEqual(sampleDetails)
    expect(unsaved(onPartOne)).toBe(false)

    const answered = flowReducer(onPartOne, nth(answerPart(1), 0))
    expect(unsaved(answered)).toBe(true)
    expect(unsaved(flowReducer(answered, { type: 'back' }))).toBe(true)

    const finished = playWithDetails(
      { type: 'set-details', details: sampleDetails },
      { type: 'next' },
      ...through(4),
      { type: 'next' },
    )
    expect(finished.step).toBe('end')
    expect(finished.details).toEqual(sampleDetails)
    expect(unsaved(finished)).toBe(false)
  })

  it('returns from part 1 to details on Back, keeping answers and clearing refusals', () => {
    expect(playWithDetails({ type: 'next' }, { type: 'back' }).step).toBe('details')
    const state = playWithDetails(
      { type: 'next' },
      ...answerPart(1).slice(0, 3),
      { type: 'next' },
      { type: 'back' },
    )
    expect(state.step).toBe('details')
    expect(Object.keys(state.answers)).toHaveLength(3)
    expect(state.missing).toEqual([])
  })

  it('allows go to part 1 immediately from details, but clamps part 2 until part 1 is answered', () => {
    expect(playWithDetails({ type: 'go', step: 'part-1' }).step).toBe('part-1')
    expect(playWithDetails({ type: 'go', step: 'part-2' }).step).toBe('part-1')
    expect(playWithDetails({ type: 'go', step: 'review' }).step).toBe('part-1')
    expect(playWithDetails({ type: 'go', step: 'end' }).step).toBe('part-1')
    expect(playWithDetails({ type: 'go', step: 'part-9' as StepId }).step).toBe('details')

    expect(
      playWithDetails({ type: 'next' }, ...answerPart(1), { type: 'go', step: 'part-2' }).step,
    ).toBe('part-2')
    expect(
      playWithDetails({ type: 'next' }, ...answerPart(1), { type: 'go', step: 'part-3' }).step,
    ).toBe('part-2')

    expect(play({ type: 'go', step: 'details' }).step).toBe('part-1')
  })

  it('allows go to details from review without losing answers or details', () => {
    const review = playWithDetails(
      { type: 'set-details', details: sampleDetails },
      { type: 'next' },
      ...through(4),
    )
    expect(review.step).toBe('review')
    const editingDetails = flowReducer(review, { type: 'go', step: 'details' })
    expect(editingDetails.step).toBe('details')
    expect(editingDetails.details).toEqual(sampleDetails)
    expect(Object.keys(editingDetails.answers)).toHaveLength(45)
    expect(flowReducer(editingDetails, { type: 'go', step: 'review' }).step).toBe('review')
    expect(flowReducer(editingDetails, { type: 'go', step: 'end' }).step).toBe('end')
  })

  it('returns to details on Retake, clearing answers and resetting details unless defaults are passed', () => {
    const finished = playWithDetails(
      { type: 'set-details', details: sampleDetails },
      { type: 'next' },
      ...through(4),
      { type: 'next' },
    )

    const cleared = flowReducer(finished, { type: 'retake' })
    expect(cleared.step).toBe('details')
    expect(cleared.includeDetails).toBe(true)
    expect(cleared.answers).toEqual({})
    expect(cleared.details).toEqual(emptyBasicDetails())
    expect(cleared.missing).toEqual([])
    expect(cleared.refusals).toBe(0)
    expect(unsaved(cleared)).toBe(false)

    const defaults: BasicDetails = {
      ...emptyBasicDetails(),
      name: 'Asha Rao',
      email: 'asha@example.org',
      date: '2026-12-17',
    }
    const preserved = flowReducer(finished, { type: 'retake', details: defaults })
    expect(preserved.step).toBe('details')
    expect(preserved.includeDetails).toBe(true)
    expect(preserved.answers).toEqual({})
    expect(preserved.details).toEqual(defaults)
    expect(preserved.missing).toEqual([])
    expect(preserved.refusals).toBe(0)
    expect(unsaved(preserved)).toBe(false)
  })
})

describe('the address', () => {
  it('names the step and nothing else', () => {
    expect(addressOf('details')).toBe('?step=details')
    expect(addressOf('part-2')).toBe('?step=part-2')
    expect(addressOf('review')).toBe('?step=review')
    expect(addressOf('end')).toBe('?step=end')
  })

  it('reads the step back, and part 1 from anything else', () => {
    expect(stepFromAddress('?step=part-3')).toBe('part-3')
    expect(stepFromAddress('?step=review')).toBe('review')
    expect(stepFromAddress('?step=end')).toBe('end')
    expect(stepFromAddress('')).toBe('part-1')
    expect(stepFromAddress('?step=part-0')).toBe('part-1')
    expect(stepFromAddress('?step=elsewhere')).toBe('part-1')
  })

  it('reads details from the address only when includeDetails is true', () => {
    expect(stepFromAddress('?step=details', true)).toBe('details')
    expect(stepFromAddress('', true)).toBe('details')
    expect(stepFromAddress('?step=part-0', true)).toBe('details')
    expect(stepFromAddress('?step=elsewhere', true)).toBe('details')
    expect(stepFromAddress('?step=part-2', true)).toBe('part-2')
    expect(stepFromAddress('?step=review', true)).toBe('review')
    expect(stepFromAddress('?step=end', true)).toBe('end')
    expect(stepFromAddress('?step=details', false)).toBe('part-1')
    expect(stepFromAddress('?step=details')).toBe('part-1')
  })

  it('numbers its history entries, so a traversal tells Back from Forward', () => {
    expect(placeOf(entryAt(0))).toBe(0)
    expect(placeOf(entryAt(3))).toBe(3)
    expect(placeOf({ ...entryAt(2), __NA: true })).toBe(2)
  })

  it('reads no place from an entry that is not the flow’s', () => {
    expect(placeOf(null)).toBeNull()
    expect(placeOf({ __NA: true })).toBeNull()
    expect(placeOf({ flowPlace: 'two' })).toBeNull()
  })

  it('never carries an answer or basic detail', () => {
    const state = playWithDetails(
      { type: 'set-details', details: sampleDetails },
      { type: 'next' },
      ...through(4),
    )
    const steps: readonly StepId[] = [
      'details',
      'part-1',
      'part-2',
      'part-3',
      'part-4',
      'review',
      'end',
    ]
    for (const step of steps) {
      const address = addressOf(flowReducer(state, { type: 'go', step }).step)
      for (const answer of Object.values(state.answers)) expect(address).not.toContain(answer)
      for (const value of Object.values(state.details)) expect(address).not.toContain(value)
    }
  })
})

describe('the gate', () => {
  const FLOW = '/questionnaires/karmayoga-scale/take/'
  const PREVIEW_SLUG = 'preview-scale'
  const PREVIEW_FLOW = `/questionnaires/${PREVIEW_SLUG}/take/`

  /** The site's own records, with every Questionnaire coming later. */
  const laterSource: ContentSource = {
    async records(kind) {
      const records = await localSource.records(kind)
      if (kind !== 'questionnaire') return records
      return records.map((record) => ({ ...record, status: 'coming-later' })) as typeof records
    },
  }

  const previewProvenance = {
    sources: [{ url: 'https://care4mind.org/preview-scale/', retrieved: '2026-10-27' }],
    edits: [],
    flags: [],
  } as const

  /** A minimal content source with a single `preview` Questionnaire and form. */
  const previewSource: ContentSource = memorySource(
    defineTopic({ kind: 'topic', slug: 'mind', name: { english: 'Mind' }, order: 1 }),
    defineConcept({
      kind: 'concept',
      slug: 'focus',
      name: { english: 'Focus' },
      summary: 'A summary.',
      keywords: [],
      topics: { primary: 'mind' },
      verses: [],
      sections: [],
      references: [],
      reviewStatus: 'carried-over-not-reviewed',
      provenance: previewProvenance,
    }),
    defineQuestionnaire({
      kind: 'questionnaire',
      slug: PREVIEW_SLUG,
      title: 'Preview Scale',
      sourceTitle: 'Preview Scale',
      status: 'preview',
      concepts: ['focus'],
      form: {
        responseSets: { yn: ['Yes', 'No'] },
        parts: [
          {
            id: 'part-one',
            title: 'Part One',
            instructions: 'Answer.',
            items: [{ id: '1', text: 'A statement.', responseSet: 'yn' }],
          },
        ],
      },
      scoring: { status: 'pending', reason: 'Scoring rules are pending review.' },
      heldBack: [],
      reviewStatus: 'drafted-not-reviewed',
      provenance: previewProvenance,
    }),
  )

  /**
   * Whether the flow is a route, where Start leads and the status a visitor sees, for these flags,
   * on the Questionnaire's page, its card on the list and its card on its Concept's page.
   */
  async function gate(
    flags: Features,
    source: ContentSource = localSource,
    { slug = 'karmayoga-scale', concept = 'vikshepa' } = {},
  ) {
    const flow = `/questionnaires/${slug}/take/`
    const { questionnaires, concepts, site } = createContent(source, flags)
    const questionnaire = await questionnaires.get(slug)
    if (!questionnaire) throw new Error(`No ${slug}.`)
    const card = (await questionnaires.list()).find((item) => item.slug === slug)
    const linked = (await concepts.get(concept))?.linked.questionnaires.find(
      (item) => item.slug === slug,
    )
    const paths: readonly string[] = (await site.routes()).map(({ path }) => path)
    const seen = ({
      status,
      shownStatus,
      takeHref,
    }: {
      status: string
      shownStatus: string
      takeHref?: string
    }) => ({
      status,
      shownStatus,
      takeHref,
    })
    expect(card && seen(card)).toEqual(seen(questionnaire))
    expect(linked && seen(linked)).toEqual(seen(questionnaire))
    return {
      routed: paths.includes(flow),
      form: (await questionnaires.form(slug)) !== null,
      ...seen(questionnaire),
    }
  }

  it('keeps the KarmaYoga Scale live and takeable whatever questionnairePreview is set to', async () => {
    for (const flags of [ON, OFF]) {
      expect(await gate(flags)).toEqual({
        routed: true,
        form: true,
        status: 'live',
        shownStatus: 'live',
        takeHref: FLOW,
      })
    }
  })

  it('opens a preview Questionnaire while questionnairePreview is on, and Start links to it', async () => {
    expect(await gate(ON, previewSource, { slug: PREVIEW_SLUG, concept: 'focus' })).toEqual({
      routed: true,
      form: true,
      status: 'preview',
      shownStatus: 'preview',
      takeHref: PREVIEW_FLOW,
    })
  })

  it('hides a preview Questionnaire’s flow while questionnairePreview is off, and Start is disabled: in preparation', async () => {
    expect(await gate(OFF, previewSource, { slug: PREVIEW_SLUG, concept: 'focus' })).toEqual({
      routed: false,
      form: false,
      status: 'preview',
      shownStatus: 'coming-soon',
      takeHref: undefined,
    })
  })

  it('names every status in words', () => {
    expect(statusWords('live')).toBe('Open')
    expect(statusWords('preview')).toBe('Preview')
    expect(statusWords('coming-soon')).toBe('In preparation')
    expect(statusWords('coming-later')).toBe('In preparation')
  })

  it('reads every Questionnaire a visitor cannot take as in preparation', async () => {
    for (const source of [localSource, previewSource]) {
      const cards = await createContent(source, OFF).questionnaires.list()
      expect(cards.length).toBeGreaterThan(0)
      for (const card of cards) {
        expect(card.shownStatus).not.toBe('preview')
        if (!card.takeHref) expect(statusWords(card.shownStatus)).toBe('In preparation')
      }
    }
  })

  it('has a takeable Questionnaire only while one can be taken in the build', async () => {
    for (const flags of [ON, OFF]) {
      const content = createContent(localSource, flags)
      const cards = await content.questionnaires.list()
      expect(await content.questionnaires.anyTakeable()).toBe(
        cards.some((card) => card.takeHref !== undefined),
      )
      expect(await content.questionnaires.anyTakeable()).toBe(true)
      expect(await createContent(laterSource, flags).questionnaires.anyTakeable()).toBe(false)
    }
    expect(await createContent(previewSource, ON).questionnaires.anyTakeable()).toBe(true)
    expect(await createContent(previewSource, OFF).questionnaires.anyTakeable()).toBe(false)
  })
})
