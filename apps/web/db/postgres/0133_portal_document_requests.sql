ALTER TABLE portal_task
  ADD COLUMN case_id TEXT,
  ADD COLUMN accepted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN returned_at TIMESTAMPTZ,
  ADD COLUMN return_reason TEXT,
  ADD CONSTRAINT portal_task_case FOREIGN KEY (office_id, case_id)
    REFERENCES vault_case(office_id, id) ON DELETE SET NULL (case_id),
  ADD CHECK (NOT accepted OR (state = 'done' AND return_reason IS NULL)),
  ADD CHECK (return_reason IS NULL OR (returned_at IS NOT NULL AND length(btrim(return_reason)) BETWEEN 1 AND 300));

CREATE TABLE portal_task_item (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 19),
  accepted BOOLEAN NOT NULL DEFAULT FALSE,
  returned_at TIMESTAMPTZ,
  return_reason TEXT,
  UNIQUE (office_id, client_id, task_id, id),
  UNIQUE (office_id, client_id, task_id, position),
  FOREIGN KEY (office_id, client_id, task_id) REFERENCES portal_task(office_id, client_id, id) ON DELETE CASCADE,
  CHECK (return_reason IS NULL OR (NOT accepted AND returned_at IS NOT NULL AND length(btrim(return_reason)) BETWEEN 1 AND 300))
);

ALTER TABLE client_portal_file
  ADD COLUMN case_id TEXT,
  ADD COLUMN item_id TEXT,
  ADD CONSTRAINT client_portal_file_case FOREIGN KEY (office_id, case_id)
    REFERENCES vault_case(office_id, id) ON DELETE SET NULL (case_id),
  ADD CONSTRAINT client_portal_file_task_item FOREIGN KEY (office_id, client_id, task_id, item_id)
    REFERENCES portal_task_item(office_id, client_id, task_id, id),
  ADD CHECK (item_id IS NULL OR task_id IS NOT NULL);

ALTER TABLE portal_signature_request
  ADD COLUMN case_id TEXT,
  ADD CONSTRAINT portal_signature_request_case FOREIGN KEY (office_id, case_id)
    REFERENCES vault_case(office_id, id) ON DELETE SET NULL (case_id);

CREATE INDEX portal_task_case_idx ON portal_task (office_id, case_id) WHERE case_id IS NOT NULL;
CREATE INDEX client_portal_file_case_idx ON client_portal_file (office_id, case_id) WHERE case_id IS NOT NULL;
CREATE INDEX portal_signature_request_case_idx ON portal_signature_request (office_id, case_id) WHERE case_id IS NOT NULL;

-- The case link is metadata. Permit the FK to clear it without changing the signed record.
CREATE OR REPLACE FUNCTION portal_signature_request_signed_is_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state = 'signed' AND NOT (
    pg_trigger_depth() > 1 AND OLD.case_id IS NOT NULL AND NEW.case_id IS NULL
    AND to_jsonb(OLD) - 'case_id' = to_jsonb(NEW) - 'case_id'
  ) THEN
    RAISE EXCEPTION 'Uma assinatura registrada não pode ser alterada.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
