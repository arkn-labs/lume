-- Persist session authority and attempt count on style extraction jobs so document style
-- extraction can run durably in the background processor after Vault ingestion finishes.
ALTER TABLE office_style_extraction_job
  ADD COLUMN IF NOT EXISTS session_id TEXT,
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS office_style_job_pending_docs
  ON office_style_extraction_job (office_id, status, updated_at)
  WHERE source_kind = 'documents' AND status IN ('queued', 'running');
