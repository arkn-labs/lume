-- Composite and partial indexes covering hot workspace bootstrap, onboarding, and sidebar queries.
CREATE INDEX IF NOT EXISTS ai_conversation_owner_recent
  ON ai_conversation (office_id, user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS office_module_access_office_ends
  ON office_module_access (office_id, ends_at DESC)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS office_audit_event_office_action
  ON office_audit_event (office_id, action);

CREATE INDEX IF NOT EXISTS vault_document_case_status
  ON vault_document (office_id, scope, status, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ai_artifact_owner_kind_recent
  ON ai_artifact (office_id, user_id, kind, updated_at DESC);

CREATE INDEX IF NOT EXISTS artifact_verification_owner_status
  ON artifact_verification (office_id, user_id, status);

CREATE INDEX IF NOT EXISTS artifact_comment_owner_idx
  ON artifact_comment (office_id, user_id);
