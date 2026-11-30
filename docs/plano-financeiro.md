# Plano técnico — Módulo Financeiro da Signum

Data: 30/11/2026 (revisado após auditoria técnica contra o código-fonte).  
Escopo aprovado: unificação do módulo **Financeiro** (`/app/finance`) na barra lateral principal (incluso no plano padrão, com remoção limpa de `honorarios` dos módulos extras), estrutura enxuta de **4 abas** (`Visão geral`, `Lançamentos`, `Honorários`, `Relatórios`), entrega da **Fase 1 completa** (Contas/Caixas, Plano de Contas jurídico, Contas a Pagar e Outras Receitas com recorrência, Custas Reembolsáveis de Caso, Fluxo de Caixa Realizado/Previsto e DRE Gerencial) e **integração completa com o Sig** (`k5_finance_*`), deixando a base pronta para as Fases 2 e 3.

---

## 1. Situação atual e objetivo

Hoje a Signum possui um núcleo sólido de **Contas a Receber de Honorários** em `/app/honorarios` ([docs/honorarios.md](honorarios.md)):

- Contratos de honorários, parcelamento (até 120 parcelas), recebimentos parciais/integrais, estornos com motivo, cancelamento e idempotência (`0037_honorarios.sql`, `0038_honorarios_indexes.sql`).
- Propostas de honorários com tabelas OAB-PE/RS 2026, versionamento, cálculo de êxito e conversão em parcelas (`0071_calc_and_fee_pricing.sql`, `0072_fee_quotes.sql`).
- Cobrança manual com PIX/boleto/PDF e lembretes (`0048_honorario_charges.sql`) e emissão + baixa automática pelo Asaas do escritório (`0071_asaas_connection.sql`, `0072_asaas_charges.sql`, `0073_asaas_webhooks.sql`).
- Capabilities do Sig (`k5_honorarios_*`), trilha de auditoria (`office-audit`) e exportação do escritório (`office-export.ts`).

O que entra com o **Módulo Financeiro**:

1. **Contas financeiras e saldos reais** (conta corrente PJ, caixa físico, conta Asaas, investimentos/outros — sem cartão de crédito nesta fase) com transferências entre contas.
2. **Plano de contas jurídico** pré-configurado por escritório (semear em migração + provisionamento, nunca em leitura).
3. **Contas a pagar, outras receitas e recorrências** com dia âncora (`anchor_day` 1–31), sem teto artificial de 120 ocorrências, edição para ocorrências futuras e comprovantes protegidos no Cofre.
4. **Custas e despesas de casos** com tratamento contábil correto: custas reembolsáveis funcionam como **adiantamento fora do resultado da DRE**, com status `pending`, `billed`, `reimbursed` e `written_off` ("Absorvida", com motivo), e conversão direta em cobrança de reembolso para o cliente (manual, Portal do Cliente ou Asaas, rotulada como `"Reembolso de custas"`).
5. **Tarifas do Asaas** capturadas via `netValue` no webhook como despesa automática em `taxas_bancarias`, garantindo que o saldo da Conta Asaas bata com o extrato real.
6. **Visão geral visual-first, Fluxo de Caixa (realizado vs. previsto, com bucket de Vencidos) e DRE Gerencial** (separando Pró-labore de Distribuição de Lucros) + exportação CSV.
7. **Integração completa com o Sig (`k5_finance_*`)**, com governança de aprovações (`executorApprovedEffects` e `agentConfirmedCapabilities`), status no chat e trilha de auditoria.

---

## 2. Princípios de domínio, segurança e arquitetura

- **Valores monetários:** inteiros em centavos (`BIGINT`, entre `1` e `99.999.999.999` por lançamento; saldo inicial de conta pode ser negativo, zero ou positivo). Zero aritmética de ponto flutuante.
- **Datas civis:** `DATE` (`YYYY-MM-DD`) com referência de "hoje" em `America/Sao_Paulo`.
- **Caixa vs. Competência:**
  - `due_on`: vencimento (base da projeção de caixa e atraso).
  - `competence_on`: competência gerencial (padrão = `due_on`; usada na DRE por competência). Em Honorários, parcelas usam `due_on` como competência (e acordos de êxito, a data do recebimento quando pagos).
  - `settled_on` / `received_on`: data efetiva de entrada/saída de dinheiro (usada no Fluxo de Caixa Realizado, saldo de contas e DRE por caixa).
