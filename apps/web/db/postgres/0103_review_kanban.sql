ALTER TABLE artifact_human_review DROP CONSTRAINT artifact_human_review_decision_check;
ALTER TABLE artifact_human_review ADD CONSTRAINT artifact_human_review_decision_check
  CHECK (decision IN ('pending', 'in_review', 'confirmed', 'needs_adjustment'));
