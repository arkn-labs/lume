import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalTitle, buildPlan, planSummary, showsPlan, splitSummary, toolStepsOf, type PlanPart } from '../src/components/lume-panel/plan';

const tool = (callId: string, name: string, summary: string, extra: Record<string, unknown> = {}): PlanPart =>
  ({ name: 'tool', data: { callId, name, summary, state: 'completed', ...extra } });

test('lume plan: an approval waits for the person until decided', () => {
  const approval: PlanPart = { name: 'approval', data: { approvalId: 'p1', capability: 'k5_whatsapp_send', state: 'pending', summary: 'Enviar para Felipe no WhatsApp:\nOlá, Felipe!' } };
  const pending = buildPlan([tool('a', 'k5_crm_list_clients', 'Consultou os clientes: Felipe'), approval]);
  assert.deepEqual(pending.steps[1], { id: 'p1', module: 'whatsapp', title: 'Enviar para Felipe no WhatsApp', detail: 'Precisa de você: confirme abaixo', state: 'needs' });
  assert.equal(planSummary(pending), '1 de 2 concluídas · 1 precisa de você');
  const confirmed = buildPlan([approval], { decisions: new Map([['p1', { state: 'confirmed' as const, result: 'Mensagem enviada' }]]) });
  assert.deepEqual([confirmed.steps[0].state, confirmed.steps[0].detail], ['done', 'Confirmado · Mensagem enviada']);
});

test('lume plan: the running step comes last and does not count toward showing the card', () => {
  const plan = buildPlan([tool('a', 'k5_vault_list_cases', 'Consultou o Cofre: 3 casos')], { running: 'Atualizando a Agenda…' });
  assert.deepEqual(plan.steps.at(-1), { id: 'running', module: 'agenda', title: 'Atualizando a Agenda…', detail: '', state: 'running' });
  assert.equal(showsPlan(plan), false);
});

test('lume plan: summaries and approval titles', () => {
  assert.deepEqual(splitSummary('Criou a reunião: Revisar, quinta: 10:00'), { title: 'Criou a reunião', detail: 'Revisar, quinta: 10:00' });
  assert.equal(approvalTitle('\nExcluir o caso Silva:\n'), 'Excluir o caso Silva');
  assert.equal(approvalTitle('x'.repeat(120)).length, 88);
});

test('lume plan: tool steps follow their approval, once per call', () => {
  const parts: PlanPart[] = [
    { name: 'tool', data: { callId: 'c1', name: 'k5_whatsapp_send', summary: 'Enviar mensagem', state: 'awaiting_approval', approvalId: 'p1', href: '/app/whatsapp' } },
    { name: 'tool', data: { callId: 'c2', name: 'k5_vault_list_cases', summary: 'Consultou o Cofre', state: 'running', canvasAction: 'touch' } },
    { name: 'tool', data: { callId: 'c2', name: 'k5_vault_list_cases', summary: 'Consultou o Cofre: 3 casos', state: 'completed', canvasAction: 'touch' } },
    { name: 'tool', data: { callId: 'c3', name: 'k5_ui_plumbing', state: 'completed' } },
    { name: 'approval', data: { approvalId: 'p1', state: 'confirmed', summary: 'Enviar mensagem' } },
  ];
  assert.deepEqual(toolStepsOf(parts), [
    { callId: 'c1', name: 'k5_whatsapp_send', summary: 'Ação confirmada.', state: 'completed', href: '/app/whatsapp', canvasAction: undefined },
    { callId: 'c2', name: 'k5_vault_list_cases', summary: 'Consultou o Cofre: 3 casos', state: 'completed', href: undefined, canvasAction: 'touch' },
  ]);
});
