import assert from 'node:assert/strict';
import test from 'node:test';
import type { DatasetExample, SavedReview } from '../src/lib/dataset-review/contracts';
import {
  approveVerdict, editStats, exampleTitle, filterQueue, firstPendingId, initialReviewForm, neighborId, nextPendingId,
  progressBreakdown, reviewProgress, shortcutFor, splitThink,
} from '../src/lib/dataset-review/queue';

const example = (id: string, task: DatasetExample['task'], assistant = 'resposta'): DatasetExample => ({
  id, task, area: 'Civil', tipoPeca: 'petição inicial', system: '', user: 'pedido', assistant,
});
const review = (exampleId: string, verdict: SavedReview['verdict']): SavedReview => ({
  exampleId, verdict, scores: { legal: 4, fidelity: 4, structure: 4, writing: 4, usefulness: 4 },
  issueTags: [], thinkRating: 'adequate', confidence: 'high', correctedAssistant: '', comments: '',
  version: 1, updatedAt: '2026-10-24T00:00:00Z',
});

const examples = [example('a', 'GERAR'), example('b', 'GERAR'), example('c', 'REVISAR'), example('d', 'RESUMIR')];
const order = examples.map(item => item.id);

test('revisão de exemplos: título humano deixa o id como detalhe', () => {
  assert.equal(exampleTitle(examples[0]), 'Petição inicial · Civil');
});

test('revisão de exemplos: progresso conta só exemplos existentes, um por exemplo', () => {
  const progress = reviewProgress(examples, [
    review('a', 'approved'), review('b', 'approved_with_corrections'), review('c', 'rejected'), review('fantasma', 'approved'),
  ]);
  assert.deepEqual(progress, { total: 4, reviewed: 3, pending: 1, percent: 75, approved: 1, corrected: 1, rejected: 1, done: false });
  assert.equal(reviewProgress(examples, order.map(id => review(id, 'approved'))).done, true);
  assert.deepEqual(reviewProgress([], []), { total: 0, reviewed: 0, pending: 0, percent: 0, approved: 0, corrected: 0, rejected: 0, done: false });
});

test('revisão de exemplos: resumo do progresso omite zeros e flexiona o plural', () => {
  assert.equal(progressBreakdown({ approved: 0, corrected: 0, rejected: 0 }), '');
  assert.equal(progressBreakdown({ approved: 1, corrected: 1, rejected: 1 }), '1 aprovado · 1 com correção · 1 reprovado');
  assert.equal(progressBreakdown({ approved: 3, corrected: 2, rejected: 0 }), '3 aprovados · 2 com correções');
});

test('revisão de exemplos: o próximo pendente pula revisados, dá a volta e nunca repete o atual', () => {
  assert.equal(nextPendingId(order, new Set(['a', 'b']), 'a'), 'c');
  assert.equal(nextPendingId(order, new Set(['a', 'c', 'd']), 'd'), 'b');
  assert.equal(nextPendingId(order, new Set(['b', 'c', 'd']), 'a'), undefined);
  assert.equal(nextPendingId(order, new Set(order), 'b'), undefined);
  assert.equal(nextPendingId(order, new Set(['a']), 'fora'), 'b');
  assert.equal(nextPendingId([], new Set(), 'a'), undefined);
});

test('revisão de exemplos: começa no primeiro pendente, ou no primeiro item se tudo foi revisado', () => {
  assert.equal(firstPendingId(order, new Set(['a', 'b'])), 'c');
  assert.equal(firstPendingId(order, new Set(order)), 'a');
  assert.equal(firstPendingId([], new Set()), undefined);
});

test('revisão de exemplos: anterior e próximo não dão a volta', () => {
  assert.equal(neighborId(order, 'b', 1), 'c');
  assert.equal(neighborId(order, 'b', -1), 'a');
  assert.equal(neighborId(order, 'a', -1), undefined);
  assert.equal(neighborId(order, 'd', 1), undefined);
  assert.equal(neighborId(order, 'fora', 1), 'a');
  assert.equal(neighborId(order, 'fora', -1), 'd');
});

