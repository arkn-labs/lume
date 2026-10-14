CREATE TABLE usage_evaluation_example (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('memory', 'chronology', 'ranking')),
  source_key TEXT NOT NULL,
  source_meta JSONB NOT NULL,
  input_digest TEXT NOT NULL,
  question_version TEXT NOT NULL,
  requested_model TEXT,
  artifact_id TEXT REFERENCES ai_artifact(id) ON DELETE CASCADE,
  conversation_id TEXT REFERENCES ai_conversation(id) ON DELETE CASCADE,
  reference_id TEXT REFERENCES research_case_reference(id) ON DELETE CASCADE,
  label TEXT CHECK (label IN ('remember', 'temporary', 'confirmed', 'relevant', 'irrelevant', 'skip')),
  review_version INTEGER NOT NULL DEFAULT 0,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (office_id, user_id, kind, source_key),
  CHECK ((kind = 'memory' AND conversation_id IS NOT NULL AND artifact_id IS NULL AND reference_id IS NULL)
    OR (kind = 'chronology' AND artifact_id IS NOT NULL AND conversation_id IS NULL AND reference_id IS NULL)
    OR (kind = 'ranking' AND reference_id IS NOT NULL AND artifact_id IS NULL AND conversation_id IS NULL)),
  CHECK ((label IS NULL AND reviewed_at IS NULL)
    OR (kind = 'memory' AND label IN ('remember', 'temporary', 'skip') AND reviewed_at IS NOT NULL)
    OR (kind = 'chronology' AND label IN ('confirmed', 'skip') AND reviewed_at IS NOT NULL)
    OR (kind = 'ranking' AND label IN ('relevant', 'irrelevant', 'skip') AND reviewed_at IS NOT NULL))
);

CREATE INDEX usage_evaluation_owner ON usage_evaluation_example(office_id, user_id, created_at DESC);
