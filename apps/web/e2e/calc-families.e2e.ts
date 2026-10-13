import { z } from 'zod';
import { test } from '@e2e-dev/web';
import { expect, type Screen } from 'e2e';
import { familySchemas } from '../src/lib/calc/family-contracts';
import { calculators, savedCalculation } from '../src/lib/calc/contracts';
import { familyLabels, familyChoices } from '../src/components/calc/family-labels';
import { familyExamples } from '../tests/fixtures/calc-families';
import { ApiSession, uniqueAccount } from './support/accounts';
import { signInWithSession } from './support/sign-in';
import { overflowsHorizontally } from './support/fixtures';

const names: Record<string, string> = { ...familyLabels, description: 'Descrição', dueOn: 'Vencimento', amountCents: 'Valor (R$)', paidOn: 'Data do pagamento', installment: 'Parcela', interest: 'Juros', percent: 'Percentual (%)', source: 'Endereço da fonte oficial', basis: 'Fundamento e base conferidos', month: 'Competência' };
async function fillFields(screen: Screen, schema: z.core.JSONSchema.JSONSchema, raw: unknown, label = '') {
  const variants = schema.oneOf ?? schema.anyOf;
  if (variants) {
    const present = variants.find(value => value.type !== 'null');
    if (variants.some(value => value.type === 'null') && present) { if (raw === null) return; await screen.getByLabel(`Informar ${label.toLowerCase()}`, { exact: true }).check(); return fillFields(screen, present, raw, label); }
    const value = z.record(z.string(), z.unknown()).parse(raw);
    const index = variants.findIndex(variant => typeof variant.properties?.kind === 'object' && (variant.properties.kind.const === value.kind || variant.properties.kind.enum?.some(choice => choice === value.kind)));
    await screen.getByLabel(`${label} modalidade`, { exact: true }).selectOption({ index });
    return fillFields(screen, variants[index], raw, label);
  }
  if (schema.type === 'object') {
    const value = z.record(z.string(), z.unknown()).parse(raw);
    for (const [key, field] of Object.entries(schema.properties ?? {})) {
      if (key === 'kind' || typeof field !== 'object' || value[key] === undefined) continue;
      const name = names[key]; if (!name) throw new Error(`Rótulo do teste ausente: ${key}`);
      if (!schema.required?.includes(key)) await screen.getByLabel(`Informar ${name.toLowerCase()}`, { exact: true }).check();
      await fillFields(screen, field, value[key], label ? `${label}: ${name}` : name);
    } return;
  }
  if (schema.type === 'array' && typeof schema.items === 'object' && !Array.isArray(schema.items)) {
    const values = z.array(z.unknown()).parse(raw);
    for (let i = schema.minItems ?? 0; i < values.length; i++) await screen.getByRole('button', `Adicionar ${label.toLowerCase()}`, { exact: true }).tap();
    for (const [i, value] of values.entries()) await fillFields(screen, schema.items, value, `${label} ${i + 1}`);
    return;
  }
  if (schema.const !== undefined) return;
  if (schema.type === 'boolean') { if (raw) await screen.getByLabel(label, { exact: true }).check(); return; }
  if (schema.enum) { await screen.getByLabel(label, { exact: true }).selectOption({ value: String(raw) }); return; }
  const value = label.endsWith('(R$)') && typeof raw === 'number' ? (raw / 100).toFixed(2).replace('.', ',') : String(raw);
  await screen.getByLabel(label, { exact: true }).fill(value);
}

test('Calc: nove famílias com memória salva, unidades penais e formulários no celular', { timeout: 360_000 }, async ({ app, screen, browser }) => {
  const api = await new ApiSession(app.baseUrl!).signIn(uniqueAccount('CalcFamilias'));
  await signInWithSession({ app, screen, browser }, api);
  const expected = ['12.000,00', '500.000,00', '185,90', '149,30', '200,00', '294,93', '0,00', '28/08/2025', '700 dias'];
  for (const [i, original] of familyExamples.entries()) {
    const input = original.kind === 'inss-refund' ? { ...original, regime: 'ordinary', index: 'none' } : original.kind === 'fgts-history' ? { ...original, asOf: '2025-01-01' } : original;
    await app.open('/app/calc');
    const calculator = calculators.find(value => value.kind === input.kind); const schema = familySchemas.find(value => value.shape.kind.value === input.kind);
    if (!calculator || !schema) throw new Error('Família não disponível.');
    await screen.getByRole('button', new RegExp(`^${calculator.name}`)).tap();
    await fillFields(screen, z.toJSONSchema(schema, { io: 'input' }), input);
    if (i % 2 === 0) await browser.setViewport({ width: 390, height: 844 });
    await screen.getByRole('button', 'Salvar cálculo', { exact: true }).tap();
    await expect(screen.getByTestId('calc-total')).toContainText(expected[i]);
    expect(await browser.evaluate(overflowsHorizontally)).toBe(false);
    await app.screenshot(`calc-${input.kind}-${i % 2 === 0 ? 'mobile' : 'desktop'}`);
    const response = await api.json('/api/calc/list', { json: { query: calculator.name } });
    const listed = z.object({ items: z.array(z.object({ id: z.string() })) }).parse(response);
    const saved = savedCalculation.parse(await api.json('/api/calc/get', { json: { id: listed.items[0].id } }));
    expect(saved.input.kind).toBe(input.kind);
    await browser.setViewport({ width: 1280, height: 844 });
  }
  expect(Object.keys(familyChoices).length).toBeGreaterThan(0);
});
