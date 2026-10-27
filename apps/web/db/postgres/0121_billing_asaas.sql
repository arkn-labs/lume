-- Platform billing moves to Asaas while keeping the AbacatePay rows as history. New rows name their
-- provider explicitly by default; the old pending sandbox checkouts and subscriptions are closed so
-- they cannot remain actionable after the switch.
ALTER TABLE billing_checkout ADD COLUMN provider TEXT NOT NULL DEFAULT 'abacatepay' CHECK (provider IN ('abacatepay','asaas'));
ALTER TABLE billing_checkout ALTER COLUMN provider SET DEFAULT 'asaas';
ALTER TABLE billing_checkout ADD COLUMN expires_at TIMESTAMPTZ;
ALTER TABLE billing_checkout ADD COLUMN customer_id TEXT;

ALTER TABLE billing_subscription ADD COLUMN provider TEXT NOT NULL DEFAULT 'abacatepay' CHECK (provider IN ('abacatepay','asaas'));
ALTER TABLE billing_subscription ALTER COLUMN provider SET DEFAULT 'asaas';
ALTER TABLE office_billing ADD COLUMN asaas_customer_id TEXT;

UPDATE billing_checkout SET status='EXPIRED' WHERE provider='abacatepay' AND status='PENDING';
UPDATE billing_checkout_reservation SET state='FAILED' WHERE state IN ('PREPARING','CREATING');
UPDATE billing_subscription SET status='CANCELLED' WHERE provider='abacatepay' AND status IN ('PENDING','ACTIVE');
