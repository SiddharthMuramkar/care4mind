import type { QuestionnaireFormView } from '@/content'
import { emptyBasicDetails, type BasicDetails } from '@/lib/questionnaires/karmayoga-scale'

/**
 * Taking a Questionnaire: optional basic details, one part per screen, then a review, then the
 * end screen. The in-progress state lives here in memory only until Finish, and the address names
 * only the step.
 */

/** A screen of the flow: optional basic details, a part (numbered from 1), review or the end screen. */
export type StepId = 'details' | `part-${number}` | 'review' | 'end'

export interface FlowState {
  /** Each part's statement ids, in order. */
  readonly parts: readonly (readonly string[])[]
  /** Whether the optional basic-details screen precedes part 1. */
  readonly includeDetails: boolean
  readonly step: StepId
  /** Optional respondent details captured on the details screen. */
  readonly details: BasicDetails
  /** The option chosen for each statement answered, by statement id. */
  readonly answers: Readonly<Record<string, string>>
  /** The statements Next found unanswered on this part, in order; empty unless refused. */
  readonly missing: readonly string[]
  /** How many times Next has been refused, so each refusal can take focus again. */
  readonly refusals: number
  /** Counts each attempt within this page visit, starting at 1 and incrementing on retake. */
  readonly attempt: number
}

export type FlowAction =
  | { type: 'set-details'; details: BasicDetails }
  | { type: 'answer'; item: string; option: string }
  | { type: 'next' }
  | { type: 'back' }
  /** Browser Back and Forward, and a Change link: to a step already open, or the first one not. */
  | { type: 'go'; step: StepId }
  | { type: 'retake'; details?: BasicDetails }

/** The first screen of a flow: basic details when included, otherwise part 1. */
export function startStepOf(state: Pick<FlowState, 'includeDetails'>): StepId {
  return state.includeDetails ? 'details' : 'part-1'
}

/** A flow at its first screen, with nothing answered and empty basic details. */
export function startFlow(
  form: Pick<QuestionnaireFormView, 'parts'>,
  options?: { includeDetails?: boolean },
): FlowState {
  const includeDetails = options?.includeDetails ?? false
  return {
    parts: form.parts.map(({ items }) => items.map(({ id }) => id)),
    includeDetails,
    step: includeDetails ? 'details' : 'part-1',
    details: emptyBasicDetails(),
    answers: {},
    missing: [],
    refusals: 0,
    attempt: 1,
  }
}

/** The steps in order: optional basic details, every part, then review, then the end screen. */
function stepsOf(state: FlowState): StepId[] {
  return [
    ...(state.includeDetails ? (['details'] as const) : []),
    ...state.parts.map((_, i) => partStep(i + 1)),
    'review',
    'end',
  ]
}

const partStep = (part: number): StepId => `part-${part}`

/** The part a step shows (from 1), or null for details, review and the end screen. */
export function partOf(step: StepId): number | null {
  const match = /^part-([1-9]\d*)$/.exec(step)
  return match ? Number(match[1]) : null
}

const unanswered = (state: FlowState, part: number) =>
  (state.parts[part - 1] ?? []).filter((id) => !Object.hasOwn(state.answers, id))

/** The furthest step open now: the first part with a statement left, else the end screen. */
function furthest(state: FlowState): number {
  const offset = state.includeDetails ? 1 : 0
  const part = state.parts.findIndex((_, i) => unanswered(state, i + 1).length > 0)
  return part === -1 ? offset + state.parts.length + 1 : offset + part
}

function moveTo(state: FlowState, step: StepId): FlowState {
  return { ...state, step, missing: [] }
}

export function flowReducer(state: FlowState, action: FlowAction): FlowState {
  const steps = stepsOf(state)
  const at = steps.indexOf(state.step)
  switch (action.type) {
    case 'set-details':
      return { ...state, details: action.details }
    case 'answer': {
      if (!state.parts.some((ids) => ids.includes(action.item))) return state
      return {
        ...state,
        answers: { ...state.answers, [action.item]: action.option },
        missing: state.missing.filter((id) => id !== action.item),
      }
    }
    case 'next': {
      const part = partOf(state.step)
      const left = part === null ? [] : unanswered(state, part)
      if (left.length > 0) return { ...state, missing: left, refusals: state.refusals + 1 }
      return at < steps.length - 1 ? moveTo(state, steps[at + 1] ?? state.step) : state
    }
    case 'back':
      return moveTo(state, at > 0 ? (steps[at - 1] ?? state.step) : state.step)
    case 'go': {
      const wanted = steps.indexOf(action.step)
      const open = Math.min(wanted === -1 ? 0 : wanted, furthest(state))
      return moveTo(state, steps[open] ?? startStepOf(state))
    }
    case 'retake':
      return {
        parts: state.parts,
        includeDetails: state.includeDetails,
        step: startStepOf(state),
        details: action.details ?? emptyBasicDetails(),
        answers: {},
        missing: [],
        refusals: 0,
        attempt: state.attempt + 1,
      }
  }
}

/** How far the flow has come, for the progress line and the tally. */
export interface Progress {
  /** The screen currently shown. */
  step: StepId
  /** The part on screen (from 1), or null for details, review and the end screen. */
  part: number | null
  parts: number
  answered: number
  total: number
}

export function progressOf(state: FlowState): Progress {
  const ids = state.parts.flat()
  return {
    step: state.step,
    part: partOf(state.step),
    parts: state.parts.length,
    answered: ids.filter((id) => Object.hasOwn(state.answers, id)).length,
    total: ids.length,
  }
}

/**
 * "Basic details (optional) · 0 of 45 answered", "Part 2 of 4 · 14 of 45 answered",
 * or "Review · 45 of 45 answered".
 */
export function progressText({ step, part, parts, answered, total }: Progress): string {
  const where =
    step === 'details'
      ? 'Basic details (optional)'
      : part !== null
        ? `Part ${part} of ${parts}`
        : 'Review'
  return `${where} · ${answered} of ${total} answered`
}

/** The address of a step: its query string, naming the step and nothing else. */
export function addressOf(step: StepId): string {
  return `?step=${step}`
}

/** A history entry of the flow's own, numbered by its place among them. */
export const entryAt = (place: number) => ({ flowPlace: place })

/** The place of a flow entry; null for an entry the flow didn't make. */
export function placeOf(entry: unknown): number | null {
  if (typeof entry !== 'object' || entry === null || !('flowPlace' in entry)) return null
  return typeof entry.flowPlace === 'number' ? entry.flowPlace : null
}

/** The step an address names; the starting step when it names none. */
export function stepFromAddress(search: string, includeDetails = false): StepId {
  const step = new URLSearchParams(search).get('step')
  if (step === 'details' && includeDetails) return 'details'
  if (step === 'review' || step === 'end') return step
  if (step !== null && partOf(step as StepId) !== null) return step as StepId
  return includeDetails ? 'details' : 'part-1'
}

/** Whether leaving now would lose answers: some are given and the end screen isn't reached. */
export function unsaved(state: FlowState): boolean {
  return state.step !== 'end' && Object.keys(state.answers).length > 0
}
