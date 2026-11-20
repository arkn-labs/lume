import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalTitle, buildPlan, collapsedPlanSummary, confirmLabel, latestPlanStep, planDefaultExpanded, planNeedsAttention, planProgress, showsPlan, splitSummary, toolStepsOf, turnDocuments, type PlanPart } from '@k5/contracts/chat-plan';

const tool = (callId: string, name: string, summary: string, extra: Record<string, unknown> = {}): PlanPart =>
  ({ name: 'tool', data: { callId, name, summary, state: 'completed', ...extra } });

test('lume plan: an approval waits for the person until decided', () => {
  const approval: PlanPart = { name: 'approval', data: { approvalId: 'p1', capability: 'k5_whatsapp_send', state: 'pending', summary: 'Enviar para Felipe no WhatsApp:\nOlá, Felipe!' } };
  const pending = buildPlan([tool('a', 'k5_crm_list_clients', 'Consultou os clientes: Felipe'), approval]);
  assert.deepEqual(pending.steps[1], { id: 'p1', approvalId: 'p1', module: 'whatsapp', title: 'Enviar para Felipe no WhatsApp', detail: 'Precisa de você: confirme abaixo', state: 'needs' });
  assert.equal(planProgress(pending), '1 de 2 etapas concluídas, 1 precisa de você');
  const confirmed = buildPlan([approval], { decisions: new Map([['p1', { state: 'confirmed' as const, result: 'Mensagem enviada' }]]) });
  assert.deepEqual([confirmed.steps[0].state, confirmed.steps[0].detail], ['done', 'Confirmado. Mensagem enviada']);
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
  // A shared-task card stored before T72 names the task state in Portuguese in the plan too (T88).
  const legacy = approvalTitle('Publicar a tarefa compartilhada Protocolar recurso. . Estado pending. Prazo . Responsável sem responsável');
  assert.match(legacy, /^Publicar a tarefa compartilhada Protocolar recurso\. Estado A fazer\. Sem prazo\. /);
  assert.doesNotMatch(legacy, /pending/);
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

test('lume plan: declared steps wait, real calls mark the first open step of their module', () => {
  const plan: PlanPart = { name: 'plan', data: { steps: [
    { title: 'Ler a contestação e os laudos', module: 'vault' },
    { title: 'Redigir a réplica', module: 'artifacts' },
    { title: 'Agendar a reunião com o cliente', module: 'agenda' },
    { title: 'Avisar o cliente', module: 'whatsapp' },
  ] } };
  const parts = [plan, tool('p', 'k5_ui_plan', 'Planejou os passos'), tool('a', 'k5_vault_get_document', 'Leu o laudo: Laudo técnico.pdf'), tool('b', 'k5_artifacts_draft', 'Redigiu: Réplica', { state: 'running' })];
  const live = buildPlan(parts, { running: 'Redigindo o documento…' });
  assert.deepEqual(live.steps.map(step => [step.title, step.state]), [
    ['Ler a contestação e os laudos', 'done'], ['Redigir a réplica', 'running'], ['Agendar a reunião com o cliente', 'pending'], ['Avisar o cliente', 'pending'],
  ]);
  assert.equal(planProgress(live), '1 de 4 etapas concluídas');
  assert.equal(showsPlan(live), true);
  // Once the turn ends, a declared step nothing reached reads as cancelled; an unforeseen step goes where it happened.
  const ended = buildPlan([...parts.slice(0, 3), tool('b', 'k5_artifacts_draft', 'Redigiu: Réplica'), tool('c', 'k5_calc_run', 'Calculou: correção')]);
  assert.deepEqual(ended.steps.map(step => [step.title, step.state]), [
    ['Ler a contestação e os laudos', 'done'], ['Redigir a réplica', 'done'], ['Calculou', 'done'], ['Agendar a reunião com o cliente', 'cancelled'], ['Avisar o cliente', 'cancelled'],
  ]);
  assert.equal(ended.declared, true);
});

test('lume plan: the collapsed row summarises a declared plan and plain actions', () => {
  const declared: PlanPart = { name: 'plan', data: { steps: [{ title: 'Ler os autos', module: 'vault' }, { title: 'Redigir', module: 'artifacts' }] } };
  const plan = buildPlan([declared, tool('a', 'k5_vault_get_document', 'Leu: autos'), tool('b', 'k5_artifacts_draft', 'Redigiu: minuta')]);
  assert.equal(collapsedPlanSummary(plan), '2 de 2 etapas concluídas');
  const actions = buildPlan([tool('a', 'k5_vault_list_cases', 'Consultou o Cofre'), tool('b', 'k5_calc_run', 'Calculou'), tool('c', 'k5_vault_list_cases', 'Consultou o Cofre: de novo')]);
  assert.equal(actions.declared, false);
  assert.equal(collapsedPlanSummary(actions), '2 ações');
  assert.equal(collapsedPlanSummary(buildPlan([tool('a', 'k5_vault_list_cases', 'Consultou o Cofre')])), '1 ação');
});

test('lume plan: a turn stays open after it ends only when a step failed or needs the person', () => {
  const done = buildPlan([tool('a', 'k5_vault_list_cases', 'Consultou o Cofre')]);
  assert.equal(planNeedsAttention(done), false);
  assert.equal(planDefaultExpanded(done, false), false);
  assert.equal(planDefaultExpanded(done, true), true);
  const failed = buildPlan([tool('a', 'k5_vault_list_cases', 'Consultou o Cofre', { state: 'failed' })]);
  assert.equal(planNeedsAttention(failed), true);
  assert.equal(planDefaultExpanded(failed, false), true);
  assert.equal(collapsedPlanSummary(failed), '1 ação, 1 com falha');
  const approval: PlanPart = { name: 'approval', data: { approvalId: 'p1', capability: 'k5_whatsapp_send', state: 'pending', summary: 'Enviar para Felipe' } };
  const waiting = buildPlan([approval]);
  assert.equal(planNeedsAttention(waiting), true);
  assert.equal(planDefaultExpanded(waiting, false), true);
  assert.equal(collapsedPlanSummary(waiting), '1 ação, 1 precisa de você');
});

test('lume plan: the step shown on its own while running is the running one, else the latest', () => {
  const plan = buildPlan([tool('a', 'k5_vault_list_cases', 'Consultou o Cofre'), tool('b', 'k5_calc_run', 'Calculou', { state: 'running' })]);
  assert.equal(latestPlanStep(plan)?.id, 'b');
  const ended = buildPlan([tool('a', 'k5_vault_list_cases', 'Consultou o Cofre'), tool('b', 'k5_calc_run', 'Calculou')]);
  assert.equal(latestPlanStep(ended)?.id, 'b');
  assert.equal(latestPlanStep(buildPlan([])), null);
});

test('lume plan: unforeseen steps read top to bottom, and modules shown under one name match', () => {
  const plan: PlanPart = { name: 'plan', data: { steps: [
    { title: 'Ler os documentos do caso', module: 'knowledge' },
    { title: 'Redigir a petição', module: 'artifacts' },
  ] } };
  const parts = [plan, tool('s', 'k5_agent_settings_get', 'Consultou as preferências do Sig'), tool('v', 'k5_vault_list_documents', 'Listou documentos do Cofre: 13 documento(s)')];
  // The status line stays out of a declared plan: the card lists only steps.
  const live = buildPlan(parts, { running: 'Pensando…' });
  assert.deepEqual(live.steps.map(step => [step.title, step.state]), [
    ['Consultou as preferências do Sig', 'done'], ['Ler os documentos do caso', 'done'], ['Redigir a petição', 'pending'],
  ]);
  // A call the stream left running reads as interrupted once the turn is over.
  const ended = buildPlan([...parts, tool('d', 'k5_artifacts_draft', 'Redigindo o documento…', { state: 'running' })]);
  assert.deepEqual(ended.steps.map(step => step.state), ['done', 'done', 'cancelled']);
});

test('lume plan: the confirm button names what the action does', () => {
  assert.equal(confirmLabel('k5_gmail_send'), 'Confirmar envio');
  assert.equal(confirmLabel('k5_whatsapp_send'), 'Confirmar envio');
  assert.equal(confirmLabel('k5_vault_delete_document'), 'Confirmar exclusão');
  assert.equal(confirmLabel('k5_agenda_update_activity'), 'Confirmar');
});

test('lume plan: the answer shows each document the turn wrote once, under its title', () => {
  const step = (callId: string, name: string, summary: string, href: string, state = 'completed'): PlanPart => ({ name: 'tool', data: { callId, name, summary, href, state } });
  assert.deepEqual(turnDocuments([
    step('a', 'k5_artifacts_draft', 'Redigiu: Réplica · 2 citações para conferir', '/app/documents/d1'),
    step('b', 'k5_artifacts_edit', 'Editou: Réplica final', '/app/documents/d1'),
    step('c', 'k5_artifacts_get', 'Leu: Outro documento', '/app/documents/d2'),
    step('d', 'k5_artifacts_draft', 'Redigiu: Em andamento', '/app/documents/d3', 'running'),
    step('e', 'k5_case_pages_create', 'Criou: Nota', '/app/vault/cases/c/pages/p'),
  ]), [{ href: '/app/documents/d1', title: 'Réplica final' }]);
});

test('lume plan: what comes after a confirmation waits instead of reading as cancelled', () => {
  const declared: PlanPart = { name: 'plan', data: { steps: [{ title: 'Avisar o cliente', module: 'whatsapp' }, { title: 'Criar a tarefa', module: 'agenda' }] } };
  const approval = (state: string): PlanPart => ({ name: 'approval', data: { approvalId: 'p1', capability: 'k5_whatsapp_send', state, summary: 'Enviar para Felipe' } });
  assert.deepEqual(buildPlan([declared, approval('pending')]).steps.map(step => step.state), ['needs', 'pending']);
  assert.deepEqual(buildPlan([declared, approval('confirmed')]).steps.map(step => step.state), ['done', 'cancelled']);
});
