-- Style extraction jobs (documents & Gmail sent emails), origin/review tracking on agent instructions,
-- expanded model categories, and `gmail_sent_style` Google job kind.
ALTER TABLE agent_instruction
  ADD COLUMN origin TEXT NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual', 'onboarding', 'extracted_docs', 'extracted_gmail')),
  ADD COLUMN review_status TEXT NOT NULL DEFAULT 'active' CHECK (review_status IN ('active', 'pending_review'));

CREATE TABLE office_style_extraction_job (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('documents', 'gmail_sent')),
  source_document_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  result_instruction_id TEXT REFERENCES agent_instruction(id) ON DELETE SET NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX office_style_job_owner
  ON office_style_extraction_job(office_id, user_id, created_at DESC);

ALTER TABLE petition_model_version
  DROP CONSTRAINT IF EXISTS petition_model_version_category_check,
  ADD CONSTRAINT petition_model_version_category_check
    CHECK (category IN ('initial', 'defense', 'appeal', 'statement', 'request', 'contract', 'opinion', 'notice', 'email', 'other'));

ALTER TABLE google_job
  DROP CONSTRAINT IF EXISTS google_job_kind_check,
  ADD CONSTRAINT google_job_kind_check
    CHECK (kind IN ('calendar_list', 'calendar_sync', 'calendar_watch', 'calendar_push', 'drive_import', 'operation_reconcile', 'gmail_sent_style'));
