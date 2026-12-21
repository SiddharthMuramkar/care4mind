'use client'

import type { Route } from 'next'
import Link from 'next/link'
import {
  addTransitionType,
  lazy,
  startTransition,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  ViewTransition,
  type MouseEvent,
  type ReactNode,
} from 'react'

import cta from '@/components/Cta'
import { Fleuron } from '@/components/Fleuron'
import { useLoginSession } from '@/components/login-slot'
import { turnBack, type Turn } from '@/components/PageTurn'
import type { QuestionnaireFormView } from '@/content'
import { emptyBasicDetails, type BasicDetails } from '@/lib/questionnaires/karmayoga-scale'

import { BasicDetailsStep } from './BasicDetailsStep'
import {
  addressOf,
  entryAt,
  flowReducer,
  partOf,
  placeOf,
  startFlow,
  startStepOf,
  stepFromAddress,
  unsaved,
  type FlowAction,
  type FlowState,
  type StepId,
} from './flow-state'
import styles from './Flow.module.css'
import { FlowProgress } from './FlowProgress'
import { KarmaYogaResults, type KarmaYogaLimitationsText } from './KarmaYogaResults'
import { Statement, statementId } from './Statement'

const loadRetakeDialog = () => import('./RetakeDialog')
const RetakeDialog = lazy(() =>
  loadRetakeDialog().then(({ RetakeDialog }) => ({ default: RetakeDialog })),
)

/** Moving on turns the page forward, Back turns it back (globals.css); others swap at once. */
const TURN = { 'turn-forward': 'turn-forward', 'turn-back': 'turn-back', default: 'none' }

const STEP_TITLE = 'flow-step-title'
const SUMMARY = 'flow-summary'

/** Where focus goes once a press has changed the flow. */
type Focus = { to: 'step' } | { to: 'summary' } | { to: 'statement'; item: string }

type Form = QuestionnaireFormView
type Part = Form['parts'][number]

interface Props {
  form: Form
  /** Each part's instructions, set on the server. */
  instructions: readonly ReactNode[]
  /** The Questionnaire's own page: its purpose and limitations. */
  intro: Route
  /** Set on the server for the end screen: its limitations ... */
  limits: ReactNode
  /** ... and, after the answers, its source and related Concepts. */
  sources: ReactNode
  /** Whether confirmed published scoring rules exist for this Questionnaire. */
  scored?: boolean
  /** Limitations wording passed to the downloadable PDF report. */
  limitationsText?: KarmaYogaLimitationsText
  /** Plain-text source citation passed to the downloadable PDF report. */
  sourceCitation?: string
}

interface DetailEntry {
  label: string
  value: string
}

const NUMERIC_PATTERN = /^\d+(?:\.\d+)?$/

function formatWithUnit(value: string, singular: string, plural: string): string {
  const trimmed = value.trim()
  if (!NUMERIC_PATTERN.test(trimmed)) return trimmed
  const parsed = Number(trimmed)
  return `${trimmed} ${parsed === 1 ? singular : plural}`
}

function collectDetailEntries(details: BasicDetails): DetailEntry[] {
  const entries: readonly DetailEntry[] = [
    { label: 'Name', value: details.name.trim() },
    { label: 'Email', value: details.email.trim() },
    { label: 'Age', value: formatWithUnit(details.age, 'year', 'years') },
    { label: 'Gender', value: details.gender.trim() },
    { label: 'Current Organization', value: details.organization.trim() },
    {
      label: 'Total Work Experience',
      value: formatWithUnit(details.experienceYears, 'year', 'years'),
    },
    { label: 'Date', value: details.date.trim() },
  ]
  return entries.filter((entry) => entry.value.length > 0)
}

