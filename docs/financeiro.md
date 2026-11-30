# Financeiro

O módulo **Financeiro** (`/app/finance`) unifica a gestão financeira do escritório na Signum (incluso no plano padrão) em quatro abas enxutas:

1. **Visão geral** (`/app/finance`) — fluxo de caixa visual dos últimos 6 meses, resultado do mês, projeções de 30/60/90 dias, alertas de atenção imediata e saldos por conta.
2. **Lançamentos** (`/app/finance?view=entries`) — contas a pagar, outras receitas, recorrências e filtro rápido **Custas de casos** (`?view=entries&custas=1`).
3. **Honorários** (`/app/finance?view=honorarios`) — parcelas a receber, recebidas e canceladas de honorários e reembolsos de custas ([docs/honorarios.md](honorarios.md)), com acesso às **Propostas** em `/app/finance/propostas`.
4. **Relatórios** (`/app/finance?view=reports`) — **DRE Gerencial** (regimes de Caixa e Competência) e **Fluxo de Caixa** (diário ou mensal, com bucket inicial `Vencidos`), além da exportação CSV (`/api/finance/export`).

**Contas e categorias** ficam em `/app/finance/contas` (acessível pelo menu `⋯` e pelo bloco de saldos da Visão geral), reunindo cadastro de contas, plano de contas jurídico e transferências entre contas.

---

## Regras de domínio e segurança

- **Isolamento estrito por escritório (`office_id`):** contas, categorias, despesas, receitas, transferências, fluxo de caixa e DRE pertencem exclusivamente ao escritório ativo. Contas do Portal do Cliente e contextos de caso compartilhado (`caseScope`) são recusados.
- **Valores e datas:** inteiros em centavos (`BIGINT`), sem ponto flutuante; datas civis (`YYYY-MM-DD`) com referência de hoje em `America/Sao_Paulo`.
- **Imutabilidade e idempotência:** baixas (`finance_settlement`) nunca são apagadas; correções gravam `finance_settlement_reversal` com motivo obrigatório. Toda mutação exige `idempotencyKey` (8–128 caracteres) verificada em `finance_mutation` na mesma transação.
- **Leituras puras (`READ ONLY`):** nenhuma consulta escreve no banco. O plano de contas jurídico padrão e a `Conta principal` são semeados na migração `0139_honorarios_finance_bridge.sql` e no provisionamento de novos escritórios (`ensureOfficeForUser` em `apps/web/src/lib/offices.ts`).
- **Custas reembolsáveis (adiantamentos fora da DRE):** seguem o ciclo `pending` → `billed` → `reimbursed`, ou `pending` → `written_off` (*Absorvida*, com motivo, passando a compor `case_cost` na DRE). Ao cobrar do cliente (`bill_reimbursement`), cria-se um acordo em Honorários com `origin = 'reimbursement'`, exibido como *"Reembolso de custas"* e sincronizado bidirecionalmente em quitações, estornos e cancelamentos.
- **Ponte com Asaas:** pagamentos confirmados pelo webhook (`apps/web/src/lib/asaas/webhooks.ts`) vinculam o recebimento à `Conta Asaas` e, quando `netValue < value`, registram automaticamente a tarifa em `taxas_bancarias` vinculada a `asaas_payment_id`. Saques para o banco são registrados como transferências entre contas.
- **Proteção de comprovantes no Cofre:** documentos anexados em `finance_entry.receipt_document_id` têm exclusão bloqueada enquanto vinculados; ao excluir um caso sem fusão, os comprovantes vinculados são preservados na Biblioteca.

---

## Integração com o Sig (`k5_finance_*`)

- **Leitura:** `k5_finance_overview`, `k5_finance_list_entries`, `k5_finance_get_entry`, `k5_finance_list_accounts`, `k5_finance_list_categories`, `k5_finance_cashflow`, `k5_finance_dre`.
- **Escrita (efeito `'financial'`):**
  - Alçada (`executorApprovedEffects`): `k5_finance_create_entry`, `k5_finance_settle_entry`, `k5_finance_bill_reimbursement`, `k5_finance_transfer`, `k5_finance_write_off_reimbursement`.
  - Confirmação explícita (`agentConfirmedCapabilities`): `k5_finance_reverse_settlement`, `k5_finance_cancel_entry`.

---

## Persistência, APIs e rotas legadas

- **Migrações:** `apps/web/db/postgres/0138_finance_core.sql` e `0139_honorarios_finance_bridge.sql`.
- **Núcleo:** `apps/web/src/lib/finance/{contracts,defaults,accounts,categories,entries,reimbursements,reports,shared}.ts`.
- **APIs:** `POST /api/finance/[operation]` e `GET /api/finance/export?kind=entries|cashflow|dre`.
- **Redirects legados:** `/app/honorarios` → `/app/finance?view=honorarios` e `/app/honorarios/propostas` → `/app/finance/propostas` (preservando parâmetros de consulta).
- **Exportação do escritório:** todas as tabelas financeiras estão incluídas em `apps/web/src/lib/office-export.ts`.
