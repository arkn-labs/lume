import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { WorkspaceContext } from '../src/lib/application/context';
import { approveProposal, approvalIdFromMessage, createApprovalProposal } from '../src/lib/application/approvals-service';
import { decideAgentApproval, describeAgentApproval } from '../src/lib/application/agent-approvals';
import * as vault from '../src/lib/application/vault-service';
import { runCapability } from '../src/lib/agent-tools';
import { CapabilityError } from '../src/lib/capabilities/errors';
import { withAsaasTransport } from '../src/lib/asaas/provider';
import { connectAsaas } from '../src/lib/asaas/service';
import * as asaasCharges from '../src/lib/asaas/charges';
import * as webhookRoute from '../src/app/api/asaas/webhook/route';
import { ensureOfficeForUser } from '../src/lib/offices';
import * as honorarios from '../src/lib/honorarios/service';
import * as accounts from '../src/lib/finance/accounts';
import * as categories from '../src/lib/finance/categories';
import * as entries from '../src/lib/finance/entries';
import * as reimbursements from '../src/lib/finance/reimbursements';
import * as reports from '../src/lib/finance/reports';
import { addDays, addMonthsWithAnchor, categoryIdFor, DEFAULT_FINANCE_CATEGORIES, todayInSaoPaulo } from '../src/lib/finance/defaults';
import { fakeAccount, type RemotePayment } from './asaas-fake';
import { fixtureSession } from './session-fixture';

async function seededOffice(name = 'Escritório Financeiro') {
  const userId = randomUUID();
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@finance.test`, 'Ana Sócia');
  const { officeId } = await ensureOfficeForUser(testDb, { id: userId, officeName: name });
  const context: WorkspaceContext = { officeId, userId, sessionId: await fixtureSession(userId) };
  const clientId = randomUUID();
  const caseId = randomUUID();
  await testDb.prepare("INSERT INTO crm_client(id,office_id,name,email,stage,created_at,updated_at) VALUES(?,?,?,?,'active',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)")
    .run(clientId, officeId, 'Maria Cliente', 'maria@example.com');
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, officeId, 'Ação de Cobrança', userId);
  const { accounts: accs } = await accounts.listAccounts(context);
  const mainAccount = accs.find(a => a.systemCode === 'main')!;
  return { context, clientId, caseId, mainAccount };
}

async function rawUnseededOffice() {
  const officeId = randomUUID();
  const userId = randomUUID();
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@finance.test`, 'Sem Seed');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório Cru');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId, sessionId: await fixtureSession(userId) } satisfies WorkspaceContext;
}

async function proposal(call: Promise<unknown>) {
  try { await call; } catch (error) {
    assert.ok(error instanceof CapabilityError);
    assert.equal(error.code, 'APPROVAL_REQUIRED');
    const id = approvalIdFromMessage(error.message);
    assert.ok(id);
    return id;
  }
  assert.fail('expected APPROVAL_REQUIRED');
}

async function withWebhookBase<T>(base: string, action: () => Promise<T>) {
  const previous = process.env.ASAAS_WEBHOOK_BASE_URL;
  process.env.ASAAS_WEBHOOK_BASE_URL = base;
  try { return await action(); } finally {
    if (previous === undefined) delete process.env.ASAAS_WEBHOOK_BASE_URL; else process.env.ASAAS_WEBHOOK_BASE_URL = previous;
  }
}

const deliverAsaasWebhook = (token: string, body: unknown) => webhookRoute.POST(new Request('https://lume.test/api/asaas/webhook', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'asaas-access-token': token },
  body: JSON.stringify(body),
}));

const asaasEvent = (name: string, payment: Partial<RemotePayment> & Record<string, unknown>) => ({
  id: `evt_${randomUUID()}`, event: name, dateCreated: '2026-06-01 10:00:00', payment: { object: 'payment', ...payment },
});