function todayLocalDate(): string {
  const now = new Date()
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function createAttemptId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** Bring a statement into view and focus its chosen option, or its first. */
function focusStatement(item: string, behavior?: ScrollBehavior) {
  const statement = document.getElementById(statementId(item))
  if (!statement) return
  statement.scrollIntoView({ block: 'center', behavior })
  const option =
    statement.querySelector<HTMLInputElement>('input:checked') ??
    statement.querySelector<HTMLInputElement>('input')
  option?.focus({ preventScroll: true })
}

/** Whether this page was loaded by a browser Back; the Navigation API alone can tell. */
function arrivedByBack() {
  const activation = window.navigation?.activation
  if (activation?.navigationType !== 'traverse' || !activation.from) return false
  return activation.from.index > activation.entry.index
}

/** A plain press of a link: the flow answers it itself or asks before leaving; others open the link as usual. */
const plainPress = (
  event: Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>,
) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

/**
 * Taking a Questionnaire: optional basic details (when scored), one part per screen, then a review
 * and the end screen. Every in-progress answer lives in this component's reducer in memory only
 * until Finish; the address names only the step, so browser Back and Forward move between screens;
 * a reload starts again at the first step.
 */
export function Flow({
  form,
  instructions,
  intro,
  limits,
  sources,
  scored,
  limitationsText,
  sourceCitation,
}: Props) {
  const includeDetails = Boolean(scored)
  const sessionUser = useLoginSession()
  const accountName = sessionUser
    ? [sessionUser.firstName, sessionUser.lastName].filter(Boolean).join(' ')
    : ''
  const accountEmail = sessionUser?.email ?? ''
  const prefilledFromAccount = Boolean(accountName || accountEmail)
  const [state, dispatch] = useReducer(
    flowReducer,
    { form, includeDetails },
    ({ form: f, includeDetails: inc }) => startFlow(f, { includeDetails: inc }),
  )
  const [retaking, setRetaking] = useState(false)
  const [retakeAsked, setRetakeAsked] = useState(false)
  const [attemptId, setAttemptId] = useState<string | undefined>(undefined)
  const attemptIdRef = useRef<string | null>(null)
  const userEditedDetailsRef = useRef(false)
  const prefillDefaultsRef = useRef<BasicDetails>(emptyBasicDetails())
  const focus = useRef<Focus | null>(null)
  /** This entry's place among the flow's history entries, so a traversal tells Back from Forward. */
  const place = useRef(0)
  /** The earliest flow history place belonging to this in-memory attempt (raised on reload or Retake). */
  const floor = useRef(0)

  /** Run a press: note the new step in history, and turn the page if the step changes. */
  function press(action: FlowAction, then: Focus | null, turn?: Turn) {
    const next = flowReducer(state, action)
    const moves = next.step !== state.step
    focus.current = next.refusals > state.refusals ? { to: 'summary' } : then
    if (moves) {
      place.current += 1
      window.history.pushState(entryAt(place.current), '', addressOf(next.step))
    }
    if (action.type === 'retake') floor.current = place.current
    if (moves && turn) {
      startTransition(() => {
        addTransitionType(turn)
        dispatch(action)
      })
    } else {
      dispatch(action)
    }
  }

  const answer = useCallback(
    (item: string, option: string) => dispatch({ type: 'answer', item, option }),
    [],
  )

  const updateDetails = useCallback((details: BasicDetails) => {
    userEditedDetailsRef.current = true
    dispatch({ type: 'set-details', details })
  }, [])

  // Pre-fill today's local date and, when signed in behind LoginGate, account name and email after hydration.
  useEffect(() => {
    if (!includeDetails) return
    const defaults: BasicDetails = {
      ...emptyBasicDetails(),
      date: todayLocalDate(),
      name: accountName,
      email: accountEmail,
    }
    prefillDefaultsRef.current = defaults
    if (!userEditedDetailsRef.current) {
      dispatch({ type: 'set-details', details: defaults })
    }
  }, [includeDetails, accountName, accountEmail])

  // After a press, focus the new step's heading, the error summary or a statement.
  useLayoutEffect(() => {
    const target = focus.current
    focus.current = null
    if (!target) return
    if (target.to === 'statement') return focusStatement(target.item, 'instant')
    // A new step is a new page: it starts at its top at once, rather than gliding there.
    const element = document.getElementById(target.to === 'step' ? STEP_TITLE : SUMMARY)
    element?.scrollIntoView({ block: 'start', behavior: 'instant' })
    element?.focus({ preventScroll: true })
  }, [state.step, state.refusals])

  // Browser Back and Forward: go to the step the address names, or the furthest one open.
  const onPopState = useEffectEvent(() => {
    const entry = placeOf(window.history.state)
    // Not the flow's entry: Back has left it, for the intro or another page.
    if (entry === null) return
    const back = entry < place.current
    place.current = entry
    const wanted = stepFromAddress(window.location.search, includeDetails)
    const next = flowReducer(state, { type: 'go', step: wanted })
    // A reload or Retake empties earlier flow entries; Back passes over them rather than stepping back into them.
    if (back && (entry < floor.current || next.step === state.step)) return window.history.back()
    if (next.step !== wanted) {
      window.history.replaceState(entryAt(entry), '', addressOf(next.step))
    }
    if (next.step !== state.step) focus.current = { to: 'step' }
    if (scored && next.step === 'end' && !attemptIdRef.current) {
      const nextId = createAttemptId()
      attemptIdRef.current = nextId
      setAttemptId(nextId)
    }
    dispatch({ type: 'go', step: wanted })
  })

  useEffect(() => {
    const startStep = startStepOf({ includeDetails })
    const listener = () => onPopState()
    window.addEventListener('popstate', listener)
    // Nothing is in memory on arrival, so an address naming a later step starts at the first step.
    const later = stepFromAddress(window.location.search, includeDetails) !== startStep
    place.current = placeOf(window.history.state) ?? 0
    floor.current = place.current
    // Next patches history only after this effect, so its own state is kept by hand.
    const entry = { ...window.history.state, ...entryAt(place.current) }
    window.history.replaceState(entry, '', later ? addressOf(startStep) : undefined)
    // Back onto an entry a reload left behind shows the first step again, as the page it left did.
    if (place.current > 0 && arrivedByBack()) window.history.back()
    return () => window.removeEventListener('popstate', listener)
  }, [includeDetails])

  // Leaving with answers given and the end screen not reached asks first: on unload, and on a
  // plain press of a link to another page here. Browser Back from the first step is a client-side
  // traversal that can't be cancelled, so it leaves without asking.
  const dirty = unsaved(state)
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    const ask = (event: globalThis.MouseEvent) => {
      if (event.defaultPrevented || !plainPress(event)) return
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute('download'))
        return
      // Other origins unload the document, which beforeunload asks about; links to this page
      // are the flow's own (Change, the error summary).
      const to = new URL(link.href)
      if (to.origin !== window.location.origin || to.pathname === window.location.pathname) return
      if (!window.confirm('Leave the Questionnaire? Your answers will be lost.')) {
        event.preventDefault()
      }
    }
    window.addEventListener('beforeunload', warn)
    // Capture, so the question comes before Next's Link reads defaultPrevented.
    document.addEventListener('click', ask, true)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('click', ask, true)
    }
  }, [dirty])

  const part = partOf(state.step)
  const step = (
    <ViewTransition key={state.step} enter={TURN} exit={TURN} default="none">
      <div className={styles.step}>
        {state.step === 'details' ? (
          <BasicDetailsStep
            titleId={STEP_TITLE}
            details={state.details}
            intro={intro}
            prefilledFromAccount={prefilledFromAccount}
            onChange={updateDetails}
            onContinue={() => press({ type: 'next' }, { to: 'step' }, 'turn-forward')}
          />
        ) : part !== null ? (
          <PartStep
            form={form}
            index={part}
            instructions={instructions[part - 1]}
            state={state}
            intro={intro}
            onAnswer={answer}
            onNext={() => press({ type: 'next' }, { to: 'step' }, 'turn-forward')}
            onBack={() => press({ type: 'back' }, { to: 'step' }, 'turn-back')}
          />
        ) : state.step === 'review' ? (
          <ReviewStep
            form={form}
            state={state}
            onChange={(step, item) =>
              press({ type: 'go', step }, { to: 'statement', item }, 'turn-back')
            }
            onChangeDetails={() =>
              press({ type: 'go', step: 'details' }, { to: 'step' }, 'turn-back')
            }
            onBack={() => press({ type: 'back' }, { to: 'step' }, 'turn-back')}
            onFinish={() => {
              if (!attemptIdRef.current) {
                const nextId = createAttemptId()
                attemptIdRef.current = nextId
                setAttemptId(nextId)
              }
              press({ type: 'next' }, { to: 'step' })
            }}
          />
        ) : (
          <EndStep
            form={form}
            state={state}
            scored={Boolean(scored)}
            attemptId={scored ? attemptId : undefined}
            limitationsText={limitationsText}
            sourceCitation={sourceCitation}
            limits={limits}
            sources={sources}
            onRetake={() => {
              setRetakeAsked(true)
              setRetaking(true)
            }}
          />
        )}
      </div>
    </ViewTransition>
  )

  return (
    <div className={styles.flow}>
      {state.step !== 'end' ? <FlowProgress state={state} /> : null}
      {step}
      {retakeAsked ? (
        <Suspense fallback={null}>
          <RetakeDialog
            open={retaking}
            onOpenChange={setRetaking}
            includeDetails={includeDetails}
            // The dialog gives focus to the first step's heading as it closes.
            onConfirm={() => {
              attemptIdRef.current = null
              setAttemptId(undefined)
              userEditedDetailsRef.current = false
              press({ type: 'retake', details: prefillDefaultsRef.current }, null)
            }}
            afterConfirm={() => document.getElementById(STEP_TITLE)}
          />
        </Suspense>
      ) : null}
    </div>
  )
}

