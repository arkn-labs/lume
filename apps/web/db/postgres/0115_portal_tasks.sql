-- Pendências que o advogado pede ao cliente ("enviar RG", "assinar procuração"), com prazo
-- opcional. O cliente marca como feita e pode anexar arquivos; o advogado vê o estado e pode
-- reabrir ou cancelar. Os anexos são arquivos do portal (client_portal_file) ligados à pendência.
CREATE TABLE portal_task (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  description TEXT CHECK (description IS NULL OR length(description) <= 2000),
  due_on DATE,
  wants_file BOOLEAN NOT NULL DEFAULT FALSE,
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'done', 'cancelled')),
  created_by TEXT NOT NULL REFERENCES "user"(id),
  idempotency_key TEXT NOT NULL,
  version BIGINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  done_at TIMESTAMPTZ,
  done_by TEXT REFERENCES "user"(id),
  cancelled_at TIMESTAMPTZ,
  UNIQUE (office_id, id),
  UNIQUE (office_id, client_id, id),
  UNIQUE (office_id, created_by, idempotency_key),
  FOREIGN KEY (office_id, client_id) REFERENCES crm_client(office_id, id),
  CHECK ((state = 'done') = (done_at IS NOT NULL AND done_by IS NOT NULL)),
  CHECK ((state = 'cancelled') = (cancelled_at IS NOT NULL))
);
CREATE INDEX portal_task_client ON portal_task (office_id, client_id, state, due_on, created_at DESC);

ALTER TABLE client_portal_file ADD COLUMN task_id TEXT;
ALTER TABLE client_portal_file ADD CONSTRAINT client_portal_file_task_kind CHECK (task_id IS NULL OR kind = 'upload');
ALTER TABLE client_portal_file ADD CONSTRAINT client_portal_file_task
  FOREIGN KEY (office_id, client_id, task_id) REFERENCES portal_task(office_id, client_id, id);
CREATE INDEX client_portal_file_task_idx ON client_portal_file (office_id, task_id) WHERE task_id IS NOT NULL;
