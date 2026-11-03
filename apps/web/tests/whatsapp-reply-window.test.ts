import assert from 'node:assert/strict';
import test from 'node:test';
import { replyWindowLabel } from '../src/components/whatsapp/client';

const now = Date.parse('2026-11-03T12:00:00Z');
const hoursAhead = (hours: number) => new Date(now + hours * 3_600_000).toISOString();

test('the reply window counts the hours left and says when it closed', () => {
  assert.equal(replyWindowLabel(hoursAhead(5.5), now), 'Você pode responder por mais 5 horas');
  assert.equal(replyWindowLabel(hoursAhead(1), now), 'Você pode responder por mais 1 hora');
  assert.equal(replyWindowLabel(hoursAhead(0.5), now), 'Você pode responder por menos de 1 hora');
  assert.equal(replyWindowLabel(hoursAhead(-1), now), 'Prazo de resposta encerrado');
  assert.equal(replyWindowLabel(null, now), 'Prazo de resposta encerrado');
});
