-- Core financial tables for law offices: accounts, legal chart of accounts, recurrences,
-- entries (expenses, case costs, other income), settlements, reversals, transfers and idempotency.

CREATE TABLE finance_account (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  kind TEXT NOT NULL CHECK (kind IN ('checking', 'cash', 'asaas', 'investment', 'other')),
  institution TEXT NOT NULL DEFAULT '' CHECK (length(institution) <= 120),
  initial_balance_cents BIGINT NOT NULL DEFAULT 0 CHECK (initial_balance_cents BETWEEN -99999999999 AND 99999999999),
  initial_balance_on DATE NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  system_code TEXT CHECK (system_code IS NULL OR length(system_code) BETWEEN 2 AND 40),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  archived_at TIMESTAMPTZ,
  created_by TEXT REFERENCES "user"(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (office_id, id)
);
CREATE UNIQUE INDEX finance_account_default_idx ON finance_account(office_id) WHERE is_default = TRUE AND archived_at IS NULL;
CREATE UNIQUE INDEX finance_account_system_idx ON finance_account(office_id, system_code) WHERE system_code IS NOT NULL AND archived_at IS NULL;
CREATE INDEX finance_account_office_idx ON finance_account(office_id, archived_at, name);

CREATE TABLE finance_category (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 100),
  kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
  dre_group TEXT NOT NULL CHECK (dre_group IN (
    'fee_income', 'other_income',
    'tax_and_fees', 'case_cost', 'partner_payout', 'operating_expense', 'owner_draw'
  )),
  system_code TEXT CHECK (system_code IS NULL OR length(system_code) BETWEEN 2 AND 60),
  sort_order INTEGER NOT NULL DEFAULT 100,
  archived_at TIMESTAMPTZ,
  created_by TEXT REFERENCES "user"(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (office_id, id),
  CHECK (
    (kind = 'income' AND dre_group IN ('fee_income', 'other_income'))
    OR (kind = 'expense' AND dre_group IN ('tax_and_fees', 'case_cost', 'partner_payout', 'operating_expense', 'owner_draw'))
  )
);
CREATE UNIQUE INDEX finance_category_system_idx ON finance_category(office_id, system_code) WHERE system_code IS NOT NULL;
CREATE UNIQUE INDEX finance_category_name_active_idx ON finance_category(office_id, kind, lower(trim(name))) WHERE archived_at IS NULL;
CREATE INDEX finance_category_office_idx ON finance_category(office_id, kind, sort_order, name);

CREATE TABLE finance_recurrence (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id),
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 2 AND 180),
  counterparty TEXT NOT NULL DEFAULT '' CHECK (length(counterparty) <= 160),
  category_id TEXT NOT NULL,
  account_id TEXT,
  client_id TEXT,
  case_id TEXT,
  amount_cents BIGINT NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999),
  frequency TEXT NOT NULL CHECK (frequency IN ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly')),
  anchor_day INTEGER NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),
  starts_on DATE NOT NULL,
  ends_on DATE,
  total_occurrences INTEGER CHECK (total_occurrences IS NULL OR total_occurrences >= 2),
  generated_count INTEGER NOT NULL DEFAULT 0 CHECK (generated_count >= 0),
  next_due_on DATE,
  reimbursable BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 4000),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT NOT NULL REFERENCES "user"(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (office_id, id),
  FOREIGN KEY (office_id, category_id) REFERENCES finance_category(office_id, id),
  FOREIGN KEY (office_id, account_id) REFERENCES finance_account(office_id, id),
  FOREIGN KEY (office_id, client_id) REFERENCES crm_client(office_id, id),
  FOREIGN KEY (office_id, case_id) REFERENCES vault_case(office_id, id),
  CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CHECK (NOT reimbursable OR (kind = 'expense' AND (client_id IS NOT NULL OR case_id IS NOT NULL)))
);
CREATE INDEX finance_recurrence_office_idx ON finance_recurrence(office_id, active, starts_on);