test('addMonthsWithAnchor clamps end-of-month anchor days across leap and non-leap years', () => {
  assert.equal(addMonthsWithAnchor('2025-01-31', 1, 31), '2025-02-28');
  assert.equal(addMonthsWithAnchor('2025-01-31', 2, 31), '2025-03-31');
  assert.equal(addMonthsWithAnchor('2025-01-31', 3, 31), '2025-04-30');
  assert.equal(addMonthsWithAnchor('2024-01-31', 1, 31), '2024-02-29');
  assert.equal(addMonthsWithAnchor('2024-02-29', 1, 31), '2024-03-31');
  assert.equal(addMonthsWithAnchor('2024-02-29', 12, 29), '2025-02-28');
});

test('new office provisioning seeds Conta principal and all 21 categories; reads never write', async () => {
  const f = await seededOffice();
  const { accounts: accs } = await accounts.listAccounts(f.context);
  assert.equal(accs.length, 1);
  assert.equal(accs[0].name, 'Conta principal');
  assert.equal(accs[0].isDefault, true);
  assert.equal(accs[0].systemCode, 'main');

  const { categories: cats } = await categories.listCategories(f.context);
  assert.equal(cats.length, 21);
  assert.equal(cats.length, DEFAULT_FINANCE_CATEGORIES.length);

  // READ ONLY guarantee: an office without seeded rows stays empty after finance reads.
  const raw = await rawUnseededOffice();
  assert.equal((await accounts.listAccounts(raw)).accounts.length, 0);
  assert.equal((await categories.listCategories(raw)).categories.length, 0);
  assert.equal((await reports.getFinanceOverview(raw)).accounts.length, 0);
  const persisted = await testDb.prepare('SELECT (SELECT COUNT(*)::int FROM finance_account WHERE office_id=?) AS a, (SELECT COUNT(*)::int FROM finance_category WHERE office_id=?) AS c')
    .get<{ a: number; c: number }>(raw.officeId, raw.officeId);
  assert.deepEqual(persisted, { a: 0, c: 0 });
});

test('idempotency replays identical mutations and rejects payload mismatches with CONFLICT', async () => {
  const f = await seededOffice();
  const today = todayInSaoPaulo();
  const key = randomUUID();
  const payload = {
    kind: 'expense' as const,
    description: 'Certidão de matrícula',
    categoryId: categoryIdFor(f.context.officeId, 'custas_processuais'),
    dueOn: today,
    amountCents: 12500,
    idempotencyKey: key,
  };
  const first = await entries.createEntry(f.context, payload);
  const replay = await entries.createEntry(f.context, payload);
  assert.equal(replay.entry.id, first.entry.id);
  assert.equal((await entries.listEntries(f.context, { view: 'all' })).total, 1);

  await assert.rejects(
    entries.createEntry(f.context, { ...payload, amountCents: 13000 }),
    { code: 'CONFLICT' },
  );
});

test('office isolation blocks reading, settling, transferring or reimbursing another office records', async () => {
  const a = await seededOffice('Escritório A');
  const b = await seededOffice('Escritório B');
  const today = todayInSaoPaulo();

  const cost = await entries.createEntry(a.context, {
    kind: 'expense',
    description: 'Custa exclusiva A',
    categoryId: categoryIdFor(a.context.officeId, 'custas_processuais'),
    clientId: a.clientId,
    caseId: a.caseId,
    dueOn: today,
    amountCents: 8000,
    reimbursable: true,
    idempotencyKey: randomUUID(),
  });

  await assert.rejects(entries.getEntry(b.context, { entryId: cost.entry.id }), { code: 'NOT_FOUND' });
  await assert.rejects(entries.settleEntry(b.context, {
    entryId: cost.entry.id, accountId: b.mainAccount.id, amountCents: 8000, settledOn: today, method: 'pix', idempotencyKey: randomUUID(),
  }), { code: 'NOT_FOUND' });
  await assert.rejects(accounts.createTransfer(b.context, {
    fromAccountId: b.mainAccount.id, toAccountId: a.mainAccount.id, amountCents: 1000, transferredOn: today, idempotencyKey: randomUUID(),
  }), { code: 'NOT_FOUND' });
  await assert.rejects(reimbursements.billReimbursement(b.context, {
    entryIds: [cost.entry.id], clientId: b.clientId, dueOn: today, idempotencyKey: randomUUID(),
  }), { code: 'NOT_FOUND' });
  await assert.rejects(reimbursements.writeOffReimbursement(b.context, {
    entryId: cost.entry.id, reason: 'Tentativa cruzada', idempotencyKey: randomUUID(),
  }), { code: 'NOT_FOUND' });
});