- **Imutabilidade contábil:** baixas (`finance_settlement`) nunca são deletadas; correções gravam `finance_settlement_reversal` com motivo, autor e timestamp. Lançamentos com baixa líquida não podem ser cancelados antes de estornar as baixas.
- **Isolamento estrito por escritório (`office_id`):**
  - Toda operação valida sessão via `requireWorkspace()` / `apiWorkspace()`, recusa contas do Portal do Cliente e recusa o contexto de caso compartilhado (`context.caseScope`).
  - O Financeiro pertence **exclusivamente ao escritório ativo** (`office_id`): contas, categorias, despesas, transferências, fluxo de caixa e DRE nunca são visíveis a associados de outros escritórios.
  - Em `finance_entry`, `case_id` aceita apenas casos próprios do escritório (`FOREIGN KEY (office_id, case_id) REFERENCES vault_case(office_id, id)`). Honorários continuam aceitando casos compartilhados na aba **Honorários** (`canManage = a.office_id = ? AND a.created_by = ?`), mas o Fluxo de Caixa e a DRE somam exclusivamente `a.office_id = context.officeId`.
- **Leituras puras (`READ ONLY`):** nenhuma operação `read` escreve no banco (sem seed preguiçoso nem materialização de recorrência durante leitura).
- **Idempotência transacional:** toda mutação financeira exige `idempotencyKey` (8–128 chars), gravada com `input_hash` em `finance_mutation` na mesma transação sob lock `FOR UPDATE`.
- **Proteção de comprovantes e casos ([vault-service.ts](../apps/web/src/lib/application/vault-service.ts)):**
  - Ao anexar `receipt_document_id`, validar `deleted_at IS NULL` e `lume_vault_visible(id, userId)`.
  - Em `deleteCase` **sem** `targetCaseId`: nunca apagar lançamentos financeiros; documentos do caso referenciados em `finance_entry.receipt_document_id` são automaticamente preservados na Biblioteca (`scope = 'library', case_id = NULL, folder_id = NULL`) antes de excluir os demais arquivos do caso.
  - Em `deleteCase` **com** `targetCaseId` (fusão de casos): repontar `finance_entry.case_id` e `finance_recurrence.case_id` para `targetCaseId`.
  - Em `deleteDocument`: bloquear exclusão de documento atualmente referenciado em `finance_entry.receipt_document_id` ativo (exigindo desvincular antes).

---

## 3. Navegação, rotas e remoção limpa de `honorarios` dos módulos extras

Não há clientes em produção que tenham pago pelo módulo extra `honorarios`. A remoção segue caminho único, sem duplicidade:

### 3.1. Navegação principal e 4 abas limpas
- Em [apps/web/src/lib/navigation.ts](../apps/web/src/lib/navigation.ts):
  - Adicionar `{ slug: "finance", label: "Financeiro", short: "Financeiro" }` (sem `beta`, sem `extra`).
  - Remover `{ slug: "honorarios", ... }` de `appNavigation` (tirando-o automaticamente de `extraModuleSlugs`, `Experimental`, `workspace-menu.tsx`, `shell/modules.ts`, venda em `Plano` e landing).
  - Exportar `historicalModuleLabels: Record<string, string> = { honorarios: 'Honorários' }` para que registros históricos em `billing_checkout` e `office_module_access` continuem mostrando `"Módulo Honorários"` em [billing-panel.tsx](../apps/web/src/components/billing-panel.tsx) e na administração (evitando `"Módulo undefined"`).
  - Definir `financeSections` (4 abas enxutas):
    1. `overview` — **Visão geral** (`/app/finance`)
    2. `entries` — **Lançamentos** (`/app/finance?view=entries`, com filtro rápido **"Custas de casos"** `?view=entries&custas=1`)
    3. `honorarios` — **Honorários** (`/app/finance?view=honorarios`, com acesso direto a **Propostas** em `/app/finance/propostas` e no menu **Novo**)
    4. `reports` — **Relatórios** (`/app/finance?view=reports` — DRE Gerencial + Fluxo de Caixa + CSV)
  - **Contas e categorias** fica em `/app/finance/contas` (acessível pelo cabeçalho `⋯` e pelo bloco de saldos da Visão geral).
