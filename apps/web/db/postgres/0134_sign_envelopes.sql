
-- Instalação inteira: o mesmo selo atende a todos os escritórios e sobrevive à exclusão de qualquer um.
CREATE TABLE sign_seal_identity (
  id TEXT PRIMARY KEY,
  certificate_pem TEXT NOT NULL,
  encrypted_private_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  retired_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX sign_seal_identity_active ON sign_seal_identity ((TRUE)) WHERE retired_at IS NULL;

CREATE TABLE sign_envelope (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  case_id TEXT,
  portal_access_id TEXT,
  portal_email TEXT,
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  source_pdf_filename TEXT NOT NULL,
  source_pdf_key TEXT NOT NULL,
  source_pdf_sha256 TEXT NOT NULL CHECK (source_pdf_sha256 ~ '^[0-9a-f]{64}$'),
  source_pdf_pages INTEGER NOT NULL CHECK (source_pdf_pages BETWEEN 1 AND 300),
  source_pdf_size INTEGER NOT NULL CHECK (source_pdf_size BETWEEN 1 AND 52428800),
  thumbnail_key TEXT NOT NULL,
  thumbnail_sha256 TEXT CHECK (thumbnail_sha256 ~ '^[0-9a-f]{64}$'),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','in_progress','finalizing','completed','declined','voided','expired')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by TEXT NOT NULL REFERENCES "user"(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expires_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  declined_at TIMESTAMPTZ,
  voided_at TIMESTAMPTZ,
  void_reason TEXT,
  expired_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  UNIQUE (office_id, id),
  UNIQUE (office_id, id, portal_access_id),
  FOREIGN KEY (office_id, client_id) REFERENCES crm_client(office_id, id),
  FOREIGN KEY (office_id, case_id) REFERENCES vault_case(office_id, id) ON DELETE SET NULL (case_id),
  FOREIGN KEY (office_id, client_id, portal_access_id) REFERENCES client_portal_access(office_id, client_id, id),
  CHECK ((status = 'completed') = (completed_at IS NOT NULL)),
  CHECK ((status = 'declined') = (declined_at IS NOT NULL)),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL AND void_reason IS NOT NULL)),
  CHECK ((status = 'expired') = (expired_at IS NOT NULL)),
  CHECK ((portal_access_id IS NULL) = (portal_email IS NULL)),
  CHECK (deleted_at IS NULL OR status = 'draft')
);
CREATE INDEX sign_envelope_office_list ON sign_envelope (office_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX sign_envelope_portal ON sign_envelope (office_id, client_id, portal_access_id, sent_at DESC)
  WHERE sent_at IS NOT NULL;
CREATE INDEX sign_envelope_case ON sign_envelope (office_id, case_id) WHERE case_id IS NOT NULL;
CREATE INDEX sign_envelope_sent_usage ON sign_envelope (sent_at, office_id) WHERE sent_at IS NOT NULL;
CREATE INDEX sign_envelope_expiry ON sign_envelope (expires_at) WHERE status IN ('sent','in_progress');

CREATE TABLE sign_signer (
  id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  envelope_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  email TEXT NOT NULL CHECK (length(email) BETWEEN 1 AND 320),
  role TEXT NOT NULL CHECK (role IN ('client','spouse','witness','lawyer','other')),
  sign_order INTEGER NOT NULL CHECK (sign_order BETWEEN 0 AND 99),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','notified','signed','declined')),
  portal_access_id TEXT,
  access_token_hash TEXT CHECK (access_token_hash ~ '^[0-9a-f]{64}$'),
  signed_at TIMESTAMPTZ,
  declined_at TIMESTAMPTZ,
  decline_reason TEXT,
  signer_ip TEXT,
  signer_user_agent TEXT,
  PRIMARY KEY (office_id, envelope_id, id),
  FOREIGN KEY (office_id, envelope_id) REFERENCES sign_envelope(office_id, id),
  FOREIGN KEY (office_id, envelope_id, portal_access_id) REFERENCES sign_envelope(office_id, id, portal_access_id),
  UNIQUE (office_id, envelope_id, email),
  CHECK (portal_access_id IS NULL OR role = 'client'),
  CHECK ((status = 'signed') = (signed_at IS NOT NULL)),
  CHECK ((status = 'declined') = (declined_at IS NOT NULL AND decline_reason IS NOT NULL))
);
CREATE UNIQUE INDEX sign_signer_token ON sign_signer (access_token_hash) WHERE access_token_hash IS NOT NULL;
CREATE UNIQUE INDEX sign_signer_portal ON sign_signer (office_id, envelope_id, portal_access_id) WHERE portal_access_id IS NOT NULL;

CREATE TABLE sign_field (
  id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  envelope_id TEXT NOT NULL,
  signer_id TEXT NOT NULL,
  page INTEGER NOT NULL CHECK (page BETWEEN 1 AND 300),
  type TEXT NOT NULL CHECK (type IN ('signature','initials','date','text','number','dropdown','checkbox','radio','name','cpf_cnpj','oab')),
  x DOUBLE PRECISION NOT NULL CHECK (x >= 0),
  y DOUBLE PRECISION NOT NULL CHECK (y >= 0),
  width DOUBLE PRECISION NOT NULL CHECK (width > 0),
  height DOUBLE PRECISION NOT NULL CHECK (height > 0),
  required BOOLEAN NOT NULL DEFAULT TRUE,
  value TEXT,
  checked BOOLEAN,
  input_method TEXT CHECK (input_method IN ('typed','drawn')),
  image_key TEXT,
  image_sha256 TEXT CHECK (image_sha256 ~ '^[0-9a-f]{64}$'),
  image_size INTEGER CHECK (image_size BETWEEN 1 AND 1048576),
  submitted_at TIMESTAMPTZ,
  PRIMARY KEY (office_id, envelope_id, id),
  FOREIGN KEY (office_id, envelope_id, signer_id) REFERENCES sign_signer(office_id, envelope_id, id),
  CHECK (x + width <= 1 AND y + height <= 1),
  CHECK ((image_key IS NULL AND image_sha256 IS NULL AND image_size IS NULL)
    OR (image_key IS NOT NULL AND image_sha256 IS NOT NULL AND image_size IS NOT NULL)),
  CHECK ((input_method IS NOT DISTINCT FROM 'drawn') = (image_key IS NOT NULL))
);
CREATE INDEX sign_field_signer ON sign_field (office_id, envelope_id, signer_id);

CREATE TABLE sign_copy_recipient (
  id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  envelope_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  email TEXT NOT NULL CHECK (length(email) BETWEEN 1 AND 320),
  PRIMARY KEY (office_id, envelope_id, id),
  UNIQUE (office_id, envelope_id, email),
  FOREIGN KEY (office_id, envelope_id) REFERENCES sign_envelope(office_id, id)
);

CREATE TABLE sign_audit_event (
  id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  envelope_id TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence > 0),
  event TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('sender','signer','system')),
  actor_email TEXT,
  ip_address TEXT,
  user_agent TEXT,
  metadata JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  prev_hash TEXT CHECK (prev_hash ~ '^[0-9a-f]{64}$'),
  hash TEXT NOT NULL CHECK (hash ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (office_id, envelope_id, id),
  UNIQUE (office_id, envelope_id, sequence),
  FOREIGN KEY (office_id, envelope_id) REFERENCES sign_envelope(office_id, id),
  CHECK ((sequence = 1) = (prev_hash IS NULL))
);
CREATE FUNCTION sign_audit_event_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('k5.sign_purge_office', true) = OLD.office_id THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'A trilha de assinatura só permite inclusão.' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER sign_audit_event_append_only BEFORE UPDATE OR DELETE ON sign_audit_event
  FOR EACH ROW EXECUTE FUNCTION sign_audit_event_append_only();