interface PartProps {
  form: Form
  index: number
  instructions: ReactNode
  state: FlowState
  intro: Route
  onAnswer: (item: string, option: string) => void
  onNext: () => void
  onBack: () => void
}

/** One part: its instructions, then its statements, then Back and Next. */
function PartStep({
  form,
  index,
  instructions,
  state,
  intro,
  onAnswer,
  onNext,
  onBack,
}: PartProps) {
  const part = form.parts[index - 1]
  if (!part) return null
  const before = form.parts.slice(0, index - 1).reduce((sum, { items }) => sum + items.length, 0)
  return (
    <section className={styles.part} aria-labelledby={STEP_TITLE}>
      {state.missing.length > 0 ? <ErrorSummary part={part} missing={state.missing} /> : null}
      <header className={styles.stepHead}>
        <p className={styles.kicker}>Part {index}</p>
        <h2 id={STEP_TITLE} className={styles.stepTitle} tabIndex={-1}>
          {part.title}
        </h2>
        <p className={styles.instructions}>{instructions}</p>
      </header>
      <div className={styles.statements}>
        {part.items.map((item, position) => (
          <Statement
            key={item.id}
            item={item}
            number={before + position + 1}
            chosen={state.answers[item.id]}
            invalid={state.missing.includes(item.id)}
            onAnswer={onAnswer}
          />
        ))}
      </div>
      <div className={styles.controls}>
        {index === 1 && !state.includeDetails ? (
          <Link href={intro} className={cta.secondary} transitionTypes={turnBack} data-ink>
            Back to its purpose and limits
          </Link>
        ) : (
          <button type="button" className={cta.secondary} onClick={onBack} data-ink>
            Back
          </button>
        )}
        <button type="button" className={cta.primary} onClick={onNext} data-ink>
          Next
        </button>
      </div>
    </section>
  )
}

