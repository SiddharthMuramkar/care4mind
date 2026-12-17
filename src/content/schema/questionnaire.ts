import type { Inline, Provenance, ReviewStatus, Slug } from './common'

/** Live and preview can be taken (preview only where its flag is on); the others can't. */
export type QuestionnaireStatus = 'live' | 'preview' | 'coming-soon' | 'coming-later'

/**
 * Whether a Questionnaire has confirmed scoring rules (FR-05). Pending questionnaires hold back
 * scoring with a reason; documented questionnaires name the published Reference whose confirmed
 * scoring rules are implemented outside `src/content/data/`.
 */
export type QuestionnaireScoring =
  | { readonly status: 'pending'; readonly reason: string }
  | { readonly status: 'documented'; readonly source: string }

/** An instrument's questions, word for word, in the order its source gives them. */
export interface QuestionnaireForm {
  /** Each option list, in the source's order, by name. */
  responseSets: Readonly<Record<string, readonly string[]>>
  parts: readonly {
    id: Slug
    title: string
    instructions: Inline
    items: readonly {
      id: string
      /** Verbatim, never edited: an oddity is flagged, not fixed. */
      text: string
      /** The name of one of `responseSets`. */
      responseSet: string
      /** The source lists this item's options in reverse. Display order only: not scoring. */
      reversed?: true
    }[]
  }[]
}

/**
 * A Questionnaire (GLOSSARY). No record in `src/content/data/` holds an answer key, points,
 * weights, bands, cut-offs or result text: pending questionnaires hold back scoring (FR-05), and
 * documented questionnaires keep their confirmed published scoring rules implemented outside
 * `src/content/data/`.
 */
export interface QuestionnaireRecord {
  kind: 'questionnaire'
  slug: Slug
  title: string
  /** The page title as published. */
  sourceTitle: string
  status: QuestionnaireStatus
  summary?: Inline
  purpose?: readonly Inline[]
  format?: readonly Inline[]
  concepts: readonly Slug[]
  /** A Reference id: the published source of its items. */
  source?: string
  /** A Reference id: a published source the items may come from. */
  candidateSource?: string
  limitations?: {
    items: readonly Inline[]
    status: 'draft-pending-psychology-expert' | 'approved'
  }
  form?: QuestionnaireForm
  /**
   * Pending while scoring rules remain unconfirmed (FR-05), or documented once confirmed
   * published scoring rules are implemented outside `src/content/data/`.
   */
  scoring: QuestionnaireScoring
  /** Each score section left out, described and located, never quoted. */
  heldBack: readonly { what: string; where: string }[]
  rights?: { status: 'permission-needed' | 'cleared'; holder: string; note: string }
  reviewStatus: ReviewStatus
  provenance: Provenance
}

/** Type-checks a Questionnaire record file; returns it unchanged. */
export function defineQuestionnaire(record: QuestionnaireRecord): QuestionnaireRecord {
  return record
}