- Em [apps/web/src/lib/billing/modules.ts](../apps/web/src/lib/billing/modules.ts):
  - Remover `honorarios` de `capabilityModules` e `apiPrefixes`; usar `historicalModuleLabels` como fallback em `moduleLabel`.
- Em [apps/web/src/components/shell/sidebar-items.ts](../apps/web/src/components/shell/sidebar-items.ts):
  - Expandir `SidebarLink['id']` para incluir `'finance'` e adicionar `{ id: 'finance', label: 'Financeiro', href: '/app/finance', icon: WalletIcon, sections: ['finance'] }` na barra lateral principal, logo após `Escritório`.
- Em [apps/web/src/components/shell/places.ts](../apps/web/src/components/shell/places.ts):
  - Tratar `section === 'finance'` como módulo unificado (mesma aba `finance` no canvas para todas as visões, propostas e contas).
  - Diferenciar o rótulo do item de admin `/app/admin/finance` na busca (`Administração · Financeiro`) para não colidir com o módulo `Financeiro` do escritório.
- Arquivos dependentes de `ExtraModule = 'honorarios'` a atualizar explicitamente:
  - [vault-case-view.tsx](../apps/web/src/components/vault-case-view.tsx) (remover `useModuleOpen('honorarios')` — Honorários/Financeiro sempre aberto no plano padrão).
  - `src/lib/onboarding.ts`, `src/components/admin/module-access.tsx`, `src/components/billing-panel.tsx`, `src/app/page.tsx` (se listar módulos extras).
  - Testes: `tests/extra-modules.test.ts`, `tests/sidebar-items.test.ts`, `tests/billing.test.ts`, `tests/honorarios.test.ts`, `tests/honorario-charges.test.ts`, `tests/agent-module-access.test.ts`, `tests/canvas-tabs.test.ts`, `tests/case-page.test.ts`, `tests/office-routes.test.ts`.

### 3.2. Redirecionamentos legados
- Em [apps/web/src/lib/office-routes.ts](../apps/web/src/lib/office-routes.ts):
  - Criar `FINANCE_PATH = '/app/finance'`, `financeHref(view, params)` e `legacyHonorariosHref(href)`:
    - `/app/honorarios` → `/app/finance?view=honorarios` (preservando `tab`, `clientId`, `caseId`, `agreementId`, `novo`).
    - `/app/honorarios/propostas` → `/app/finance/propostas` (preservando query params).
  - Atualizar `currentHref(href)` para aplicar `legacyAgendaHref(href) ?? legacyHonorariosHref(href) ?? href`.
- `/app/honorarios/page.tsx` e `/app/honorarios/propostas/page.tsx` redirecionam no servidor via `redirect(legacyHonorariosHref(...))`.
- Em [apps/web/src/lib/canvas-protocol.ts](../apps/web/src/lib/canvas-protocol.ts):
  - Adicionar `financeiro`, `lancamentos`, `custas`, `dre` e atualizar `honorarios` (`/app/finance?view=honorarios`) e `propostas` (`/app/finance/propostas`).

---

## 4. Modelo de dados PostgreSQL

Última migração existente: `0136_sign_vault_archive.sql`. Todas as novas tabelas têm `office_id TEXT NOT NULL REFERENCES office(id)` (compatibilidade automática com [office-deletion.ts](../apps/web/src/lib/office-deletion.ts)) e entram na lista explícita de [office-export.ts](../apps/web/src/lib/office-export.ts).

### 4.1. Migração `0137_finance_core.sql`

