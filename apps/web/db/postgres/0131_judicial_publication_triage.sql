-- Separate consent and private jobs: neither the notification audience nor a collection
-- authorization grants the right to send a publication or case context to a model.
ALTER TABLE vault_case ADD COLUMN triage_policy_version BIGINT NOT NULL DEFAULT 1;
ALTER TABLE judicial_case_link ADD COLUMN triage_policy_version BIGINT NOT NULL DEFAULT 1;
ALTER TABLE judicial_source_installation ADD COLUMN triage_policy_version BIGINT NOT NULL DEFAULT 1;

-- Reopening a case/link/source is not authorization to reuse earlier model output.
CREATE FUNCTION bump_triage_policy_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.triage_policy_version = OLD.triage_policy_version + 1;
  RETURN NEW;
END;
$$;
CREATE TRIGGER judicial_triage_case_policy BEFORE UPDATE ON vault_case FOR EACH ROW
  WHEN ((OLD.lume_enabled,OLD.deleted_at,OLD.created_by) IS DISTINCT FROM
        (NEW.lume_enabled,NEW.deleted_at,NEW.created_by))
  EXECUTE FUNCTION bump_triage_policy_version();
CREATE TRIGGER judicial_triage_link_policy BEFORE UPDATE ON judicial_case_link FOR EACH ROW
  WHEN ((OLD.status,OLD.confirmation,OLD.cnj_number,OLD.case_id,OLD.installation_id) IS DISTINCT FROM
        (NEW.status,NEW.confirmation,NEW.cnj_number,NEW.case_id,NEW.installation_id))
  EXECUTE FUNCTION bump_triage_policy_version();
CREATE TRIGGER judicial_triage_source_policy BEFORE UPDATE ON judicial_source_installation FOR EACH ROW
  WHEN ((OLD.enabled,OLD.permission_ai,OLD.permission_cache,OLD.permission_query,OLD.purpose) IS DISTINCT FROM
        (NEW.enabled,NEW.permission_ai,NEW.permission_cache,NEW.permission_query,NEW.purpose))
  EXECUTE FUNCTION bump_triage_policy_version();

CREATE TABLE judicial_triage_opt_in (
  office_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  generation TEXT NOT NULL,
  enabled BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (office_id, case_id, user_id),
  FOREIGN KEY (office_id, case_id) REFERENCES vault_case(office_id,id) ON DELETE CASCADE,
  FOREIGN KEY (office_id, user_id) REFERENCES office_member(office_id,user_id) ON DELETE CASCADE
);

CREATE TABLE judicial_triage_job (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  generation TEXT NOT NULL,
  publication_id TEXT NOT NULL,
  link_id TEXT NOT NULL REFERENCES judicial_case_link(id) ON DELETE CASCADE,
  case_policy_version BIGINT NOT NULL,
  link_policy_version BIGINT NOT NULL,
  source_policy_version BIGINT NOT NULL,
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','completed','discarded')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  available_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (clock_timestamp() + interval '24 hours'),
  lease_token TEXT,
  lease_until TIMESTAMPTZ,
  dispatch_lease TEXT,
  result JSONB,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (office_id, case_id, user_id, publication_id),
  FOREIGN KEY (office_id, case_id, user_id) REFERENCES judicial_triage_opt_in(office_id,case_id,user_id) ON DELETE CASCADE,
  FOREIGN KEY (publication_id, office_id) REFERENCES judicial_publication(id,office_id) ON DELETE CASCADE,
  CHECK ((state = 'completed') = (result IS NOT NULL)),
  CHECK ((state = 'running') = (lease_token IS NOT NULL AND lease_until IS NOT NULL))
);
CREATE INDEX judicial_triage_due ON judicial_triage_job(available_at, created_at) WHERE state='queued';
CREATE INDEX judicial_triage_leased ON judicial_triage_job(lease_until) WHERE state='running';
CREATE INDEX judicial_triage_publication ON judicial_triage_job(publication_id, office_id);
CREATE INDEX judicial_triage_link ON judicial_triage_job(link_id);
CREATE INDEX judicial_publication_revision_lookup ON judicial_publication(office_id, installation_id, supersedes_id)
  WHERE supersedes_id IS NOT NULL;

CREATE TABLE judicial_triage_budget (
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  calls INTEGER NOT NULL CHECK (calls > 0),
  PRIMARY KEY (office_id, day)
);