CREATE TABLE sign_finalization_job (
  id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  envelope_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  run_after TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  lease_token TEXT,
  lease_until TIMESTAMPTZ,
  signing_time TIMESTAMPTZ NOT NULL,
  seal_identity_id TEXT REFERENCES sign_seal_identity(id),
  seal_configuration_hash TEXT NOT NULL CHECK (seal_configuration_hash ~ '^[0-9a-f]{64}$'),
  signed_pdf_key TEXT NOT NULL,
  certificate_key TEXT NOT NULL,
  recipient_certificate_key TEXT NOT NULL,
  last_error_code TEXT,
  signed_pdf_sha256 TEXT CHECK (signed_pdf_sha256 ~ '^[0-9a-f]{64}$'),
  certificate_sha256 TEXT CHECK (certificate_sha256 ~ '^[0-9a-f]{64}$'),
  recipient_certificate_sha256 TEXT CHECK (recipient_certificate_sha256 ~ '^[0-9a-f]{64}$'),
  signed_pdf_size INTEGER CHECK (signed_pdf_size BETWEEN 1 AND 52428800),
  certificate_size INTEGER CHECK (certificate_size BETWEEN 1 AND 52428800),
  recipient_certificate_size INTEGER CHECK (recipient_certificate_size BETWEEN 1 AND 52428800),
  finished_at TIMESTAMPTZ,
  PRIMARY KEY (office_id, id),
  UNIQUE (office_id, envelope_id),
  FOREIGN KEY (office_id, envelope_id) REFERENCES sign_envelope(office_id, id),
  CHECK ((status = 'running') = (lease_token IS NOT NULL AND lease_until IS NOT NULL)),
  CHECK ((status IN ('completed','failed')) = (finished_at IS NOT NULL)),
  CHECK ((status = 'completed') = (signed_pdf_sha256 IS NOT NULL AND certificate_sha256 IS NOT NULL
    AND recipient_certificate_sha256 IS NOT NULL AND signed_pdf_size IS NOT NULL AND certificate_size IS NOT NULL
    AND recipient_certificate_size IS NOT NULL))
);
CREATE INDEX sign_job_due ON sign_finalization_job (run_after) WHERE status = 'queued';
CREATE INDEX sign_job_lease ON sign_finalization_job (lease_until) WHERE status = 'running';
CREATE INDEX sign_job_signed_hash ON sign_finalization_job (signed_pdf_sha256) WHERE status = 'completed';

CREATE TABLE sign_download_token (
  id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  envelope_id TEXT NOT NULL,
  signer_id TEXT,
  copy_recipient_id TEXT,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  PRIMARY KEY (office_id, envelope_id, id),
  FOREIGN KEY (office_id, envelope_id, signer_id) REFERENCES sign_signer(office_id, envelope_id, id),
  FOREIGN KEY (office_id, envelope_id, copy_recipient_id) REFERENCES sign_copy_recipient(office_id, envelope_id, id),
  CHECK (num_nonnulls(signer_id, copy_recipient_id) = 1)
);

CREATE TABLE sign_email_code (
  id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  envelope_id TEXT NOT NULL,
  signer_id TEXT NOT NULL,
  code_hash TEXT NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  PRIMARY KEY (office_id, envelope_id, id),
  FOREIGN KEY (office_id, envelope_id, signer_id) REFERENCES sign_signer(office_id, envelope_id, id)
);
CREATE INDEX sign_email_code_signer ON sign_email_code (office_id, envelope_id, signer_id, created_at DESC);