- **`finance_account`:**
  - `kind IN ('checking', 'cash', 'asaas', 'investment', 'other')` (cartão de crédito cortado da Fase 1).
  - `initial_balance_cents BIGINT NOT NULL DEFAULT 0`, `initial_balance_on DATE NOT NULL`.
  - `is_default BOOLEAN NOT NULL DEFAULT FALSE`, `system_code TEXT`, `version BIGINT NOT NULL DEFAULT 1`, `archived_at TIMESTAMPTZ`.
  - `created_by TEXT REFERENCES "user"(id)` (nullable para suportar seed em migração e criação idempotente pelo webhook Asaas sem exigir sessão).
  - Índice parcial `finance_account_default_idx` (`WHERE is_default = TRUE AND archived_at IS NULL`) e `finance_account_system_idx` (`UNIQUE(office_id, system_code) WHERE system_code IS NOT NULL AND archived_at IS NULL`).
- **`finance_category`:**
  - `kind IN ('income', 'expense')`.
  - `dre_group IN ('fee_income', 'other_income', 'tax_and_fees', 'case_cost', 'partner_payout', 'operating_expense', 'owner_draw')` (`reimbursement_income` removida da DRE — reembolsos ficam fora do resultado!).
  - `system_code`, `sort_order`, `archived_at`, `created_by` (nullable para seed em migração).
- **`finance_recurrence`:**
  - `kind IN ('expense', 'income')`, `frequency IN ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly')`.
  - `anchor_day INTEGER NOT NULL CHECK (anchor_day BETWEEN 1 AND 31)` (preserva dia 29/30/31 ajustando para o último dia válido de meses curtos sem deslizar para o mês seguinte).
  - `starts_on DATE`, `ends_on DATE`, `total_occurrences INTEGER CHECK (total_occurrences IS NULL OR total_occurrences >= 2)` (sem teto artificial de 120).
  - `generated_count INTEGER NOT NULL DEFAULT 0`, `next_due_on DATE`, `active BOOLEAN NOT NULL DEFAULT TRUE`.
  - `reimbursable BOOLEAN NOT NULL DEFAULT FALSE` (com CHECK garantindo `kind = 'expense' AND (client_id IS NOT NULL OR case_id IS NOT NULL)`).
- **`finance_entry`:**
  - `kind IN ('expense', 'income')`, `description`, `counterparty`, `category_id`, `account_id`, `client_id`, `case_id`, `recurrence_id`, `occurrence_number INTEGER CHECK (occurrence_number IS NULL OR occurrence_number >= 1)`.
  - `due_on DATE`, `competence_on DATE`, `amount_cents BIGINT`.
  - **Custas reembolsáveis (adiantamento):**
    - `reimbursable BOOLEAN NOT NULL DEFAULT FALSE`
    - `reimbursement_status TEXT NOT NULL DEFAULT 'none' CHECK (reimbursement_status IN ('none', 'pending', 'billed', 'reimbursed', 'written_off'))`
    - `reimbursement_agreement_id TEXT` → FK `(office_id, reimbursement_agreement_id) REFERENCES honorario_agreement(office_id, id)`
    - `write_off_reason TEXT`, `written_off_at TIMESTAMPTZ`, `written_off_by TEXT REFERENCES "user"(id)`
    - CHECK garantindo consistência entre `reimbursable`, `reimbursement_status`, `reimbursement_agreement_id` e campos `write_off_*`.
  - `receipt_document_id TEXT` → FK `(office_id, receipt_document_id) REFERENCES vault_document(office_id, id)`.
  - `asaas_payment_id TEXT` → FK opcional `(office_id, asaas_payment_id) REFERENCES asaas_payment(office_id, id)` (para vincular tarifas automáticas do Asaas com unicidade `UNIQUE (office_id, asaas_payment_id) WHERE asaas_payment_id IS NOT NULL`).
  - `cancelled_at`, `cancelled_by`, `cancel_reason`.
- **`finance_settlement` & `finance_settlement_reversal`:**
  - Baixas parciais ou integrais em uma `account_id` ativa, `settled_on` (não futura e `>= account.initial_balance_on`), `method IN ('pix', 'transfer', 'boleto', 'card', 'cash', 'debit', 'other')`.
  - Estorno imutável com motivo obrigatório (3–1000 chars).
