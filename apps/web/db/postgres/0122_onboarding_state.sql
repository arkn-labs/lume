-- Where the person stands in the first-steps guidance: the tour's last step (or that they left or
-- finished it) and the checklist on Início. It lives on the server so a choice made in one browser
-- holds in every other one; the tour used to keep it only in localStorage.
CREATE TABLE onboarding_state (
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  tour_step TEXT CHECK (tour_step IS NULL OR length(tour_step) BETWEEN 1 AND 40),
  checklist_skipped TEXT NOT NULL DEFAULT '[]',
  checklist_dismissed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, office_id)
);

-- The checklist asks whether the person already sent the Lume a request about a case or a document.
CREATE INDEX content_submission_user ON content_submission(user_id, created_at DESC);
