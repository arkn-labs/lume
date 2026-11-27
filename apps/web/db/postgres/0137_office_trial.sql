-- The plan now gates the office: it works while a month is paid (`paid_until`) or during the free
-- trial, and outside both only the plan screen and the office's own data export stay open.
--
-- A new office's trial is its first 14 days, read from `office.created_at`, so it starts with the
-- office, needs no card and happens once. `trial_ends_at` overrides that window only for offices
-- that already existed when the rule arrived: each gets 14 days from now, so nobody is blocked by
-- the change itself. Paid months are untouched. A month paid during the trial starts at the payment,
-- as before, because it also brings the plan's usage limit at once.
ALTER TABLE office_billing ADD COLUMN trial_ends_at TIMESTAMPTZ;

INSERT INTO office_billing (office_id, trial_ends_at)
SELECT id, CURRENT_TIMESTAMP + interval '14 days' FROM office
ON CONFLICT (office_id) DO UPDATE SET trial_ends_at = EXCLUDED.trial_ends_at
WHERE office_billing.trial_ends_at IS NULL;
