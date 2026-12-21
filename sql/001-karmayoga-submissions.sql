-- KarmaYoga Scale submissions schema (idempotent; does not touch legacy tables).

CREATE TABLE IF NOT EXISTS karmayoga_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_submission_id UUID NOT NULL UNIQUE,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  account_user_id TEXT,
  account_email TEXT,
  account_name TEXT,
  respondent_name TEXT NOT NULL DEFAULT '',
  respondent_email TEXT NOT NULL DEFAULT '',
  respondent_age TEXT NOT NULL DEFAULT '',
  respondent_gender TEXT NOT NULL DEFAULT '',
  respondent_organization TEXT NOT NULL DEFAULT '',
  respondent_experience_years TEXT NOT NULL DEFAULT '',
  reported_date TEXT NOT NULL DEFAULT '',
  overall_score NUMERIC(4, 2) NOT NULL,
  overall_band TEXT NOT NULL CHECK (overall_band IN ('low', 'moderate', 'high')),
  dimension_scores JSONB NOT NULL,
  sub_factor_scores JSONB NOT NULL,
  answers JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS karmayoga_submissions_submitted_at_idx
  ON karmayoga_submissions (submitted_at DESC);

CREATE INDEX IF NOT EXISTS karmayoga_submissions_account_user_id_idx
  ON karmayoga_submissions (account_user_id)
  WHERE account_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS karmayoga_submissions_overall_band_idx
  ON karmayoga_submissions (overall_band);
