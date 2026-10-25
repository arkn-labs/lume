-- A month of an extra module is a one-time checkout, like a month of the plan, that opens the module
-- instead of adding to `paid_until`. Its period lives in `office_module_access`, never in the
-- checkout's `period_start`/`period_end`, which mark the plan's usage windows.
ALTER TABLE billing_checkout DROP CONSTRAINT billing_checkout_kind_check;
ALTER TABLE billing_checkout ADD CONSTRAINT billing_checkout_kind_check CHECK (kind IN ('ONE_TIME','SUBSCRIPTION','CREDITS','MODULE'));
ALTER TABLE billing_checkout ADD COLUMN module TEXT REFERENCES module_price(module);
ALTER TABLE billing_checkout ADD CONSTRAINT billing_checkout_module_kind CHECK ((kind = 'MODULE') = (module IS NOT NULL));

ALTER TABLE billing_checkout_reservation DROP CONSTRAINT billing_checkout_reservation_kind_check;
ALTER TABLE billing_checkout_reservation ADD CONSTRAINT billing_checkout_reservation_kind_check CHECK (kind IN ('ONE_TIME','SUBSCRIPTION','CREDITS','MODULE'));
ALTER TABLE billing_checkout_reservation ADD COLUMN module TEXT REFERENCES module_price(module);
ALTER TABLE billing_checkout_reservation ADD CONSTRAINT billing_checkout_reservation_module_kind CHECK ((kind = 'MODULE') = (module IS NOT NULL));
