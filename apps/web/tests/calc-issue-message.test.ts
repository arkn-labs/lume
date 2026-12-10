import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculationInput } from '../src/lib/calc/contracts';
import { issueFields, issueSummary } from '../src/lib/calc/issue-message';

const tax = { kind: 'tax', operation: 'debt', asOf: '2026-01-10', principalCents: 10_000, originOn: '2025-01-10', moraStart: '2025-01-11', legalBasis: 'IRPJ, 1º trimestre de 2025' };

test('a rule that belongs to no single field reaches the person in its own words', () => {
  const refused = calculationInput.safeParse({ ...tax, moraStart: '2025-01-10' });
  assert.equal(refused.success, false);
  const { fields, general } = issueFields(refused.error!.issues);
  assert.deepEqual(fields, {});
  assert.match(general, /A mora do débito começa após o vencimento/);
  assert.equal(issueSummary(general, fields), general);
});

test('a schema refusal names its field and says what is expected, in pt-BR', () => {
  const refused = calculationInput.safeParse({ ...tax, principalCents: 0, legalBasis: 'IR', originOn: '2025-13-45', moraStart: '2025-13-46' });
  assert.equal(refused.success, false);
  const { fields, general } = issueFields(refused.error!.issues);
  assert.equal(fields.principalCents, 'Use um valor maior que R$ 0,00.');
  assert.equal(fields.legalBasis, 'Escreva pelo menos 5 caracteres.');
  assert.equal(fields.originOn, 'Informe uma data válida.');
  assert.equal(general, '');
  assert.equal(issueSummary(general, fields), 'Confira os 4 campos marcados em vermelho.');
});

test('the server strips its envelope from the path and keeps a sentence written for the rule', () => {
  const refused = calculationInput.safeParse({ kind: 'revision', principalCents: 10_000, contractualMonthlyPercent: '2,5', alternativeMonthlyPercent: '1.5', installments: 12, paidInstallments: 0, system: 'price', rateSource: 'Contrato 123, BCB' });
  assert.equal(refused.success, false);
  const issues = refused.error!.issues.map(issue => ({ ...issue, path: ['input', ...issue.path] }));
  const { fields } = issueFields(issues, /^input(\.|$)/);
  assert.deepEqual(fields, { contractualMonthlyPercent: 'Informe uma taxa entre 0 e 100, com até seis casas decimais.' });
});
