ALTER TABLE research_search ADD COLUMN kind text NOT NULL DEFAULT 'topic' CHECK(kind IN ('topic','identifier','document'));
ALTER TABLE research_search ADD COLUMN schema_version integer NOT NULL DEFAULT 1;
ALTER TABLE research_search ADD COLUMN canonical_request jsonb;
ALTER TABLE research_search_result ADD COLUMN snapshot jsonb;
ALTER TABLE research_search_result ADD COLUMN document_revision integer;
ALTER TABLE research_search_result DROP CONSTRAINT research_search_result_search_id_judgment_id_key;
CREATE UNIQUE INDEX research_result_direct_identity ON research_search_result(search_id,judgment_id) WHERE document_revision IS NULL;
CREATE UNIQUE INDEX research_result_document_identity ON research_search_result(search_id,document_revision,judgment_id) WHERE document_revision IS NOT NULL;
ALTER TABLE research_judgment ADD COLUMN decision_type text CHECK(decision_type IN ('acordao','decisao','sentenca','sumula','outros'));
ALTER TABLE research_judgment ADD COLUMN native_decision_type text;
ALTER TABLE research_judgment ADD COLUMN type_mapping_version text;
ALTER TABLE research_judgment ADD COLUMN judicial_publication_date text;

CREATE TABLE research_judgment_identifier (
  judgment_id text NOT NULL REFERENCES research_judgment(id) ON DELETE CASCADE,
  scheme text NOT NULL CHECK(scheme IN ('cnj','native')),
  original text NOT NULL,
  normalized text NOT NULL,
  source_field text NOT NULL,
  provenance jsonb NOT NULL,
  PRIMARY KEY(judgment_id,scheme,normalized,source_field)
);
CREATE INDEX research_identifier_lookup ON research_judgment_identifier(scheme,normalized,judgment_id);
INSERT INTO research_judgment_identifier(judgment_id,scheme,original,normalized,source_field,provenance)
SELECT id,'cnj',case_number,regexp_replace(case_number,'[^0-9]','','g'),'case_number',
  jsonb_build_object('installationId',installation_id,'sourceJudgmentId',source_judgment_id,'mappingVersion','cnj-digits-v1')
FROM research_judgment WHERE case_number ~ '^(\d{20}|\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})$';
INSERT INTO research_judgment_identifier(judgment_id,scheme,original,normalized,source_field,provenance)
SELECT id,'native',source_judgment_id,upper(regexp_replace(source_judgment_id,'[^[:alnum:]]','','g')),'source_judgment_id',
  jsonb_build_object('installationId',installation_id,'sourceJudgmentId',source_judgment_id,'mappingVersion','native-v1')
FROM research_judgment WHERE source_judgment_id<>'';
INSERT INTO research_judgment_identifier(judgment_id,scheme,original,normalized,source_field,provenance)
SELECT id,'native',case_number,upper(regexp_replace(case_number,'[^[:alnum:]]','','g')),'case_number',
  jsonb_build_object('installationId',installation_id,'sourceJudgmentId',source_judgment_id,'mappingVersion','native-v1')
FROM research_judgment WHERE case_number IS NOT NULL AND case_number<>'';

CREATE TABLE research_document_run (
  search_id text PRIMARY KEY REFERENCES research_search(id) ON DELETE CASCADE,
  source jsonb NOT NULL,
  snapshot jsonb,
  content_policy jsonb NOT NULL,
  authority jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 0,
  state jsonb NOT NULL,
  generation integer NOT NULL DEFAULT 0,
  lease_token text,
  lease_until timestamptz,
  fence bigint NOT NULL DEFAULT 0,
  scheduled_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX research_document_queue ON research_document_run(scheduled_at) WHERE state->>'kind' IN ('preparing','planning','retrieving','assessing');
CREATE TABLE research_document_revision (
  search_id text NOT NULL REFERENCES research_document_run(search_id) ON DELETE CASCADE,
  revision integer NOT NULL,
  plan jsonb NOT NULL,
  input_digest text NOT NULL,
  review_receipt jsonb,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(search_id,revision)
);
CREATE TABLE research_document_checkpoint (
  search_id text NOT NULL,
  revision integer NOT NULL,
  checkpoint text NOT NULL,
  value jsonb NOT NULL,
  digest text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(search_id,revision,checkpoint),
  FOREIGN KEY(search_id,revision) REFERENCES research_document_revision(search_id,revision) ON DELETE CASCADE
);
CREATE TABLE research_document_attempt (
  id text PRIMARY KEY,
  search_id text NOT NULL REFERENCES research_document_run(search_id) ON DELETE CASCADE,
  revision integer NOT NULL,
  stage text NOT NULL CHECK(stage IN ('planning','assessment')),
  batch integer NOT NULL DEFAULT 0,
  ordinal integer NOT NULL,
  generation integer NOT NULL,
  fence bigint NOT NULL,
  input_digest text NOT NULL,
  model_plan jsonb NOT NULL,
  authority jsonb NOT NULL,
  usage_id text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'prepared' CHECK(status IN ('prepared','dispatched','accepted','failed','discarded','uncertain')),
  dispatch_digest text,
  dispatched_at timestamptz,
  output_digest text,
  output jsonb,
  receipt jsonb,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(search_id,revision,stage,batch,ordinal)
);
CREATE TABLE research_document_action (
  search_id text NOT NULL REFERENCES research_document_run(search_id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  operation text NOT NULL,
  input_digest text NOT NULL,
  revision integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(search_id,idempotency_key)
);