test('revisão de exemplos: filtros combinam tarefa e status', () => {
  const reviewed = new Set(['a', 'c']);
  const ids = (filters: Parameters<typeof filterQueue>[2]) => filterQueue(examples, reviewed, filters).map(item => item.id);
  assert.deepEqual(ids({ task: 'all', status: 'all' }), order);
  assert.deepEqual(ids({ task: 'all', status: 'pending' }), ['b', 'd']);
  assert.deepEqual(ids({ task: 'all', status: 'done' }), ['a', 'c']);
  assert.deepEqual(ids({ task: 'GERAR', status: 'pending' }), ['b']);
  assert.deepEqual(ids({ task: 'RESUMIR', status: 'done' }), []);
});

test('revisão de exemplos: estatística da correção ignora o que não mudou', () => {
  assert.deepEqual(editStats('texto igual', 'texto igual'), { changed: false, changedChars: 0 });
  assert.equal(editStats('texto igual\r\n', 'texto igual\n\n').changed, false);
  assert.deepEqual(editStats('abc def ghi', 'abc XYZW ghi'), { changed: true, changedChars: 4 });
  assert.deepEqual(editStats('abc', ''), { changed: true, changedChars: 3 });
});

test('revisão de exemplos: aprovar com texto alterado vira aprovação com correções', () => {
  assert.equal(approveVerdict('x', 'x'), 'approved');
  assert.equal(approveVerdict('x', 'y'), 'approved_with_corrections');
});

test('revisão de exemplos: separa o planejamento da resposta', () => {
  assert.deepEqual(splitThink('<think>\nplano\n</think>\n\nCorpo'), { think: 'plano', body: 'Corpo' });
  assert.deepEqual(splitThink('Só corpo'), { think: '', body: 'Só corpo' });
});

test('revisão de exemplos: formulário inicial usa os neutros ou a revisão salva', () => {
  const withThink = example('a', 'GERAR', '<think>plano</think>\nCorpo');
  const fresh = initialReviewForm(withThink);
  assert.equal(fresh.exampleId, 'a');
  assert.equal(fresh.thinkRating, 'adequate');
  assert.equal(fresh.correctedAssistant, withThink.assistant);
  assert.deepEqual(fresh.scores, { legal: 3, fidelity: 3, structure: 3, writing: 3, usefulness: 3 });
  assert.equal(initialReviewForm(example('b', 'GERAR')).thinkRating, 'not_applicable');
  const saved = { ...review('a', 'approved_with_corrections'), correctedAssistant: 'minha versão', comments: 'nota' };
  const again = initialReviewForm(withThink, saved);
  assert.equal(again.verdict, 'approved_with_corrections');
  assert.equal(again.correctedAssistant, 'minha versão');
  assert.equal(again.comments, 'nota');
  assert.equal(initialReviewForm(withThink, { ...saved, correctedAssistant: '' }).correctedAssistant, withThink.assistant);
});

test('revisão de exemplos: atalhos valem fora de campos e só Ctrl/Cmd+Enter vale digitando', () => {
  const key = (value: string, extra: Partial<Parameters<typeof shortcutFor>[0]> = {}) =>
    shortcutFor({ key: value, ctrlKey: false, metaKey: false, altKey: false, typing: false, ...extra });
  assert.equal(key('j'), 'next');
  assert.equal(key('K'), 'previous');
  assert.equal(key('a'), 'approve');
  assert.equal(key('c'), 'correct');
  assert.equal(key('r'), 'reject');
  assert.equal(key('d'), 'details');
  assert.equal(key('p'), 'prompt');
  assert.equal(key('Escape'), 'cancel');
  assert.equal(key('x'), null);
  assert.equal(key('a', { typing: true }), null);
  assert.equal(key('Escape', { typing: true }), null);
  assert.equal(key('a', { ctrlKey: true }), null);
  assert.equal(key('Enter', { typing: true, ctrlKey: true }), 'save');
  assert.equal(key('Enter', { metaKey: true }), 'save');
  assert.equal(key('Enter'), null);
});