/** Next refused: each statement left, linked, with focus here so it is read first. */
function ErrorSummary({ part, missing }: { part: Part; missing: readonly string[] }) {
  const left = part.items.filter(({ id }) => missing.includes(id))
  return (
    <section
      id={SUMMARY}
      className={styles.summary}
      tabIndex={-1}
      aria-labelledby={`${SUMMARY}-title`}
    >
      <h2 id={`${SUMMARY}-title`} className={styles.summaryTitle}>
        {left.length === 1 ? 'One statement has' : `${left.length} statements have`} no answer yet
      </h2>
      <p>Answer {left.length === 1 ? 'it' : 'each one'} to go on. Every answer you gave is kept.</p>
      <ul className={styles.summaryList}>
        {left.map((item) => (
          <li key={item.id}>
            <a
              href={`#${statementId(item.id)}`}
              onClick={(event) => {
                event.preventDefault()
                focusStatement(item.id)
              }}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

interface ReviewProps {
  form: Form
  state: FlowState
  onChange: (step: StepId, item: string) => void
  onChangeDetails: () => void
  onBack: () => void
  onFinish: () => void
}

/** Every statement with its answer, by part, each with a way back to change it. */
function ReviewStep({ form, state, onChange, onChangeDetails, onBack, onFinish }: ReviewProps) {
  const detailEntries = state.includeDetails ? collectDetailEntries(state.details) : []
  return (
    <section className={styles.review} aria-labelledby={STEP_TITLE}>
      <header className={styles.stepHead}>
        <p className={styles.kicker}>Before you finish</p>
        <h2 id={STEP_TITLE} className={styles.stepTitle} tabIndex={-1}>
          Review your answers
        </h2>
        <p>Change takes you back to a statement’s part, with every other answer kept.</p>
      </header>
      {state.includeDetails ? (
        <section className={styles.detailsReview} aria-labelledby="review-details">
          <div className={styles.detailsReviewHead}>
            <h3 id="review-details" className={styles.answersTitle}>
              Basic details (optional)
            </h3>
            <span className={styles.detailsChange}>
              <a
                href={addressOf('details')}
                onClick={(event) => {
                  if (!plainPress(event)) return
                  event.preventDefault()
                  onChangeDetails()
                }}
              >
                Change
                <span className="sr-only"> your basic details</span>
              </a>
            </span>
          </div>
          {detailEntries.length > 0 ? (
            <dl className={styles.detailsList}>
              {detailEntries.map((entry) => (
                <div key={entry.label} className={styles.detailsItem}>
                  <dt className={styles.detailsTerm}>{entry.label}</dt>
                  <dd className={styles.detailsValue}>{entry.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className={styles.detailsEmpty}>None entered (optional)</p>
          )}
        </section>
      ) : null}
      <Answers form={form} answers={state.answers} level={3} onChange={onChange} />
      <div className={styles.controls}>
        <button type="button" className={cta.secondary} onClick={onBack} data-ink>
          Back
        </button>
        <button type="button" className={cta.primary} onClick={onFinish} data-ink>
          Finish
        </button>
      </div>
    </section>
  )
}

interface AnswersProps {
  form: Form
  answers: FlowState['answers']
  level: 3 | 4
  onChange?: (step: StepId, item: string) => void
}

/** The answers, set like a book's contents: each statement, a dotted leader, its answer. */
function Answers({ form, answers, level, onChange }: AnswersProps) {
  const Heading = level === 3 ? 'h3' : 'h4'
  return form.parts.map((part, index) => {
    const step: StepId = `part-${index + 1}`
    return (
      <section key={part.id} className={styles.answersPart} aria-labelledby={`answers-${part.id}`}>
        <Heading id={`answers-${part.id}`} className={styles.answersTitle}>
          {part.title}
        </Heading>
        <dl className={styles.answers}>
          {part.items.map((item) => (
            <div key={item.id} className={styles.row}>
              <dt className={styles.rowStatement}>
                <span>{item.text}</span>
                <span className={styles.leader} aria-hidden="true" />
              </dt>
              <dd className={styles.answer}>{answers[item.id] ?? 'No answer'}</dd>
              {onChange ? (
                <dd className={styles.change}>
                  <a
                    href={addressOf(step)}
                    onClick={(event) => {
                      if (!plainPress(event)) return
                      event.preventDefault()
                      onChange(step, item.id)
                    }}
                  >
                    Change
                    <span className="sr-only"> your answer to “{item.text}”</span>
                  </a>
                </dd>
              ) : null}
            </div>
          ))}
        </dl>
      </section>
    )
  })
}

interface EndProps {
  form: Form
  state: FlowState
  scored: boolean
  attemptId?: string
  limitationsText?: KarmaYogaLimitationsText
  sourceCitation?: string
  limits: ReactNode
  sources: ReactNode
  onRetake: () => void
}

/**
 * The end screen: scored results for Questionnaires with confirmed scoring rules, or a placeholder
 * plate when scoring rules are still pending.
 */
function EndStep({
  form,
  state,
  scored,
  attemptId,
  limitationsText,
  sourceCitation,
  limits,
  sources,
  onRetake,
}: EndProps) {
  useEffect(() => {
    void loadRetakeDialog()
  }, [])

  const answersSection = (
    <section className={styles.yourAnswers} aria-labelledby="your-answers">
      <h3 id="your-answers" className={styles.sectionTitle}>
        Your answers
      </h3>
      <Answers form={form} answers={state.answers} level={4} />
    </section>
  )

  if (scored) {
    return (
      <KarmaYogaResults
        titleId={STEP_TITLE}
        form={form}
        answers={state.answers}
        details={state.details}
        attemptId={attemptId}
        limitationsText={limitationsText}
        sourceCitation={sourceCitation}
        limits={limits}
        sources={sources}
        answersSlot={answersSection}
        onRetake={onRetake}
      />
    )
  }

  return (
    <section className={styles.end} aria-labelledby={STEP_TITLE}>
      <header className={styles.stepHead}>
        <p className={styles.kicker}>Every part answered</p>
        <h2 id={STEP_TITLE} className={styles.stepTitle} tabIndex={-1}>
          Your result
        </h2>
      </header>
      <figure className={styles.plate}>
        <figcaption className={styles.plateLabel}>Placeholder</figcaption>
        <Fleuron className={styles.plateOrnament} />
        <p className={styles.plateText}>
          The {form.title}’s scoring rules are with the Psychology expert; your result appears here
          once they are confirmed.
        </p>
      </figure>
      {limits}
      {answersSection}
      <div className={styles.controls}>
        <button type="button" className={cta.secondary} onClick={() => window.print()}>
          Print your answers
        </button>
        <button type="button" className={cta.secondary} onClick={onRetake} data-ink>
          Retake
        </button>
      </div>
      {sources}
    </section>
  )
}
