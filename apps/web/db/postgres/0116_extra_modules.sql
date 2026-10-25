-- Extra modules are sold apart from the plan, one month at a time. `module_price` holds what a month
-- of each costs, edited by platform administrators; a new price applies to checkouts opened after it.
-- The slugs are the navigation's (`extraModuleSlugs` in src/lib/navigation.ts).
CREATE TABLE module_price (
  module TEXT PRIMARY KEY CHECK (module IN ('research','publications','petition-models','dataset-review','honorarios','calc','ads')),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO module_price (module, price_cents) VALUES
  ('research', 4900), ('publications', 4900), ('petition-models', 4900), ('dataset-review', 4900),
  ('honorarios', 4900), ('calc', 4900), ('ads', 4900);

-- Each paid month or administrator grant opens one module for a period. A purchase counts only while
-- the office's plan is paid; a grant counts on its own. A refund or a revocation ends the row early
-- by setting `revoked_at`, so the history of what was open stays.
CREATE TABLE office_module_access (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  module TEXT NOT NULL REFERENCES module_price(module),
  source TEXT NOT NULL CHECK (source IN ('purchase','grant')),
  -- The paid checkout of a purchase; a webhook and a return from the checkout settle the same row.
  checkout_id TEXT UNIQUE REFERENCES billing_checkout(id) ON DELETE CASCADE,
  -- Who granted it; kept when the administrator leaves.
  actor_user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  reason TEXT CHECK (char_length(reason) <= 200),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (ends_at > starts_at),
  CHECK ((source = 'purchase') = (checkout_id IS NOT NULL))
);
CREATE INDEX office_module_access_open ON office_module_access(office_id, module, ends_at) WHERE revoked_at IS NULL;

-- Offices that already exist were using these modules for free while they were in BETA: they keep
-- them for 30 days from this migration, then buy the ones they want.
INSERT INTO office_module_access (id, office_id, module, source, reason, starts_at, ends_at)
SELECT gen_random_uuid()::text, o.id, m.module, 'grant', 'Cortesia da passagem para módulos extras', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + interval '30 days'
FROM office o CROSS JOIN module_price m;