- **`finance_transfer`:**
  - Transferência entre duas contas distintas do mesmo escritório (`from_account_id <> to_account_id`), neutra na DRE, cancelável com motivo (correção = cancelar e lançar nova).
- **`finance_mutation`:**
  - Idempotência para todas as operações: `create_account`, `update_account`, `archive_account`, `create_category`, `update_category`, `archive_category`, `create_entry`, `update_entry`, `settle_entry`, `reverse_settlement`, `cancel_entry`, `create_recurrence`, `update_recurrence`, `cancel_recurrence`, `extend_recurrence`, `bill_reimbursement`, `write_off_reimbursement`, `create_transfer`, `cancel_transfer`.

### 4.2. Migração `0138_honorarios_finance_bridge.sql`

1. Em `honorario_agreement`: adiciona `origin TEXT NOT NULL DEFAULT 'fee' CHECK (origin IN ('fee', 'reimbursement'))` e `category_id TEXT` com FK `(office_id, category_id) REFERENCES finance_category(office_id, id)`.
2. Em `honorario_receipt`: adiciona `account_id TEXT` com FK `(office_id, account_id) REFERENCES finance_account(office_id, id)` + índices em `(office_id, received_on)` e `(office_id, account_id, received_on)`.
3. **Seed determinístico na própria migração para todos os escritórios existentes:**
   - Cria a `Conta principal` (`system_code = 'main'`, `is_default = TRUE`, `initial_balance_on = CURRENT_DATE`) para cada `office` que ainda não tiver conta.
   - Cria a `Conta Asaas` (`system_code = 'asaas'`, `kind = 'asaas'`) para cada escritório que já possua `asaas_connection` ativa.
   - Semeia todas as categorias padrão do Plano de Contas jurídico para cada `office` (`ON CONFLICT DO NOTHING`).
4. **Provisionamento de novos escritórios ([offices.ts](../apps/web/src/lib/offices.ts)):** `ensureOfficeForUser` chama `seedFinanceDefaults(db, officeId)` na criação do escritório (com `ON CONFLICT DO NOTHING`), mantendo leituras 100% `READ ONLY`.

---

## 5. Plano de Contas Jurídico Padrão

### Receitas (`kind = 'income'`)
| `system_code` | Nome | Grupo na DRE (`dre_group`) |
|---|---|---|
| `honorarios_contratuais` | Honorários contratuais | `fee_income` |
| `honorarios_exito` | Honorários de êxito | `fee_income` |
| `honorarios_sucumbencia` | Honorários sucumbenciais (art. 23, Lei 8.906/94) | `fee_income` |
| `consultoria_pareceres` | Consultoria e pareceres | `fee_income` |
| `outras_receitas` | Outras receitas | `other_income` |

### Despesas (`kind = 'expense'`)
| `system_code` | Nome | Grupo na DRE (`dre_group`) |
|---|---|---|
| `custas_processuais` | Custas processuais e taxas | `case_cost` |
| `diligencias_correspondentes` | Diligências e correspondentes | `case_cost` |
| `peritos_laudos` | Peritos e laudos | `case_cost` |
| `impostos_guias` | Impostos e guias (DAS, DARF, ISS) | `tax_and_fees` |
| `taxas_bancarias` | Taxas bancárias e meios de pagamento | `tax_and_fees` |
| `repasses_parceiros` | Repasses a parceiros e associados | `partner_payout` |
| `pro_labore` | Pró-labore dos sócios | `operating_expense` |
| `pessoal_folha` | Pessoal, estagiários e encargos | `operating_expense` |
| `aluguel_infraestrutura` | Aluguel, condomínio e energia | `operating_expense` |
| `softwares_tecnologia` | Softwares, sistemas e assinaturas | `operating_expense` |
| `contabilidade_servicos` | Contabilidade e serviços terceirizados | `operating_expense` |
| `oab_conselhos` | Anuidade OAB e conselhos | `operating_expense` |
| `marketing_captacao` | Marketing e captação | `operating_expense` |
| `viagens_deslocamento` | Deslocamento e viagens | `operating_expense` |
| `outras_despesas` | Outras despesas operacionais | `operating_expense` |
| `distribuicao_lucros` | Distribuição de lucros | `owner_draw` |