test('account date guards, archived-account refusal and exact balance reconciliation', async () => {
  const f = await seededOffice();
  const today = todayInSaoPaulo();
  const openedOn = addDays(today, -10);
  const beforeOpening = addDays(openedOn, -1);
  const tomorrow = addDays(today, 1);

  const bank = await accounts.createAccount(f.context, {
    name: 'Banco PJ', kind: 'checking', institution: 'Itaú',
    initialBalanceCents: 100_000, initialBalanceOn: openedOn, idempotencyKey: randomUUID(),
  });
  const reserve = await accounts.createAccount(f.context, {
    name: 'Reserva', kind: 'investment', institution: 'BTG',
    initialBalanceCents: 0, initialBalanceOn: openedOn, idempotencyKey: randomUUID(),
  });
  const archived = await accounts.createAccount(f.context, {
    name: 'Caixa encerrado', kind: 'cash', initialBalanceCents: 0, initialBalanceOn: openedOn, idempotencyKey: randomUUID(),
  });
  await accounts.archiveAccount(f.context, { accountId: archived.id, version: archived.version, idempotencyKey: randomUUID() });

  const expense = await entries.createEntry(f.context, {
    kind: 'expense',
    description: 'Assinatura software',
    categoryId: categoryIdFor(f.context.officeId, 'softwares_tecnologia'),
    dueOn: today,
    amountCents: 20_000,
    idempotencyKey: randomUUID(),
  });

  // Guard rails: before initial_balance_on, future date, and archived account.
  await assert.rejects(entries.settleEntry(f.context, {
    entryId: expense.entry.id, accountId: bank.id, amountCents: 20_000, settledOn: beforeOpening, method: 'pix', idempotencyKey: randomUUID(),
  }), { code: 'INVALID' });
  await assert.rejects(entries.settleEntry(f.context, {
    entryId: expense.entry.id, accountId: bank.id, amountCents: 20_000, settledOn: tomorrow, method: 'pix', idempotencyKey: randomUUID(),
  }), { code: 'INVALID' });
  await assert.rejects(entries.settleEntry(f.context, {
    entryId: expense.entry.id, accountId: archived.id, amountCents: 20_000, settledOn: today, method: 'cash', idempotencyKey: randomUUID(),
  }), { code: 'CONFLICT' });
  await assert.rejects(accounts.createTransfer(f.context, {
    fromAccountId: bank.id, toAccountId: reserve.id, amountCents: 5_000, transferredOn: beforeOpening, idempotencyKey: randomUUID(),
  }), { code: 'INVALID' });
  await assert.rejects(accounts.createTransfer(f.context, {
    fromAccountId: bank.id, toAccountId: reserve.id, amountCents: 5_000, transferredOn: tomorrow, idempotencyKey: randomUUID(),
  }), { code: 'INVALID' });
  await assert.rejects(accounts.createTransfer(f.context, {
    fromAccountId: bank.id, toAccountId: archived.id, amountCents: 5_000, transferredOn: today, idempotencyKey: randomUUID(),
  }), { code: 'CONFLICT' });

  // Valid movements: -200,00 settlement, +50,00 income settlement, +300,00 honorário receipt, -40,00 transfer to reserve.
  await entries.settleEntry(f.context, {
    entryId: expense.entry.id, accountId: bank.id, amountCents: 20_000, settledOn: today, method: 'pix', idempotencyKey: randomUUID(),
  });
  await entries.createEntry(f.context, {
    kind: 'income',
    description: 'Consultoria avulsa',
    categoryId: categoryIdFor(f.context.officeId, 'consultoria_pareceres'),
    accountId: bank.id,
    dueOn: today,
    amountCents: 5_000,
    settledNow: true,
    settledOn: today,
    settlementMethod: 'pix',
    idempotencyKey: randomUUID(),
  });
  const fee = await honorarios.createHonorario(f.context, {
    clientId: f.clientId, title: 'Honorários mensais',
    installments: [{ amountCents: 30_000, dueOn: today }], idempotencyKey: randomUUID(),
  });
  await honorarios.receiveHonorario(f.context, {
    installmentId: fee.installments[0].id, amountCents: 30_000, receivedOn: today, method: 'transfer', accountId: bank.id, idempotencyKey: randomUUID(),
  });
  await accounts.createTransfer(f.context, {
    fromAccountId: bank.id, toAccountId: reserve.id, amountCents: 4_000, transferredOn: today, idempotencyKey: randomUUID(),
  });

  const listed = await accounts.listAccounts(f.context);
  const bankAfter = listed.accounts.find(a => a.id === bank.id)!;
  const reserveAfter = listed.accounts.find(a => a.id === reserve.id)!;
  // 100_000 - 20_000 + 5_000 + 30_000 - 4_000 = 111_000
  assert.equal(bankAfter.balanceCents, 111_000);
  assert.equal(reserveAfter.balanceCents, 4_000);
});

