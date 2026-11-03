import assert from 'node:assert/strict';
import test from 'node:test';
import { totalComposition } from '../src/lib/calc/composition';
import { installmentStatus } from '../src/components/honorarios/status';
import type { CalculationResult } from '../src/lib/calc/contracts';

const row = (label: string, parts: Partial<CalculationResult['rows'][number]>): CalculationResult['rows'][number] => ({ label, date: '', principalCents: 0, correctionCents: 0, interestCents: 0, penaltyCents: 0, paidCents: 0, totalCents: 0, formula: '', ...parts });
const result = (totalCents: number, rows: CalculationResult['rows']) => ({ totalCents, rows }) as CalculationResult;

test('the bar shows the columns that have value when they add up to the total', () => {
  const rows = [row('A', { principalCents: 1000, correctionCents: 200, interestCents: 100, totalCents: 1300 }), row('B', { principalCents: 500, penaltyCents: 50, totalCents: 550 })];
  assert.deepEqual(totalComposition(result(1850, rows)), [{ label: 'Principal', cents: 1500 }, { label: 'Correção', cents: 200 }, { label: 'Juros', cents: 100 }, { label: 'Multa', cents: 50 }]);
});

test('with one column only, the bar shows the largest rows and groups the rest', () => {
  const rows = ['A', 'B', 'C', 'D', 'E'].map((label, index) => row(label, { principalCents: 100 * (index + 1), totalCents: 100 * (index + 1) }));
  assert.deepEqual(totalComposition(result(1500, rows)), [{ label: 'E', cents: 500 }, { label: 'D', cents: 400 }, { label: 'C', cents: 300 }, { label: 'Outras rubricas', cents: 300 }]);
});

test('a rubric worth nothing stays out of the bar', () => {
  const rows = [row('A', { principalCents: 300, totalCents: 300 }), row('B', { principalCents: 100, totalCents: 100 }), row('Deduções', {})];
  assert.deepEqual(totalComposition(result(400, rows)), [{ label: 'A', cents: 300 }, { label: 'B', cents: 100 }]);
});

test('no bar when the parts do not add up, a payment or a discount enters, or the result is not money', () => {
  assert.equal(totalComposition(result(999, [row('A', { principalCents: 500, correctionCents: 100, totalCents: 600 }), row('B', { principalCents: 100, totalCents: 100 })])), null);
  assert.equal(totalComposition(result(500, [row('A', { principalCents: 500, correctionCents: 100, paidCents: 100, totalCents: 500 })])), null);
  assert.equal(totalComposition(result(300, [row('A', { totalCents: 500 }), row('Desconto', { totalCents: -200 })])), null);
  assert.equal(totalComposition(result(100, [row('A', { totalCents: 100, unit: 'days', quantity: 3 }), row('B', { totalCents: 100 })])), null);
  assert.equal(totalComposition(result(0, [])), null);
  assert.equal(totalComposition(result(500, [row('Só uma', { principalCents: 500, totalCents: 500 })])), null);
});

test('an installment says when it is due, in the color of what it risks', () => {
  const today = '2026-11-30';
  assert.deepEqual(installmentStatus({ dueOn: '2026-11-01', overdue: true }, 'pending', today), { tone: 'danger', text: 'Venceu em 01/11' });
  assert.deepEqual(installmentStatus({ dueOn: today, overdue: false }, 'pending', today), { tone: 'warning', text: 'Vence hoje' });
  assert.deepEqual(installmentStatus({ dueOn: '2026-12-01', overdue: false }, 'pending', today), { tone: 'warning', text: 'Vence amanhã' });
  assert.deepEqual(installmentStatus({ dueOn: '2026-12-02', overdue: false }, 'pending', today), { tone: 'muted', text: 'Vence em 02/12' });
  assert.deepEqual(installmentStatus({ dueOn: '2026-11-01', overdue: false }, 'received', today), { tone: 'success', text: 'Recebida, venceu em 01/11' });
  assert.deepEqual(installmentStatus({ dueOn: '2026-11-01', overdue: true }, 'cancelled', today), { tone: 'muted', text: 'Cancelada, vencia em 01/11' });
});
