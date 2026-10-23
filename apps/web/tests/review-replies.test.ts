import assert from 'node:assert/strict';
import test from 'node:test';
import { repliesMessage } from '../src/lib/review-replies';

test('the replies go to the Lume together, each with its point, the quoted text and the answer', () => {
  const message = repliesMessage([
    { label: 'Gratuidade', automaticStatus: 'Falta a declaração de hipossuficiência.', quote: 'pede gratuidade', note: ' Anexei a declaração; cite o doc. 3. ', origin: 'lume' },
    { label: 'Valor da causa', automaticStatus: 'O material não traz o valor.', quote: null, note: 'R$ 10.000,00', origin: 'lume' },
    { label: 'Seu comentário', automaticStatus: 'Troque por dia 10.', quote: 'dia 5', note: 'Troque por dia 10.', origin: 'person' },
  ]);
  assert.equal(message, 'Ajuste o documento conforme minhas respostas e meus comentários de revisão.\n\n'
    + '1. Gratuidade\nComentário: Falta a declaração de hipossuficiência.\nTrecho: "pede gratuidade"\nMinha resposta: Anexei a declaração; cite o doc. 3.\n\n'
    + '2. Valor da causa\nComentário: O material não traz o valor.\nMinha resposta: R$ 10.000,00\n\n'
    + '3. Meu comentário\nTrecho: "dia 5"\nPedido: Troque por dia 10.');
  assert.ok(repliesMessage(Array.from({ length: 40 }, () => ({ label: 'x', automaticStatus: 'y'.repeat(900), quote: null, note: 'z', origin: 'lume' as const }))).length <= 18_000);
});
