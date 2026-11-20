-- Legacy delegations have no reliable execution receipt. Keep them in Manual
-- and do not start them again automatically, even if their chat is empty.
ALTER TABLE agenda_delegation
  ADD COLUMN permission_mode TEXT NOT NULL DEFAULT 'manual' CHECK (permission_mode IN ('manual', 'complete')),
  ADD COLUMN initial_turn TEXT NOT NULL DEFAULT 'legacy' CHECK (initial_turn IN ('legacy', 'ready', 'started'));

CREATE INDEX agenda_delegation_conversation_idx ON agenda_delegation(conversation_id);
