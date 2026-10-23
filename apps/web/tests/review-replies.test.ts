import assert from 'node:assert/strict';
import test from 'node:test';
import { repliesMessage } from '../src/lib/review-replies';

test('the replies go to the Lume together, each with its point, the quoted text and the answer', () => {
  const message = repliesMessage([
    { label: 'Gratuidade', automaticStatus: 'Falta a declaração de hipossuficiência.', quote: 'pede gratuidade', note: ' Anexei a declaração; cite o doc. 3. ' },
    { label: 'Valor da causa', automaticStatus: 'O material não traz o valor.', quote: null, note: 'R$ 10.000,00' },
  ]);
  assert.equal(message, 'Ajuste o documento conforme minhas respostas aos comentários de revisão.\n\n'
    + '1. Gratuidade\nComentário: Falta a declaração de hipossuficiência.\nTrecho: "pede gratuidade"\nMinha resposta: Anexei a declaração; cite o doc. 3.\n\n'
    + '2. Valor da causa\nComentário: O material não traz o valor.\nMinha resposta: R$ 10.000,00');
  assert.ok(repliesMessage(Array.from({ length: 40 }, () => ({ label: 'x', automaticStatus: 'y'.repeat(900), quote: null, note: 'z' }))).length <= 18_000);
});