test('reimbursable cost lifecycle syncs bidirectionally with honorários and supports write-off', async () => {
  const f = await seededOffice();
  const today = todayInSaoPaulo();

  const cost1 = await entries.createEntry(f.context, {
    kind: 'expense',
    description: 'Preparo recursal',
    categoryId: categoryIdFor(f.context.officeId, 'custas_processuais'),
    clientId: f.clientId,
    caseId: f.caseId,
    dueOn: today,
    amountCents: 25_000,
    reimbursable: true,
    idempotencyKey: randomUUID(),
  });
  const cost2 = await entries.createEntry(f.context, {
    kind: 'expense',
    description: 'Diligência de cópia',
    categoryId: categoryIdFor(f.context.officeId, 'diligencias_correspondentes'),
    clientId: f.clientId,
    caseId: f.caseId,
    dueOn: today,
    amountCents: 15_000,
    reimbursable: true,
    idempotencyKey: randomUUID(),
  });
  assert.equal(cost1.entry.reimbursementStatus, 'pending');

  // Reordered/duplicated entryIds with the same idempotencyKey replay identically.
  const billKey = randomUUID();
  const billed = await reimbursements.billReimbursement(f.context, {
    entryIds: [cost2.entry.id, cost1.entry.id, cost1.entry.id],
    clientId: f.clientId,
    dueOn: today,
    idempotencyKey: billKey,
  });
  const billedReplay = await reimbursements.billReimbursement(f.context, {
    entryIds: [cost1.entry.id, cost2.entry.id],
    clientId: f.clientId,
    dueOn: today,
    idempotencyKey: billKey,
  });
  assert.deepEqual(billedReplay, billed);
  assert.equal(billed.totalCents, 40_000);

  const agreement = await honorarios.getHonorario(f.context, { agreementId: billed.agreementId });
  assert.equal(agreement.agreement.origin, 'reimbursement');
  assert.equal((await entries.getEntry(f.context, { entryId: cost1.entry.id })).entry.reimbursementStatus, 'billed');

  // Full payment marks costs reimbursed.
  const paid = await honorarios.receiveHonorario(f.context, {
    installmentId: agreement.installments[0].id, amountCents: 40_000, receivedOn: today, method: 'pix', accountId: f.mainAccount.id, idempotencyKey: randomUUID(),
  });
  assert.equal((await entries.getEntry(f.context, { entryId: cost1.entry.id })).entry.reimbursementStatus, 'reimbursed');
  assert.equal((await entries.getEntry(f.context, { entryId: cost2.entry.id })).entry.reimbursementStatus, 'reimbursed');

  // Reversing the receipt moves costs back to billed.
  await honorarios.reverseHonorario(f.context, { receiptId: paid.receipts[0].id, reason: 'Estorno bancário', idempotencyKey: randomUUID() });
  assert.equal((await entries.getEntry(f.context, { entryId: cost1.entry.id })).entry.reimbursementStatus, 'billed');

  // Cancelling the reimbursement agreement returns costs to pending and clears the agreement link.
  await honorarios.cancelHonorario(f.context, { agreementId: billed.agreementId, reason: 'Cobrança substituída', idempotencyKey: randomUUID() });
  const backToPending = await entries.getEntry(f.context, { entryId: cost1.entry.id });
  assert.equal(backToPending.entry.reimbursementStatus, 'pending');
  assert.equal(backToPending.entry.reimbursementAgreementId, null);

  // Writing off absorbs the cost.
  const writtenOff = await reimbursements.writeOffReimbursement(f.context, {
    entryId: cost1.entry.id, reason: 'Acordo de encerramento com o cliente', idempotencyKey: randomUUID(),
  });
  assert.equal(writtenOff.entry.reimbursementStatus, 'written_off');
  assert.equal(writtenOff.entry.writeOffReason, 'Acordo de encerramento com o cliente');
});

