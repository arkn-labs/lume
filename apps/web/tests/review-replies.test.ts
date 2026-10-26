import assert from 'node:assert/strict';
import test from 'node:test';
import { repliesMessage, sendState } from '../src/lib/review-replies';

test('Enviar ao Lume counts what waits to be sent and says why nothing can be', () => {
  const own = (decision: 'pending' | 'needs_adjustment' | 'confirmed') => ({ decision, note: 'Troque por dia 10.', origin: 'person' as const });
  const point = (decision: 'pending' | 'in_review' | 'needs_adjustment', note = '') => ({ decision, note, origin: 'lume' as const });

  assert.deepEqual(sendState([own('pending'), point('in_review', 'Anexei a declaração.'), point('pending'), own('confirmed')]), { count: 2, reason: null });
  assert.match(sendState(null).reason ?? '', /carregarem/);
  assert.match(sendState([]).reason ?? '', /Não há comentário aberto/);
  assert.match(sendState([own('confirmed')]).reason ?? '', /Não há comentário aberto/);
  assert.match(sendState([own('needs_adjustment'), point('needs_adjustment', 'ok')]).reason ?? '', /já foram enviados/);
  // A point the Lume raised has nothing to send until the person answers it; a blank reply is no answer.
  assert.match(sendState([point('pending'), point('in_review', '  '), own('needs_adjustment')]).reason ?? '', /Responda um ponto/);
});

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
