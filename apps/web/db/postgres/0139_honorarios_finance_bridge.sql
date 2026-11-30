-- Connects existing Honorários agreements and receipts to the Financeiro accounts and chart
-- of accounts, and deterministically seeds defaults for every existing office.

ALTER TABLE honorario_agreement
  ADD COLUMN origin TEXT NOT NULL DEFAULT 'fee' CHECK (origin IN ('fee', 'reimbursement')),
  ADD COLUMN category_id TEXT,
  ADD CONSTRAINT honorario_agreement_category_fk
    FOREIGN KEY (office_id, category_id) REFERENCES finance_category(office_id, id);

ALTER TABLE honorario_receipt
  ADD COLUMN account_id TEXT,
  ADD CONSTRAINT honorario_receipt_account_fk
    FOREIGN KEY (office_id, account_id) REFERENCES finance_account(office_id, id);

CREATE INDEX honorario_receipt_office_date_idx ON honorario_receipt(office_id, received_on);
CREATE INDEX honorario_receipt_account_date_idx ON honorario_receipt(office_id, account_id, received_on) WHERE account_id IS NOT NULL;

-- Default main account for every existing office that has no default account yet.
INSERT INTO finance_account (id, office_id, name, kind, institution, initial_balance_cents, initial_balance_on, is_default, system_code)
SELECT
  'fin-acc-' || substr(md5(o.id || ':main'), 1, 24),
  o.id,
  'Conta principal',
  'checking',
  '',
  0,
  (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date,
  TRUE,
  'main'
FROM office o
WHERE NOT EXISTS (
  SELECT 1 FROM finance_account a WHERE a.office_id = o.id AND a.archived_at IS NULL AND (a.system_code = 'main' OR a.is_default = TRUE)
)
ON CONFLICT DO NOTHING;

-- Asaas account for every office with an active Asaas connection.
INSERT INTO finance_account (id, office_id, name, kind, institution, initial_balance_cents, initial_balance_on, is_default, system_code)
SELECT
  'fin-acc-' || substr(md5(c.office_id || ':asaas'), 1, 24),
  c.office_id,
  'Conta Asaas',
  'asaas',
  'Asaas',
  0,
  (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date,
  FALSE,
  'asaas'
FROM asaas_connection c
WHERE NOT EXISTS (
  SELECT 1 FROM finance_account a WHERE a.office_id = c.office_id AND a.system_code = 'asaas' AND a.archived_at IS NULL
)
ON CONFLICT DO NOTHING;

-- Standard legal chart of accounts for every existing office.
INSERT INTO finance_category (id, office_id, name, kind, dre_group, system_code, sort_order)
SELECT
  'fin-cat-' || substr(md5(o.id || ':' || v.code), 1, 24),
  o.id,
  v.name,
  v.kind,
  v.dre_group,
  v.code,
  v.sort_order
FROM office o
CROSS JOIN (
  VALUES
    ('honorarios_contratuais', 'Honorários contratuais', 'income', 'fee_income', 10),
    ('honorarios_exito', 'Honorários de êxito', 'income', 'fee_income', 20),
    ('honorarios_sucumbencia', 'Honorários sucumbenciais', 'income', 'fee_income', 30),
    ('consultoria_pareceres', 'Consultoria e pareceres', 'income', 'fee_income', 40),
    ('outras_receitas', 'Outras receitas', 'income', 'other_income', 50),
    ('custas_processuais', 'Custas processuais e taxas', 'expense', 'case_cost', 110),
    ('diligencias_correspondentes', 'Diligências e correspondentes', 'expense', 'case_cost', 120),
    ('peritos_laudos', 'Peritos e laudos', 'expense', 'case_cost', 130),
    ('impostos_guias', 'Impostos e guias (DAS, DARF, ISS)', 'expense', 'tax_and_fees', 140),
    ('taxas_bancarias', 'Taxas bancárias e meios de pagamento', 'expense', 'tax_and_fees', 150),
    ('repasses_parceiros', 'Repasses a parceiros e associados', 'expense', 'partner_payout', 160),
    ('pro_labore', 'Pró-labore dos sócios', 'expense', 'operating_expense', 170),
    ('pessoal_folha', 'Pessoal, estagiários e encargos', 'expense', 'operating_expense', 180),
    ('aluguel_infraestrutura', 'Aluguel, condomínio e energia', 'expense', 'operating_expense', 190),
    ('softwares_tecnologia', 'Softwares, sistemas e assinatura', 'expense', 'operating_expense', 200),
    ('contabilidade_servicos', 'Contabilidade e serviços terceirizados', 'expense', 'operating_expense', 210),
    ('oab_conselhos', 'Anuidade OAB e conselhos', 'expense', 'operating_expense', 220),
    ('marketing_captacao', 'Marketing e captação', 'expense', 'operating_expense', 230),
    ('viagens_deslocamento', 'Deslocamento e viagens', 'expense', 'operating_expense', 240),
    ('outras_despesas', 'Outras despesas operacionais', 'expense', 'operating_expense', 250),
    ('distribuicao_lucros', 'Distribuição de lucros', 'expense', 'owner_draw', 260)
) AS v(code, name, kind, dre_group, sort_order)
ON CONFLICT DO NOTHING;
