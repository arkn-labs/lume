import assert from 'node:assert/strict';
import { test } from 'node:test';
import { APPROVAL_STATE_LABELS, approvalOutcome, approvalSummary, type ApprovalState } from '@k5/contracts/chat-approval-state';

const RAW_STATE = /\b(pending|confirmed|cancelled|failed|in_progress|completed)\b/;

test('each card state reads in Portuguese', () => {
  const expected: Record<ApprovalState, string> = {
    pending: 'Aguardando sua confirmação',
    confirmed: 'Confirmado',
    cancelled: 'Cancelado',
    failed: 'Não concluído',
  };
  assert.deepEqual(APPROVAL_STATE_LABELS, expected);
  for (const state of Object.keys(expected) as ApprovalState[]) {
    const line = approvalOutcome(state);
    assert.equal(line, expected[state]);
    assert.doesNotMatch(line, RAW_STATE);
  }
});

test('the state comes before what the server said, and is not said twice', () => {
  assert.equal(approvalOutcome('pending', 'O Lume só faz isso depois que você confirmar.'), 'Aguardando sua confirmação · O Lume só faz isso depois que você confirmar.');
  assert.equal(approvalOutcome('confirmed', 'Tarefa publicada.'), 'Confirmado · Tarefa publicada.');
  assert.equal(approvalOutcome('cancelled', 'Cancelado. Nada foi alterado.'), 'Cancelado. Nada foi alterado.');
  assert.equal(approvalOutcome('failed', 'Esta autorização expirou. Solicite uma nova ao Lume.'), 'Não concluído · Esta autorização expirou. Solicite uma nova ao Lume.');
});

test('a shared-task card stored with the raw task state reads as the server writes it now', () => {
  const words = { pending: 'A fazer', in_progress: 'Em andamento', completed: 'Concluída', cancelled: 'Cancelada' };
  for (const [raw, word] of Object.entries(words)) {
    const summary = approvalSummary(`Publicar a tarefa compartilhada Protocolar recurso. . Estado ${raw}. Prazo . Responsável sem responsável`);
    assert.equal(summary, `Publicar a tarefa compartilhada Protocolar recurso. Estado ${word}. Sem prazo. Responsável sem responsável`);
    assert.doesNotMatch(summary, RAW_STATE);
  }
  assert.equal(approvalSummary('Publicar a tarefa compartilhada Juntar procuração. Pedir ao cliente. Estado in_progress. Prazo 2026-11-20. Responsável user-1'),
    'Publicar a tarefa compartilhada Juntar procuração. Pedir ao cliente. Estado Em andamento. Prazo 2026-11-20. Responsável user-1');
});

test('a summary already in Portuguese is left as it is', () => {
  const summary = 'Publicar a tarefa compartilhada Juntar procuração. Estado Em andamento. Prazo 2026-11-20. Responsável user-1';
  assert.equal(approvalSummary(summary), summary);
  assert.equal(approvalSummary('Enviar mensagem para ana@lume.test\n\nO estado pending do pedido'), 'Enviar mensagem para ana@lume.test\n\nO estado pending do pedido');
});