CREATE TABLE finance_entry (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id),
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 2 AND 180),
  counterparty TEXT NOT NULL DEFAULT '' CHECK (length(counterparty) <= 160),
  category_id TEXT NOT NULL,
  account_id TEXT,
  client_id TEXT,
  case_id TEXT,
  recurrence_id TEXT,
  occurrence_number INTEGER CHECK (occurrence_number IS NULL OR occurrence_number >= 1),
  due_on DATE NOT NULL,
  competence_on DATE NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999),
  reimbursable BOOLEAN NOT NULL DEFAULT FALSE,
  reimbursement_status TEXT NOT NULL DEFAULT 'none' CHECK (reimbursement_status IN ('none', 'pending', 'billed', 'reimbursed', 'written_off')),
  reimbursement_agreement_id TEXT,
  written_off_at TIMESTAMPTZ,
  written_off_by TEXT REFERENCES "user"(id),
  write_off_reason TEXT,
  receipt_document_id TEXT,
  asaas_payment_id TEXT,
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 4000),
  created_by TEXT REFERENCES "user"(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at TIMESTAMPTZ,
  cancelled_by TEXT REFERENCES "user"(id),
  cancel_reason TEXT,
  UNIQUE (office_id, id),
  FOREIGN KEY (office_id, category_id) REFERENCES finance_category(office_id, id),
  FOREIGN KEY (office_id, account_id) REFERENCES finance_account(office_id, id),
  FOREIGN KEY (office_id, client_id) REFERENCES crm_client(office_id, id),
  FOREIGN KEY (office_id, case_id) REFERENCES vault_case(office_id, id),
  FOREIGN KEY (office_id, recurrence_id) REFERENCES finance_recurrence(office_id, id),
  FOREIGN KEY (office_id, reimbursement_agreement_id) REFERENCES honorario_agreement(office_id, id),
  FOREIGN KEY (office_id, receipt_document_id) REFERENCES vault_document(office_id, id),
  FOREIGN KEY (office_id, asaas_payment_id) REFERENCES asaas_payment(office_id, id),
  CHECK ((recurrence_id IS NULL) = (occurrence_number IS NULL)),
  CHECK (
    (NOT reimbursable AND reimbursement_status = 'none' AND reimbursement_agreement_id IS NULL
      AND written_off_at IS NULL AND written_off_by IS NULL AND write_off_reason IS NULL)
    OR (reimbursable AND kind = 'expense' AND (client_id IS NOT NULL OR case_id IS NOT NULL) AND (
      (reimbursement_status = 'pending' AND reimbursement_agreement_id IS NULL
        AND written_off_at IS NULL AND written_off_by IS NULL AND write_off_reason IS NULL)
      OR (reimbursement_status IN ('billed', 'reimbursed') AND reimbursement_agreement_id IS NOT NULL
        AND written_off_at IS NULL AND written_off_by IS NULL AND write_off_reason IS NULL)
      OR (reimbursement_status = 'written_off' AND reimbursement_agreement_id IS NULL
        AND written_off_at IS NOT NULL AND written_off_by IS NOT NULL AND write_off_reason IS NOT NULL
        AND length(trim(write_off_reason)) BETWEEN 3 AND 1000)
    ))
  ),
  CHECK ((cancelled_at IS NULL AND cancelled_by IS NULL AND cancel_reason IS NULL)
    OR (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND cancel_reason IS NOT NULL AND length(trim(cancel_reason)) BETWEEN 3 AND 1000))
);
CREATE UNIQUE INDEX finance_entry_recurrence_occ_idx ON finance_entry(office_id, recurrence_id, occurrence_number) WHERE recurrence_id IS NOT NULL;
CREATE UNIQUE INDEX finance_entry_asaas_fee_idx ON finance_entry(office_id, asaas_payment_id) WHERE asaas_payment_id IS NOT NULL;
CREATE INDEX finance_entry_due_idx ON finance_entry(office_id, kind, due_on, id);
CREATE INDEX finance_entry_competence_idx ON finance_entry(office_id, competence_on, category_id) WHERE cancelled_at IS NULL;
CREATE INDEX finance_entry_case_idx ON finance_entry(office_id, case_id) WHERE case_id IS NOT NULL;
CREATE INDEX finance_entry_client_idx ON finance_entry(office_id, client_id) WHERE client_id IS NOT NULL;
CREATE INDEX finance_entry_reimbursable_idx ON finance_entry(office_id, reimbursement_status, due_on) WHERE reimbursable = TRUE AND cancelled_at IS NULL;
CREATE INDEX finance_entry_reimb_agreement_idx ON finance_entry(office_id, reimbursement_agreement_id) WHERE reimbursement_agreement_id IS NOT NULL;
CREATE INDEX finance_entry_receipt_doc_idx ON finance_entry(office_id, receipt_document_id) WHERE receipt_document_id IS NOT NULL AND cancelled_at IS NULL;