test('DRE excludes reimbursable advances, counts written-off costs in case_cost, ignores transfers and puts owner_draw after operating result', async () => {
  const f = await seededOffice();
  const today = todayInSaoPaulo();
  const secondary = await accounts.createAccount(f.context, {
    name: 'Conta Secundária', kind: 'checking', initialBalanceCents: 0, initialBalanceOn: today, idempotencyKey: randomUUID(),
  });

  // Regular fee income: +100.000 cents
  const fee = await honorarios.createHonorario(f.context, {
    clientId: f.clientId, title: 'Honorários contratuais',
    installments: [{ amountCents: 100_000, dueOn: today }], idempotencyKey: randomUUID(),
  });
  await honorarios.receiveHonorario(f.context, {
    installmentId: fee.installments[0].id, amountCents: 100_000, receivedOn: today, method: 'pix', accountId: f.mainAccount.id, idempotencyKey: randomUUID(),
  });

  // Operating expense: -10.000 cents
  await entries.createEntry(f.context, {
    kind: 'expense', description: 'Aluguel escritório',
    categoryId: categoryIdFor(f.context.officeId, 'aluguel_infraestrutura'),
    accountId: f.mainAccount.id, dueOn: today, amountCents: 10_000, settledNow: true, settledOn: today, settlementMethod: 'transfer', idempotencyKey: randomUUID(),
  });

  // Owner draw: -20.000 cents (must sit AFTER operatingResultCents)
  await entries.createEntry(f.context, {
    kind: 'expense', description: 'Distribuição sócios',
    categoryId: categoryIdFor(f.context.officeId, 'distribuicao_lucros'),
    accountId: f.mainAccount.id, dueOn: today, amountCents: 20_000, settledNow: true, settledOn: today, settlementMethod: 'transfer', idempotencyKey: randomUUID(),
  });

  // Transfer between accounts: 50.000 cents (must be completely neutral in DRE)
  await accounts.createTransfer(f.context, {
    fromAccountId: f.mainAccount.id, toAccountId: secondary.id, amountCents: 50_000, transferredOn: today, idempotencyKey: randomUUID(),
  });

  // Reimbursable cost paid & reimbursed: 30.000 cents (must NOT enter revenue or case_cost)
  const reimbursedCost = await entries.createEntry(f.context, {
    kind: 'expense', description: 'Custas reembolsadas',
    categoryId: categoryIdFor(f.context.officeId, 'custas_processuais'),
    accountId: f.mainAccount.id, clientId: f.clientId, caseId: f.caseId,
    dueOn: today, amountCents: 30_000, reimbursable: true, settledNow: true, settledOn: today, settlementMethod: 'pix', idempotencyKey: randomUUID(),
  });
  const billed = await reimbursements.billReimbursement(f.context, {
    entryIds: [reimbursedCost.entry.id], clientId: f.clientId, dueOn: today, idempotencyKey: randomUUID(),
  });
  const reimAgreement = await honorarios.getHonorario(f.context, { agreementId: billed.agreementId });
  await honorarios.receiveHonorario(f.context, {
    installmentId: reimAgreement.installments[0].id, amountCents: 30_000, receivedOn: today, method: 'pix', accountId: f.mainAccount.id, idempotencyKey: randomUUID(),
  });

  // Written-off reimbursable cost: 7.000 cents (MUST enter case_cost)
  const absorbedCost = await entries.createEntry(f.context, {
    kind: 'expense', description: 'Custa absorvida',
    categoryId: categoryIdFor(f.context.officeId, 'custas_processuais'),
    accountId: f.mainAccount.id, clientId: f.clientId, caseId: f.caseId,
    dueOn: today, amountCents: 7_000, reimbursable: true, settledNow: true, settledOn: today, settlementMethod: 'pix', idempotencyKey: randomUUID(),
  });
  await reimbursements.writeOffReimbursement(f.context, {
    entryId: absorbedCost.entry.id, reason: 'Absorvida pelo escritório', idempotencyKey: randomUUID(),
  });

  const dre = await reports.getDreReport(f.context, { from: today, to: today, basis: 'cash' });
  assert.equal(dre.grossRevenueCents, 100_000);
  assert.equal(dre.caseCostCents, 7_000);
  assert.equal(dre.operatingExpenseCents, 10_000);
  assert.equal(dre.operatingResultCents, 83_000);
  assert.equal(dre.ownerDrawCents, 20_000);
  assert.equal(dre.netAfterDrawCents, 63_000);
  assert.equal(dre.reimbursableAdvances.paidInPeriodCents, 37_000);
  assert.equal(dre.reimbursableAdvances.reimbursedInPeriodCents, 30_000);
  assert.equal(dre.reimbursableAdvances.writtenOffInPeriodCents, 7_000);
  assert.equal(dre.reimbursableAdvances.openBalanceCents, 0);
});

