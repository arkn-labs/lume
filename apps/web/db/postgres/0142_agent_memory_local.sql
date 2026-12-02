-- Structured, bounded local working memory per person and office.
-- Replaces Mastra's free-form WorkingMemory prompt/store and Honcho's external runtime dependency.
CREATE TABLE agent_memory_entry (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('working_style', 'writing_conventions', 'practice', 'explicit_note')),
  content TEXT NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 400),
  source TEXT NOT NULL DEFAULT 'agent' CHECK (source IN ('agent', 'person', 'onboarding')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX agent_memory_entry_owner
  ON agent_memory_entry(office_id, user_id, category, created_at, id);