---

## 6. Regras de negócio críticas

### 6.1. Saldos de conta e consistência com o Fluxo de Caixa
- Saldo de cada conta ativa = `initial_balance_cents + entradas(>= initial_balance_on) − saídas(>= initial_balance_on) + transferências IN − transferências OUT`.
- Baixas e transferências com data anterior a `account.initial_balance_on` são **recusadas** com mensagem clara.
- Contas arquivadas não aceitam novas baixas nem transferências; arquivar conta exige saldo atual = `0` e nenhuma previsão/recorrência ativa apontando para ela (e a `Conta Asaas` não pode ser arquivada enquanto houver conexão Asaas ativa).
- Recebimentos antigos de Honorários com `account_id IS NULL` permanecem `NULL` (sem distorcer retroativamente o saldo inicial da Conta principal) e aparecem em uma linha explícita **"Recebimentos anteriores (sem conta vinculada)"** quando houver valor > 0, garantindo reconciliação exata entre saldos e fluxo.

### 6.2. Ponte com Asaas (tarifas e saques)
- Em [apps/web/src/lib/asaas/webhooks.ts](../apps/web/src/lib/asaas/webhooks.ts):
  - Ler `netValue: z.number().nonnegative().nullish()` no payload do pagamento.
  - Ao confirmar pagamento (`paid()`): vincular o `honorario_receipt` à `Conta Asaas` do escritório (garantindo a conta com `created_by = agreement.created_by` se ainda não existir).
  - Se `netValue != null` e `amount === paidCents` e `netValueCents < paidCents`: criar na mesma transação uma despesa já baixada na `Conta Asaas` na categoria `taxas_bancarias` com valor `paidCents - netValueCents`, vinculada a `asaas_payment_id` (garantindo unicidade e idempotência).
  - Em `PAYMENT_REFUNDED` / `PAYMENT_CHARGEBACK_REQUESTED` / `PAYMENT_RECEIVED_IN_CASH_UNDONE` (`reversed()`): estornar o recebimento e sincronizar `reimbursement_status` de volta para `'billed'` caso seja acordo de reembolso; a despesa de tarifa bancária não é estornada automaticamente (pode ser estornada manualmente caso o Asaas devolva a tarifa).
  - Saques da Conta Asaas para a conta bancária PJ são registrados como **Transferência entre contas** (sem inflar receitas ou despesas).

### 6.3. Custas Reembolsáveis de Caso (Adiantamentos fora da DRE)
- **Ciclo de vida:** `pending` → `billed` (ao gerar cobrança de reembolso) → `reimbursed` (quando o acordo de reembolso é totalmente quitado), ou `pending` → `written_off` ("Absorvida", com motivo obrigatório, entrando em `case_cost` na DRE).
- **Cobrança ao cliente (`bill_reimbursement`):**
  - Exige `clientId` explícito (escolhido entre os clientes vinculados ao caso em `crm_client_case` ou qualquer cliente do escritório); agrupamento exige todas as custas do mesmo cliente.
  - Cria 1 `honorario_agreement` com `origin = 'reimbursement'`, `case_office_id = caseId ? context.officeId : null`, e 1..N parcelas; atualiza todas as custas para `reimbursement_status = 'billed'`, `reimbursement_agreement_id = agreement.id`.
  - Após `billed`, valor, cliente, caso e flag `reimbursable` da custa ficam bloqueados para edição.
  - **Sincronização bidirecional:**
    - Quitação integral do acordo (`receiveHonorario` ou webhook Asaas `paid()`) → custas passam a `reimbursed`.
    - Recebimento parcial → custas permanecem `billed` exibindo o progresso recebido/total do acordo.
    - Estorno que reabre saldo (`reverseHonorario` ou webhook Asaas `reversed()`) → custas voltam de `reimbursed` para `billed`.
    - Cancelamento do acordo (`cancelHonorario`, incluindo via Sig) → custas voltam para `pending` e `reimbursement_agreement_id = NULL`.
  - **Copy para o cliente:** PDF de cobrança, mensagem, Portal do Cliente e notificações exibem **"Reembolso de custas"** em vez de `"Honorário"` quando `origin = 'reimbursement'`.

