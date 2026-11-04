import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectComposerTrigger,
  extendRangeForTrailingSpace,
  mentionsInText,
  rankItems,
  removeMentionFromText,
  replaceTextRange,
  scoreMatch,
} from '@k5/contracts/composer-trigger';
import { workflowsInText } from '../src/lib/chat-workflows';
import type { ChatMention } from '@k5/contracts/chat-mention-contract';

test('detecta menção, comando e fluxo a partir do caret', () => {
  assert.deepEqual(detectComposerTrigger('oi @Sil', 7), { kind: 'mention', query: 'Sil', rangeStart: 3, rangeEnd: 7 });
  assert.deepEqual(detectComposerTrigger('/nov', 4), { kind: 'command', query: 'nov', rangeStart: 0, rangeEnd: 4 });
  assert.deepEqual(detectComposerTrigger('faça $resu', 10), { kind: 'workflow', query: 'resu', rangeStart: 5, rangeEnd: 10 });
  assert.deepEqual(detectComposerTrigger('@', 1), { kind: 'mention', query: '', rangeStart: 0, rangeEnd: 1 });
  assert.deepEqual(detectComposerTrigger('oi\n\t@ab', 7), { kind: 'mention', query: 'ab', rangeStart: 4, rangeEnd: 7 });
});

test('não dispara para e-mails, valores, datas e caminhos', () => {
  assert.equal(detectComposerTrigger('ana@exemplo.com', 15), null);
  assert.equal(detectComposerTrigger('custa R$ 500', 12), null);
  assert.equal(detectComposerTrigger('custa R$500', 11), null);
  assert.equal(detectComposerTrigger('pague $5', 8), null);
  assert.equal(detectComposerTrigger('pague $10k', 10), null);
  assert.equal(detectComposerTrigger('pague $1.500,00', 15), null);
  assert.equal(detectComposerTrigger('em 12/03/2025', 13), null);
  assert.equal(detectComposerTrigger('/a/b', 4), null);
  assert.equal(detectComposerTrigger('valor $5,', 9), null);
});

test('a consulta fecha no primeiro espaço e o caret no meio da palavra limita a consulta', () => {
  assert.equal(detectComposerTrigger('@Silva e', 8), null);
  assert.deepEqual(detectComposerTrigger('@Silva', 3), { kind: 'mention', query: 'Si', rangeStart: 0, rangeEnd: 3 });
  assert.deepEqual(detectComposerTrigger('oi /anexar agora', 10), { kind: 'command', query: 'anexar', rangeStart: 3, rangeEnd: 10 });
  // No meio de um caminho, a palavra completa contém a segunda barra.
  assert.equal(detectComposerTrigger('/a/b', 2), null);
  assert.equal(detectComposerTrigger('fale com @a@b', 13), null);
});

test('replaceTextRange e o espaço final engolido', () => {
  assert.deepEqual(replaceTextRange('oi @Sil fim', 3, 7, '@Silva '), { text: 'oi @Silva  fim', caret: 10 });
  assert.equal(extendRangeForTrailingSpace('oi @Sil fim', 7, '@Silva '), 8);
  assert.equal(extendRangeForTrailingSpace('oi @Sil fim', 7, '@Silva'), 7);
  const end = extendRangeForTrailingSpace('oi @Sil fim', 7, '@Silva ');
  assert.deepEqual(replaceTextRange('oi @Sil fim', 3, end, '@Silva '), { text: 'oi @Silva fim', caret: 10 });
});

test('scoreMatch ordena exato, prefixo, palavra, trecho e fuzzy, sem acentos', () => {
  assert.equal(scoreMatch('Resumo', 'resumo'), 0);
  assert.equal(scoreMatch('Resumo do caso', 'resu'), 2);
  assert.equal(scoreMatch('Resumo do caso', 'caso'), 4);
  assert.equal(scoreMatch('Jurisprudência', 'prud'), 6);
  assert.equal(scoreMatch('Cronologia', 'crnlga'), 100);
  assert.equal(scoreMatch('Resumo', 'xyz'), null);
  assert.equal(scoreMatch('Ação revisional', 'acao'), 2);
  assert.equal(scoreMatch('Ação revisional', 'revisional'), 4);
  const ranked = rankItems(
    [{ label: 'Minuta de peça', description: 'resumo' }, { label: 'Resumo do caso', description: 'síntese' }, { label: 'Cronologia', description: 'fatos' }],
    'resumo',
    { label: (item) => item.label, description: (item) => item.description },
  );
  assert.deepEqual(ranked.map((item) => item.label), ['Resumo do caso', 'Minuta de peça']);
  assert.deepEqual(rankItems([{ label: 'A' }, { label: 'B' }], '', { label: (item) => item.label }).map((item) => item.label), ['A', 'B']);
});

const registry: ChatMention[] = [
  { kind: 'case', id: '1', label: 'Silva vs. Construtora Horizonte' },
  { kind: 'client', id: '2', label: 'José Ávila' },
  { kind: 'client', id: '2', label: 'José Ávila' },
  { kind: 'task', id: '3', label: 'Protocolar' },
];

test('mentionsInText só conta tokens inteiros ainda presentes, sem duplicar', () => {
  assert.deepEqual(mentionsInText('veja @José Ávila e @Protocolar.', registry).map((item) => item.id), ['2', '3']);
  assert.deepEqual(mentionsInText('@Silva vs. Construtora Horizonte, por favor', registry).map((item) => item.id), ['1']);
  assert.deepEqual(mentionsInText('veja @José Ávila) agora', registry).map((item) => item.id), ['2']);
  assert.deepEqual(mentionsInText('veja @José Ávilas agora', registry), []);
  assert.deepEqual(mentionsInText('sem menções', registry), []);
  assert.deepEqual(mentionsInText('@Protocolar @Protocolar', registry).map((item) => item.id), ['3']);
});

test('removeMentionFromText remove o token e um espaço vizinho', () => {
  assert.equal(removeMentionFromText('veja @José Ávila e siga', 'José Ávila'), 'veja e siga');
  assert.equal(removeMentionFromText('@Protocolar agora', 'Protocolar'), 'agora');
  assert.equal(removeMentionFromText('veja @Protocolar', 'Protocolar'), 'veja');
  assert.equal(removeMentionFromText('@Protocolar', 'Protocolar'), '');
  assert.equal(removeMentionFromText('nada aqui', 'Protocolar'), 'nada aqui');
  assert.equal(removeMentionFromText('@José Ávila @José Ávila', 'José Ávila'), '@José Ávila');
});

test('workflowsInText reconhece $id como token inteiro', () => {
  assert.deepEqual(workflowsInText('faça $resumo e depois $prazos.').map((item) => item.id), ['resumo', 'prazos']);
  assert.deepEqual(workflowsInText('$minuta, por favor').map((item) => item.id), ['minuta']);
  assert.deepEqual(workflowsInText('custou $resumos e $5').map((item) => item.id), []);
  assert.deepEqual(workflowsInText('sem fluxo').map((item) => item.id), []);
});
