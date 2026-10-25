import { testDb } from './test-setup';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { saveCalculation, getCalculation, listCalculations, generateInstallments } from '../src/lib/calc/service';
import { saveFeeQuote, billFeeQuote, listFeeQuotes, getFeeQuote } from '../src/lib/honorarios/quotes';
import { getHonorario } from '../src/lib/honorarios/service';
import { priceFees, type FeeTerms } from '../src/lib/honorarios/pricing';
import type { CalculationInput } from '../src/lib/calc/contracts';
import { familyExamples } from './fixtures/calc-families';

async function fixture() {
  const userId = randomUUID(); const officeId = randomUUID(); const clientId = randomUUID();
  await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@test.local`, 'Advogada');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório Calc');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  await testDb.prepare("INSERT INTO crm_client(id,office_id,name,stage,created_at,updated_at) VALUES(?,?,?,'active',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)").run(clientId, officeId, 'Cliente Calc');
  return { context: { userId, officeId }, clientId };
}
const terms = { uf: 'PE', referenceId: 'PE-2026-p1-1.1', serviceOn: '2026-10-04', scope: 'Consulta e análise de documentos', paymentTerms: 'Entrada na contratação e êxito no recebimento', justification: '', calculation: null, allocations: [], components: [{ kind: 'fixed', label: 'Consulta', due: 'contract', condition: '', amountCents: 50000 }, { kind: 'percentage', label: 'Êxito', due: 'success', condition: 'Recebimento efetivo do cliente', baseCents: 100000, percent: '20' }] } satisfies FeeTerms;
test('quotes separate contingent fees, bill each component once and preserve actual success base', async () => {
  const owner = await fixture(); const other = await fixture();
  const caseId = randomUUID();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, owner.context.officeId, 'Caso dos honorários', owner.context.userId);
  await testDb.prepare('INSERT INTO case_participant(office_id,case_id,user_id,invited_by) VALUES(?,?,?,?)').run(owner.context.officeId, caseId, other.context.userId, owner.context.userId);
  const payload = { title: 'Proposta consulta e êxito', clientId: owner.clientId, caseId, expectedVersion: 0, terms, idempotencyKey: randomUUID() };
  const quote = await saveFeeQuote(owner.context, payload);
  assert.equal(quote.pricing.contractedCents, 50000); assert.equal(quote.pricing.contingentCents, 20000);
  assert.equal(quote.billed.length, 0);
  assert.equal((await listFeeQuotes(other.context)).items.length, 0);
  await assert.rejects(getFeeQuote(other.context, { id: quote.id }), { code: 'NOT_FOUND' });
  const bill = { id: quote.id, version: 1, component: 0, firstDueOn: '2026-01-31', count: 3, evidence: 'Contrato aprovado e assinado', idempotencyKey: randomUUID() };
  const [first, repeat] = await Promise.all([billFeeQuote(owner.context, bill), billFeeQuote(owner.context, bill)]);
  assert.deepEqual(first, repeat); assert.equal(first.billed.length, 1);
  const agreement = await getHonorario(owner.context, { agreementId: first.billed[0].agreementId });
  assert.deepEqual(agreement.installments.map(row => row.amountCents), [16666, 16666, 16668]);
  assert.deepEqual(agreement.installments.map(row => row.dueOn), ['2026-01-31', '2026-02-28', '2026-03-31']);
  assert.equal(agreement.agreement.pricing?.reference?.fixedCents, 50000);
  const participant = await getHonorario(other.context, { agreementId: first.billed[0].agreementId });
  assert.equal(participant.agreement.pricing, null);
  assert.equal(participant.agreement.notes.includes(bill.evidence), false);
  assert.equal(participant.agreement.totalCents, 50000);
  await assert.rejects(billFeeQuote(owner.context, { ...bill, idempotencyKey: randomUUID() }), { code: 'CONFLICT' });
  await assert.rejects(saveFeeQuote(owner.context, { ...payload, id: quote.id, expectedVersion: 1, idempotencyKey: randomUUID() }), { code: 'CONFLICT' });
  await assert.rejects(billFeeQuote(owner.context, { ...bill, component: 1, idempotencyKey: randomUUID() }), { code: 'INVALID' });
  const success = await billFeeQuote(owner.context, { ...bill, component: 1, realizedBaseCents: 200000, evidence: 'Cliente recebeu R$ 2.000, comprovante conferido', idempotencyKey: randomUUID() });
  assert.equal(success.billed[1].amountCents, 40000);
  assert.equal(success.pricing.contingentCents, 20000);
});
test('fee methods preserve decimal cents and reference metadata without inventing OAB composition', () => {
  const pricing = priceFees({ ...terms, allocations: [{ name: 'Associada', percent: '30' }], components: [{ kind: 'hours', label: 'Estudo', due: 'contract', condition: '', rateCents: 50000, quantity: '1.25' }, { kind: 'monthly', label: 'Assessoria', due: 'contract', condition: '', amountCents: 100000, months: 3 }] });
  assert.equal(pricing.contractedCents, 362500);
  assert.equal(pricing.reference?.source.includes('oabpe.org.br'), true);
  assert.throws(() => priceFees({ ...terms, uf: 'RS' }), /Referência/);
  assert.throws(() => priceFees({ ...terms, allocations: [{ name: 'Associada', percent: '60' }, { name: 'Titular', percent: '60' }] }));
});

test('proposal revisions preserve the original price and cannot bill an outdated version', async () => {
  const owner = await fixture();
  const original = await saveFeeQuote(owner.context, { title: 'Proposta revisável', clientId: owner.clientId, expectedVersion: 0, terms, idempotencyKey: randomUUID() });
  const revised = await saveFeeQuote(owner.context, { id: original.id, title: original.title, clientId: owner.clientId, expectedVersion: 1, terms: { ...terms, components: [{ kind: 'fixed', label: 'Consulta', due: 'contract', condition: '', amountCents: 80000 }] }, idempotencyKey: randomUUID() });
  const historical = await getFeeQuote(owner.context, { id: original.id, version: 1 });
  assert.equal(historical.latestVersion, 2);
  assert.equal(historical.pricing.contractedCents, 50000);
  assert.equal(revised.pricing.contractedCents, 80000);
  await assert.rejects(billFeeQuote(owner.context, { id: original.id, version: 1, component: 0, firstDueOn: '2026-10-10', count: 1, evidence: 'Aceite referente à versão antiga', idempotencyKey: randomUUID() }), { code: 'CONFLICT' });
});

test('generation keeps partial payments and reports removal as a domain validation error', async () => {
  const owner = await fixture();
  const generation = { firstMonth: '2025-01', lastMonth: '2025-03', dueDay: 1, periods: [{ fromMonth: '2025-01', untilMonth: '2025-03', base: { kind: 'fixed', amountCents: 100000 }, floorCents: 0, unemployedAmountCents: 0, unemployed: false }], minimumWages: [], thirteenth: { kind: 'none' } } satisfies NonNullable<Extract<CalculationInput, { kind: 'pension' }>['generation']>;
  const initial = await generateInstallments(owner.context, { kind: 'pension', generation, entries: [], payments: [] });
  const payments = [{ installment: 1, paidOn: '2025-02-01', amountCents: 50000 }];
  const next = await generateInstallments(owner.context, { kind: 'pension', generation, entries: initial.entries, payments });
  assert.deepEqual(next.payments, payments);
  await assert.rejects(generateInstallments(owner.context, { kind: 'pension', generation: { ...generation, firstMonth: '2025-03' }, entries: initial.entries, payments }), { code: 'INVALID', message: 'Uma parcela com pagamento foi retirada do período. Realoque ou remova o pagamento explicitamente antes de regenerar.' });
});

test('all additional families persist real memories privately and preserve typed outcomes', async t => {
  const owner = await fixture(); const other = await fixture();
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ data: `01/${String(i + 1).padStart(2, '0')}/2025`, valor: '0' })))));
  for (const input of familyExamples) {
    const saved = await saveCalculation(owner.context, { title: `Memória ${input.kind}`, expectedVersion: 0, input, idempotencyKey: randomUUID() });
    const original = await getCalculation(owner.context, { id: saved.id, version: 1 });
    assert.deepEqual(original.result, saved.result);
    assert.equal(original.input.kind, input.kind);
    await assert.rejects(getCalculation(other.context, { id: saved.id }), { code: 'NOT_FOUND' });
  }
  assert.equal((await listCalculations(owner.context, {})).total, 9);
});
