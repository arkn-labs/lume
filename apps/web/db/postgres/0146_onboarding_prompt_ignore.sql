-- Tracks whether an already-registered user explicitly chose to permanently ignore
-- the login pop-up reminding them to complete the Justisia onboarding wizard.
ALTER TABLE onboarding_state
  ADD COLUMN IF NOT EXISTS wizard_prompt_ignored_at TIMESTAMPTZ;