test('cashflow groups overdue items in Vencidos and projects recurrences beyond materialized rows without writing', async () => {
  const f = await seededOffice();
  const today = todayInSaoPaulo();
  const yesterday = addDays(today, -1);

  await entries.createEntry(f.context, {
    kind: 'expense', description: 'Conta atrasada',
    categoryId: categoryIdFor(f.context.officeId, 'aluguel_infraestrutura'),
    dueOn: yesterday, amountCents: 12_000, idempotencyKey: randomUUID(),
  });

  // Monthly recurrence for 18 months: only 12 are materialized at creation.
  await entries.createEntry(f.context, {
    kind: 'expense', description: 'Licença mensal',
    categoryId: categoryIdFor(f.context.officeId, 'softwares_tecnologia'),
    dueOn: today, amountCents: 5_000,
    recurrence: { frequency: 'monthly', totalOccurrences: 18, endsOn: null },
    idempotencyKey: randomUUID(),
  });

  const beforeRows = await testDb.prepare('SELECT COUNT(*)::int AS n FROM finance_entry WHERE office_id=? AND recurrence_id IS NOT NULL')
    .get<{ n: number }>(f.context.officeId);
  assert.equal(beforeRows?.n, 12);

  const horizonEnd = addMonthsWithAnchor(today, 17, 31);
  const flow = await reports.getCashflowReport(f.context, { from: today, to: horizonEnd, granularity: 'month' });
  assert.equal(flow.overdueBucket.isOverdueBucket, true);
  assert.equal(flow.overdueBucket.label, 'Vencidos');
  assert.equal(flow.overdueBucket.outflowExpectedCents, 12_000);
  // All 18 occurrences (12 materialized + 6 projected in memory) appear in the monthly buckets;
  // totals include both the monthly buckets and the overdue bucket.
  const bucketsOutflow = flow.buckets.reduce((sum, bucket) => sum + bucket.outflowExpectedCents, 0);
  assert.equal(bucketsOutflow, 18 * 5_000);
  assert.equal(flow.totals.outflowExpectedCents, 18 * 5_000 + 12_000);

  const afterRows = await testDb.prepare('SELECT COUNT(*)::int AS n FROM finance_entry WHERE office_id=? AND recurrence_id IS NOT NULL')
    .get<{ n: number }>(f.context.officeId);
  assert.equal(afterRows?.n, 12, 'cashflow projection must never insert rows');
});

