-- Credits give way to a usage limit. The office no longer holds a balance it tops up: each paid
-- month of the plan allows US$ 20 of model cost at the provider's list price, an office without a
-- plan gets US$ 5 once to try the Lume, and extra usage bought or granted raises the limit of the
-- window it lands in. The ledger stays, so every charge is still applied once and refunds still
-- reverse; its unit becomes millionths of a US dollar of provider cost (micro-USD).
--
-- Every amount recorded in millicredits is converted at the price of a credit: what a credit could
-- cost the platform (its price less margin, taxes and fee) in dollars. With the settings of 0061 a
-- millicredit is about 11,09 micro-USD.
CREATE TEMP TABLE usage_conversion ON COMMIT DROP AS
  SELECT credit_price_cents * 10.0 * (1 - margin - tax_rate - fee_rate) / usd_brl AS factor FROM credit_settings;

ALTER TABLE credit_settings RENAME TO usage_settings;
ALTER TABLE usage_settings
  ADD COLUMN plan_usage_micro BIGINT NOT NULL DEFAULT 20000000 CHECK (plan_usage_micro > 0),
  ADD COLUMN initial_usage_micro BIGINT NOT NULL DEFAULT 5000000 CHECK (initial_usage_micro >= 0),
  -- A page read by OCR: the 0,1 credit of 0061 at the conversion above, rounded.
  ADD COLUMN ocr_page_micro INTEGER NOT NULL DEFAULT 1100 CHECK (ocr_page_micro >= 0);
-- Margin, taxes, the payment fee and the dollar now price the extra usage sold on the Plano page.
ALTER TABLE usage_settings
  DROP COLUMN credit_price_cents,
  DROP COLUMN plan_monthly_credits,
  DROP COLUMN initial_credits,
  DROP COLUMN ocr_page_millicredits;

-- A converted entry never becomes zero: the ledger refuses empty movements.
UPDATE credit_entry e SET amount = CASE WHEN e.amount > 0 THEN GREATEST(1, ceil(e.amount * c.factor)) ELSE LEAST(-1, -ceil(-e.amount * c.factor)) END
  FROM usage_conversion c;
UPDATE credit_entry e SET balance_after = r.running
  FROM (SELECT id, sum(amount) OVER (PARTITION BY office_id ORDER BY created_at, id) AS running FROM credit_entry) r
  WHERE r.id = e.id;
UPDATE credit_account a SET balance = COALESCE((SELECT sum(amount) FROM credit_entry e WHERE e.office_id = a.office_id), 0), updated_at = CURRENT_TIMESTAMP;

ALTER TABLE ai_usage RENAME COLUMN credits TO charged_usd_micro;
UPDATE ai_usage u SET charged_usd_micro = ceil(u.charged_usd_micro * c.factor) FROM usage_conversion c WHERE u.charged_usd_micro > 0;

-- A package of credits becomes extra usage, in the same unit as the ledger.
ALTER TABLE billing_checkout RENAME COLUMN credits TO extra_usage_micro;
ALTER TABLE billing_checkout_reservation RENAME COLUMN credits TO extra_usage_micro;
ALTER TABLE billing_checkout ALTER COLUMN extra_usage_micro TYPE BIGINT;
ALTER TABLE billing_checkout_reservation ALTER COLUMN extra_usage_micro TYPE BIGINT;
UPDATE billing_checkout b SET extra_usage_micro = ceil(b.extra_usage_micro * 1000 * c.factor) FROM usage_conversion c WHERE b.extra_usage_micro IS NOT NULL;
UPDATE billing_checkout_reservation b SET extra_usage_micro = ceil(b.extra_usage_micro * 1000 * c.factor) FROM usage_conversion c WHERE b.extra_usage_micro IS NOT NULL;

-- Usage is summed per window; the window of a plan month is its checkout's period.
CREATE INDEX credit_entry_office_kind ON credit_entry(office_id, kind, created_at);
CREATE INDEX billing_checkout_paid_period ON billing_checkout(office_id, period_start, period_end) WHERE status = 'PAID' AND period_start IS NOT NULL;

-- Anthropic API list prices read on 2026-10-15: Claude Opus 5.5 at US$ 4 in and 20 out per million
-- tokens, cache reads at 0,20 and five-minute cache writes at 1,25x the input, with no long-context
-- premium across its 1M window. Until now it was priced at the `*` row, half its price.
INSERT INTO ai_model_price (model_id, input_usd_mtok, cached_input_usd_mtok, cache_write_usd_mtok, output_usd_mtok, web_search_usd_call, long_context_tokens, long_input_multiplier, long_output_multiplier) VALUES
  ('claude-opus-5-5', 4.00, 0.20, 5.00, 20.00, 0.01, NULL, 1, 1)
ON CONFLICT (model_id) DO NOTHING;
-- The fallback keeps pricing an unknown model at the most expensive standard rates in use.
UPDATE ai_model_price SET input_usd_mtok = 4.00, cached_input_usd_mtok = 0.40, cache_write_usd_mtok = 5.00, output_usd_mtok = 20.00, updated_at = CURRENT_TIMESTAMP
  WHERE model_id = '*';