CREATE TABLE finance_settlement (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id),
  entry_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999),
  settled_on DATE NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('pix', 'transfer', 'boleto', 'card', 'cash', 'debit', 'other')),
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 2000),
  created_by TEXT REFERENCES "user"(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (office_id, id),
  FOREIGN KEY (office_id, entry_id) REFERENCES finance_entry(office_id, id),
  FOREIGN KEY (office_id, account_id) REFERENCES finance_account(office_id, id)
);
CREATE INDEX finance_settlement_entry_idx ON finance_settlement(office_id, entry_id);
CREATE INDEX finance_settlement_account_date_idx ON finance_settlement(office_id, account_id, settled_on);
CREATE INDEX finance_settlement_date_idx ON finance_settlement(office_id, settled_on);

CREATE TABLE finance_settlement_reversal (
  office_id TEXT NOT NULL REFERENCES office(id),
  settlement_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 3 AND 1000),
  created_by TEXT NOT NULL REFERENCES "user"(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (office_id, settlement_id),
  FOREIGN KEY (office_id, settlement_id) REFERENCES finance_settlement(office_id, id)
);

CREATE TABLE finance_transfer (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id),
  from_account_id TEXT NOT NULL,
  to_account_id TEXT NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999),
  transferred_on DATE NOT NULL,
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
  created_by TEXT NOT NULL REFERENCES "user"(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at TIMESTAMPTZ,
  cancelled_by TEXT REFERENCES "user"(id),
  cancel_reason TEXT,
  UNIQUE (office_id, id),
  FOREIGN KEY (office_id, from_account_id) REFERENCES finance_account(office_id, id),
  FOREIGN KEY (office_id, to_account_id) REFERENCES finance_account(office_id, id),
  CHECK (from_account_id <> to_account_id),
  CHECK ((cancelled_at IS NULL AND cancelled_by IS NULL AND cancel_reason IS NULL)
    OR (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND cancel_reason IS NOT NULL AND length(trim(cancel_reason)) BETWEEN 3 AND 1000))
);
CREATE INDEX finance_transfer_date_idx ON finance_transfer(office_id, transferred_on) WHERE cancelled_at IS NULL;

CREATE TABLE finance_mutation (
  office_id TEXT NOT NULL REFERENCES office(id),
  user_id TEXT NOT NULL REFERENCES "user"(id),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  operation TEXT NOT NULL CHECK (operation IN (
    'create_account', 'update_account', 'archive_account',
    'create_category', 'update_category', 'archive_category',
    'create_entry', 'update_entry', 'settle_entry', 'reverse_settlement', 'cancel_entry',
    'create_recurrence', 'update_recurrence', 'cancel_recurrence', 'extend_recurrence',
    'bill_reimbursement', 'write_off_reimbursement',
    'create_transfer', 'cancel_transfer'
  )),
  input_hash TEXT NOT NULL,
  response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (office_id, user_id, idempotency_key)
);
