ALTER TABLE sign_envelope
  ADD COLUMN vault_signed_document_id TEXT,
  ADD COLUMN vault_certificate_document_id TEXT,
  ADD COLUMN vault_archived_at TIMESTAMPTZ,
  ADD COLUMN vault_archive_retry_at TIMESTAMPTZ,
  ADD CONSTRAINT sign_vault_archive_completed CHECK (
    status = 'completed' OR num_nonnulls(vault_signed_document_id, vault_certificate_document_id, vault_archived_at, vault_archive_retry_at) = 0
  ),
  ADD CONSTRAINT sign_vault_archive_pair CHECK (
    (vault_archived_at IS NOT NULL) = (num_nonnulls(vault_signed_document_id, vault_certificate_document_id) = 2)
    AND (vault_signed_document_id <> vault_certificate_document_id OR vault_archived_at IS NULL)
  );

CREATE INDEX sign_vault_archive_due ON sign_envelope (coalesce(vault_archive_retry_at, completed_at), id)
  WHERE status = 'completed' AND case_id IS NOT NULL AND vault_archived_at IS NULL;
