CREATE TABLE petition_model (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX petition_model_owner ON petition_model(office_id,user_id);

CREATE TABLE petition_model_version (
  model_id TEXT NOT NULL REFERENCES petition_model(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
  area TEXT NOT NULL CHECK (area IN ('general','civil','consumer','family','labor','social_security')),
  category TEXT NOT NULL CHECK (category IN ('initial','defense','appeal','statement','request')),
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 100000),
  content_policy JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(model_id,version)
);

CREATE TABLE petition_model_instance (
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  model_kind TEXT NOT NULL CHECK (model_kind IN ('base','own')),
  model_id TEXT NOT NULL,
  model_version INTEGER NOT NULL CHECK (model_version > 0),
  artifact_id TEXT REFERENCES ai_artifact(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(office_id,user_id,request_key)
);