test('Asaas webhook with netValue < value records one settled taxas_bancarias expense on Conta Asaas and ignores replays', async () => withWebhookBase('https://lume.test', async () => {
  const f = await seededOffice();
  const apiKey = `$aact_prod_${randomUUID()}`;
  const remote = fakeAccount(apiKey);
  const today = todayInSaoPaulo();

  await withAsaasTransport(remote.handler, async () => {
    await connectAsaas(f.context, { apiKey, expectedVersion: null });
    const token = remote.state.webhooks[0].authToken;
    const fee = await honorarios.createHonorario(f.context, {
      clientId: f.clientId, title: 'Honorários Asaas',
      installments: [{ amountCents: 100_000, dueOn: '2035-10-20' }], idempotencyKey: randomUUID(),
    });
    await asaasCharges.createAsaasCharge(f.context, {
      installmentId: fee.installments[0].id, dueOn: '2035-10-20', document: '123.456.789-09', idempotencyKey: randomUUID(),
    });
    const [payment] = remote.state.payments;
    const payload = asaasEvent('PAYMENT_CONFIRMED', {
      id: payment.id, customer: payment.customer, value: 1000, netValue: 980.1, billingType: 'PIX',
      status: 'CONFIRMED', externalReference: payment.externalReference, invoiceUrl: payment.invoiceUrl,
      dueDate: '2035-10-20', clientPaymentDate: today, confirmedDate: today,
    });

    assert.equal((await deliverAsaasWebhook(token, payload)).status, 200);
    assert.equal((await deliverAsaasWebhook(token, payload)).status, 200);

    const feeEntries = await entries.listEntries(f.context, {
      view: 'settled', categoryId: categoryIdFor(f.context.officeId, 'taxas_bancarias'),
    });
    assert.equal(feeEntries.total, 1);
    assert.equal(feeEntries.entries[0].amountCents, 1990);
    assert.equal(feeEntries.entries[0].status, 'settled');

    const { accounts: accs } = await accounts.listAccounts(f.context);
    const asaasAccount = accs.find(a => a.systemCode === 'asaas');
    assert.ok(asaasAccount);
    assert.equal(asaasAccount.balanceCents, 98_010);
  });
}));