### 6.4. Recorrências
- Criação (`create_recurrence`) guarda `anchor_day` (1..31), `frequency`, `starts_on`, `ends_on`, `total_occurrences` (opcional, sem teto de 120) e materializa inicialmente até 12 ocorrências futuras (com datas ajustadas ao último dia válido de meses curtos; se `reimbursable = true`, cada ocorrência nasce `reimbursement_status = 'pending'`).
- Edição (`update_recurrence`) atualiza descrição, valor, categoria, conta e observações para a regra e opcionalmente para ocorrências futuras ainda sem baixa.
- Extensão (`extend_recurrence`) materializa o próximo bloco de até 12 ocorrências; encerramento (`cancel_recurrence`) desativa a regra e opcionalmente cancela ocorrências futuras em aberto.
- Na projeção do Fluxo de Caixa (operação `READ ONLY`), se o horizonte pedido passar da última ocorrência materializada de uma recorrência ativa, as ocorrências seguintes são projetadas em memória sem gravar no banco.

### 6.5. Fluxo de Caixa e DRE Gerencial
- **Fluxo de Caixa (`cashflow`):**
  - Inclui um **bucket inicial `"Vencidos"`** somando parcelas e lançamentos vencidos em aberto (`due_on < today`), para que atrasados nunca desapareçam da previsão.
  - Buckets diários (até 45 dias) ou mensais (até 24 meses) com entradas realizadas, saídas realizadas, entradas previstas, saídas previstas, saldo líquido e saldo projetado acumulado.
  - Projeções rápidas de **30, 60 e 90 dias**.
- **DRE Gerencial (`dre`):**
  - Regimes de **Caixa** ou **Competência**, excluindo custas reembolsáveis e acordos `origin = 'reimbursement'` do resultado operacional:
    1. (+) Receita de Honorários e Serviços (`fee_income` + `other_income`)
    2. (−) Impostos e Taxas (`tax_and_fees`)
    3. (=) **Receita Líquida**
    4. (−) Custas Absorvidas e Despesas de Casos (`case_cost` não reembolsáveis + reembolsáveis `written_off`)
    5. (−) Repasses a Parceiros e Associados (`partner_payout`)
    6. (=) **Margem de Contribuição**
    7. (−) Despesas Operacionais (`operating_expense`, incluindo `pro_labore`)
    8. (=) **Resultado Operacional Líquido**
    9. (−) Distribuição de Lucros (`owner_draw`)
    10. (=) **Resultado Após Distribuição**
  - **Bloco informativo à parte (fora do resultado):** **Custas adiantadas a reembolsar** (Total pago em custas reembolsáveis no período / acumulado − Total reembolsado − Absorvidas = Saldo a reembolsar).

---

## 7. Integração completa com o Sig (`k5_finance_*`)

- **Módulo de capability:** `'finance'` em `capabilities/contracts.ts` (`Capability['module']`), `capabilityIdempotency.finance = 'domain'`, `agent-tools/selection.ts` (`modules` + `entrypoints: ['k5_finance_overview']` + descrição), `chat-status.ts` (`['k5_finance_', 'o Financeiro', 'finance']`).
- **Leitura (sem aprovação):** `k5_finance_overview`, `k5_finance_list_entries`, `k5_finance_get_entry`, `k5_finance_list_accounts`, `k5_finance_list_categories`, `k5_finance_cashflow`, `k5_finance_dre`.
- **Escrita (todas com efeito `'financial'` em `agent-authority.ts`):**
  - Em **`executorApprovedEffects`**: `k5_finance_create_entry`, `k5_finance_settle_entry`, `k5_finance_bill_reimbursement`, `k5_finance_transfer`, `k5_finance_write_off_reimbursement`.
  - Em **`agentConfirmedCapabilities`** (com `approvalId` no contrato e `requireAgentApproval` no serviço): `k5_finance_reverse_settlement`, `k5_finance_cancel_entry`.
