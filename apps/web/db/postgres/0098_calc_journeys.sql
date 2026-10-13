CREATE TABLE legal_calculation_draft (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id),
  user_id TEXT NOT NULL REFERENCES "user"(id),
  title TEXT NOT NULL,
  kind TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  snapshot JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX legal_calculation_draft_owner ON legal_calculation_draft(office_id,user_id,updated_at DESC);
CREATE TABLE legal_calculation_import (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id),
  user_id TEXT NOT NULL REFERENCES "user"(id),
  kind TEXT NOT NULL,
  filename TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  extraction JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE legal_calculation_review (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id),
  user_id TEXT NOT NULL REFERENCES "user"(id),
  import_id TEXT NOT NULL REFERENCES legal_calculation_import(id),
  accepted JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE legal_calculation_version ADD COLUMN provenance JSONB NOT NULL DEFAULT '[]'::jsonb;
CREATE TABLE legal_calculation_document (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id),
  user_id TEXT NOT NULL REFERENCES "user"(id),
  calculation_id TEXT NOT NULL,
  calculation_version INTEGER NOT NULL,
  operation_key TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  destination JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (office_id,user_id,operation_key),
  FOREIGN KEY (office_id,calculation_id,calculation_version) REFERENCES legal_calculation_version(office_id,calculation_id,version)
);