test('vault refuses deleting an attached receipt document and preserves case receipts in Library when deleting the case', async () => {
  const f = await seededOffice();
  const today = todayInSaoPaulo();
  const receiptDocId = randomUUID();
  const normalDocId = randomUUID();

  for (const [docId, name] of [[receiptDocId, 'comprovante.pdf'], [normalDocId, 'peticao.pdf']] as const) {
    await testDb.prepare(`INSERT INTO vault_document(id,office_id,case_id,scope,original_name,stored_name,mime_type,byte_size,sha256,status,created_by)
      VALUES(?,?,?,'case',?,?,'application/pdf',100,?,'ready',?)`)
      .run(docId, f.context.officeId, f.caseId, name, `${docId}.pdf`, 'a'.repeat(64), f.context.userId);
    await testDb.prepare(`INSERT INTO vault_document_version(id,office_id,document_id,version,original_name,stored_name,mime_type,byte_size,sha256,created_by,is_active)
      SELECT ?,office_id,id,1,original_name,stored_name,mime_type,byte_size,sha256,created_by,1 FROM vault_document WHERE id=?`)
      .run(randomUUID(), docId);
  }

  await entries.createEntry(f.context, {
    kind: 'expense', description: 'Guia com comprovante',
    categoryId: categoryIdFor(f.context.officeId, 'custas_processuais'),
    caseId: f.caseId, dueOn: today, amountCents: 9_500, receiptDocumentId: receiptDocId, idempotencyKey: randomUUID(),
  });

  const docApproval = await createApprovalProposal(f.context, 'k5_vault_delete_document', { documentId: receiptDocId }, receiptDocId);
  await approveProposal(f.context, docApproval.id);
  await assert.rejects(
    vault.deleteDocument(f.context, { documentId: receiptDocId, approvalId: docApproval.id }),
    { code: 'CONFLICT' },
  );

  const caseApproval = await createApprovalProposal(f.context, 'k5_vault_delete_case', { caseId: f.caseId, targetCaseId: undefined }, f.caseId);
  await approveProposal(f.context, caseApproval.id);
  await vault.deleteCase(f.context, { caseId: f.caseId, approvalId: caseApproval.id });

  const docs = await testDb.prepare('SELECT id, scope, case_id, deleted_at FROM vault_document WHERE office_id=? AND id IN (?,?)')
    .all<{ id: string; scope: string; case_id: string | null; deleted_at: string | null }>(f.context.officeId, receiptDocId, normalDocId);
  const kept = docs.find(d => d.id === receiptDocId)!;
  const removed = docs.find(d => d.id === normalDocId)!;
  assert.equal(kept.deleted_at, null);
  assert.equal(kept.scope, 'library');
  assert.equal(kept.case_id, null);
  assert.notEqual(removed.deleted_at, null);
});

test('WebMCP settlement reversal and entry cancellation wait for explicit confirmation', async () => {
  const f = await seededOffice();
  const today = todayInSaoPaulo();
  const created = await entries.createEntry(f.context, {
    kind: 'expense', description: 'Taxa judicial',
    categoryId: categoryIdFor(f.context.officeId, 'custas_processuais'),
    accountId: f.mainAccount.id, dueOn: today, amountCents: 15_000,
    settledNow: true, settledOn: today, settlementMethod: 'pix', idempotencyKey: randomUUID(),
  });

  const webmcp: WorkspaceContext = { ...f.context, invocation: 'webmcp' };
  const reversal = { settlementId: created.settlements[0].id, reason: 'Pagamento duplicado', idempotencyKey: randomUUID() };
  const revId = await proposal(runCapability(webmcp, 'k5_finance_reverse_settlement', reversal));
  assert.equal((await entries.getEntry(f.context, { entryId: created.entry.id })).entry.settledCents, 15_000);
  assert.match(await describeAgentApproval(webmcp, 'k5_finance_reverse_settlement', reversal), /150,00/);
  assert.equal((await decideAgentApproval(f.context, revId, 'confirm')).state, 'confirmed');
  assert.equal((await entries.getEntry(f.context, { entryId: created.entry.id })).entry.settledCents, 0);

  const cancellation = { entryId: created.entry.id, reason: 'Lançamento cancelado', idempotencyKey: randomUUID() };
  const cancelId = await proposal(runCapability(webmcp, 'k5_finance_cancel_entry', cancellation));
  assert.equal((await entries.getEntry(f.context, { entryId: created.entry.id })).entry.status, 'pending');
  assert.equal((await decideAgentApproval(f.context, cancelId, 'confirm')).state, 'confirmed');
  assert.equal((await entries.getEntry(f.context, { entryId: created.entry.id })).entry.status, 'cancelled');
});
