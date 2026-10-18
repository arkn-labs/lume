ALTER TABLE judicial_subscription DROP CONSTRAINT judicial_subscription_target_kind_check;
ALTER TABLE judicial_subscription ADD CONSTRAINT judicial_subscription_target_kind_check
  CHECK(target_kind IN ('case','publications_by_case','jurisprudence_collection','publications_by_oab'));

ALTER TABLE judicial_subscription ADD UNIQUE(id,office_id);
ALTER TABLE judicial_sync_job ADD UNIQUE(id,office_id);
ALTER TABLE judicial_publication ADD UNIQUE(id,office_id);

CREATE TABLE judicial_oab_watch (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  installation_id TEXT NOT NULL REFERENCES judicial_source_installation(id),
  subscription_id TEXT NOT NULL UNIQUE,
  oab_number TEXT NOT NULL CHECK(oab_number ~ '^[0-9]{1,12}[A-Z]?$'),
  oab_uf TEXT NOT NULL CHECK(oab_uf IN ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  version BIGINT NOT NULL DEFAULT 1 CHECK(version>0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(office_id,installation_id,oab_number,oab_uf),
  UNIQUE(id,office_id),
  FOREIGN KEY(subscription_id,office_id) REFERENCES judicial_subscription(id,office_id) ON DELETE CASCADE
);
CREATE TABLE judicial_oab_match (
  office_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  publication_id TEXT NOT NULL,
  watch_id TEXT,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(job_id,publication_id),
  FOREIGN KEY(job_id,office_id) REFERENCES judicial_sync_job(id,office_id) ON DELETE CASCADE,
  FOREIGN KEY(publication_id,office_id) REFERENCES judicial_publication(id,office_id) ON DELETE CASCADE,
  FOREIGN KEY(watch_id,office_id) REFERENCES judicial_oab_watch(id,office_id) ON DELETE CASCADE
);
CREATE INDEX judicial_oab_match_watch ON judicial_oab_match(office_id,watch_id,publication_id);
ALTER TABLE judicial_sync_job ADD COLUMN total_reported BIGINT;

-- Public DJEN publication search selected for this feature. The official Swagger documents
-- anonymous OAB/UF GET queries. Query/cache here record the user's requested bounded search and
-- office cache, not blanket approval for documents, redistribution or model processing.
-- Existing operator installations, including disabled ones, are never changed.
INSERT INTO judicial_source_installation(
  id,kind,court_code,court_name,degree,system,purpose,base_url,contract_version,auth_kind,
  discovery_status,permission_query,permission_cache,permission_evidence,allowed_hosts,
  enabled,live_transport_enabled,rate_limit_per_minute,daily_request_budget,documentation_url,documentation_reviewed_at,notes
) SELECT 'djen-public-oab-v1','djen','DJEN','Diário de Justiça Eletrônico Nacional',
  'not_applicable','not_applicable','publications','https://comunicaapi.pje.jus.br/',
  'api/v1/comunicacao; swagger reviewed 2026-10-17','none','pilot','permitido','permitido',
  'Official public contract https://comunicaapi.pje.jus.br/swagger/djen.yml reviewed 2026-10-17; anonymous GET numeroOab+ufOab. User requested free DJEN search, local office cache and recurring office notifications. No documents, redistribution or AI permission inferred.',
  '["comunicaapi.pje.jus.br"]',1,1,10,500,'https://comunicaapi.pje.jus.br/swagger/djen.yml',CURRENT_TIMESTAMP,
  'Public publications only. OAB query limit 10000 results; 429 requires at least one minute before retry. No case portfolio, complete movements, Domicílio, filings or official notice access.'
WHERE NOT EXISTS(SELECT 1 FROM judicial_source_installation
  WHERE kind='djen' AND purpose='publications' AND
    (court_code='DJEN' OR base_url='https://comunicaapi.pje.jus.br/' OR base_url='https://comunicaapi.pje.jus.br'))
ON CONFLICT DO NOTHING;
