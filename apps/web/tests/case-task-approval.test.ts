import './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { describeAgentApproval } from '../src/lib/application/agent-approvals';
import type { WorkspaceContext } from '../src/lib/application/context';

const context = {} as WorkspaceContext;

test('the shared task confirmation names its state in Portuguese', async () => {
  const summary = await describeAgentApproval(context, 'k5_case_tasks_create', { title: 'Protocolar recurso', notes: '', status: 'pending', dueOn: null, assigneeId: null });
  assert.equal(summary, 'Publicar a tarefa compartilhada Protocolar recurso. Estado A fazer. Sem prazo. Responsável sem responsável');
  assert.doesNotMatch(summary, /pending/);
});

test('an updated shared task shows each state word, the notes and the deadline', async () => {
  const summary = await describeAgentApproval(context, 'k5_case_tasks_update', { title: 'Juntar procuração', notes: 'Pedir ao cliente', status: 'in_progress', dueOn: '2026-11-20', assigneeId: 'user-1' });
  assert.equal(summary, 'Publicar a tarefa compartilhada Juntar procuração. Pedir ao cliente. Estado Em andamento. Prazo 2026-11-20. Responsável user-1');
});
