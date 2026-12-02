-- Multi-step full-page onboarding wizard state and guided checklist v2 tracking.
ALTER TABLE onboarding_state
  ADD COLUMN wizard_step TEXT CHECK (wizard_step IS NULL OR wizard_step IN ('welcome', 'office', 'materials')),
  ADD COLUMN wizard_completed_at TIMESTAMPTZ,
  ADD COLUMN wizard_skipped_at TIMESTAMPTZ,
  ADD COLUMN checklist_version INTEGER NOT NULL DEFAULT 1;

-- Existing accounts created before the onboarding wizard launch are marked skipped so they are
-- never unexpectedly redirected into the new-account setup flow. They can still reopen /app/onboarding
-- from Perfil -> Personalizar Justisia at any time.
INSERT INTO onboarding_state (user_id, office_id, wizard_skipped_at, updated_at)
SELECT m.user_id, m.office_id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM office_member m
ON CONFLICT (user_id, office_id)
DO UPDATE SET wizard_skipped_at = COALESCE(onboarding_state.wizard_skipped_at, CURRENT_TIMESTAMP);
