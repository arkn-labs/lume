-- The person's own comments on a document's text, beside the Lume's review points. A comment
-- belongs to the document, not to a version: it follows the text as it is saved. Its decisions
-- (sent to the Lume, resolved) live in artifact_human_review under the comment's item key.
CREATE TABLE artifact_comment (
  id TEXT PRIMARY KEY,
  artifact_id TEXT NOT NULL REFERENCES ai_artifact(id) ON DELETE CASCADE,
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id),
  quote TEXT NOT NULL CHECK (length(quote) BETWEEN 1 AND 500),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX artifact_comment_artifact_idx ON artifact_comment (artifact_id, user_id, created_at);