- **Resumos em `agent-approvals.ts`:**
  - `k5_finance_create_entry`: valor, tipo, categoria, vencimento (e se recorrente: frequência, nº de ocorrências e total).
  - `k5_finance_settle_entry`: valor, lançamento, conta e meio.
  - `k5_finance_bill_reimbursement`: cliente, lista/quantidade de custas e total.
  - `k5_finance_transfer`: conta origem → conta destino e valor.
  - `k5_finance_reverse_settlement` / `k5_finance_cancel_entry`: identificação do lançamento/baixa, valor e motivo.
  - `resourceHref`: apontar `k5_honorarios_*` para `/app/finance?view=honorarios` e `k5_finance_*` para `/app/finance?view=entries` (ou `/app/finance`).
- **Auditoria e cache:** ações `finance.*` em `office-audit/capabilities.ts` e `catalog.ts`; área `'finance'` em `query/areas.ts` cruzando invalidação com `'honorarios'`.

---

## 8. Interface (aderente a `apps/web/DESIGN.md`)

- **Visual primeiro ("Show before you write"):** a aba **Visão geral** abre diretamente com o painel `rounded-4xl bg-canvas` contendo o **gráfico de barras do Fluxo de Caixa** (últimos 6 meses: entradas vs. saídas + resultado) e barras de proporção, seguido dos saldos por conta e dos atalhos de atenção imediata (vencidos a receber, vencidos a pagar, próximos 7 dias, custas a reembolsar).
- **4 abas enxutas no `FinanceHeader`:** `Visão geral` · `Lançamentos` · `Honorários` · `Relatórios`. Botão `Novo` (Nova despesa/custa, Novo honorário, Nova receita, Transferência, Nova proposta) e menu `⋯` (Contas e categorias, Propostas, Tabelas OAB 2026, Exportar CSV).
- **Tokens e tipografia:** Lora 38px no título `Financeiro`, DM Sans `tabular-nums` em todos os valores, `StatusText` sem containers coloridos, `SegmentedBar`, `ChoiceGroup`, mobile com alvos de 44px e estados vazios silenciosos preservando a estrutura real da tela.

---

## 9. Frentes de execução e validação

1. **Frente 1 — Schema, seed, contratos e núcleo transacional:** `0137_finance_core.sql`, `0138_honorarios_finance_bridge.sql`, `offices.ts`, `vault-service.ts`, `src/lib/finance/{contracts,defaults,accounts,categories,entries,reimbursements}.ts`.
2. **Frente 2 — Motor de Fluxo de Caixa, DRE e ponte Honorários/Asaas:** `src/lib/finance/reports.ts`, `honorarios/service.ts`, `honorarios/charges.ts`, `asaas/webhooks.ts`.
3. **Frente 3 — APIs, rotas, navegação, redirecionamentos e exportação:** `/api/finance/[operation]`, `/api/finance/export`, `navigation.ts`, `billing/modules.ts`, `billing-panel.tsx`, `office-routes.ts`, `sidebar-items.ts`, `places.ts`, `vault-case-view.tsx`, `office-export.ts`, `query/areas.ts`, redirects `/app/honorarios/*`.
4. **Frente 4 — Interface completa do Financeiro:** `/app/finance`, `/app/finance/propostas`, `/app/finance/contas`, `src/components/finance/*`, integração limpa de `HonorariosPanel` / `DetailHonorarioDialog`.
5. **Frente 5 — Integração completa com o Sig, auditoria e testes:** `capabilities/finance.ts`, `agent-tools/*`, `agent-authority.ts`, `agent-approvals.ts`, `approvals-service.ts`, `chat-status.ts`, `office-audit/*`, `canvas-protocol.ts`, `tests/finance.test.ts` + atualização dos testes existentes.
6. **Frente 6 — Documentação e validação:** `docs/financeiro.md`, atualização de `docs/honorarios.md` e `apps/web/README.md`, `pnpm lint`, `pnpm typecheck` e validação com PostgreSQL/build/browser mediante autorização.
