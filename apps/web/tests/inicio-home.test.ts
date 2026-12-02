import assert from 'node:assert/strict';
import test from 'node:test';
import type { AgendaActivity } from '../src/lib/capabilities/agenda';
import { fileKind, firstName, greeting, relativeWhen } from '../src/components/inicio/drive-recents';
import { needsYou, type NeedSources, type PendingApproval } from '../src/components/inicio/needs-you';
import { dayOf, type JudicialPublication } from '../src/components/inicio/today';
import { weekEnd, weekStrip } from '../src/components/inicio/week';

const day = dayOf(new Date(2026, 9, 28, 10));
const task = (id: string, dueOn: string) => ({ id, kind: 'task', title: `Tarefa ${id}`, dueOn, caseId: null } as unknown as AgendaActivity);
const approval = (id: string, createdAt: string, capabilityName = 'k5_whatsapp_send_message'): PendingApproval =>
  ({ id, capabilityName, conversationId: `c-${id}`, createdAt, expiresAt: '2026-10-28T15:00:00.000Z', module: 'WhatsApp' });
const publication = (id: string, cnjNumber: string) => ({ id, cnjNumber, caseId: null, caseName: null } as unknown as JudicialPublication);
const empty: NeedSources = { tasks: [], caseTasks: [], approvals: [], publications: null, conversations: {} };

test('Precisa de você puts one of each kind first, then fills up to three', () => {
  const cards = needsYou({
    ...empty,
    tasks: [task('t2', day.tomorrow), task('t1', day.today), task('t0', '2026-10-20')],
    approvals: [approval('a1', '2026-10-28T09:00:00Z')],
    publications: [publication('p1', '00000011120268170001'), publication('p2', '00000011120268170001')],
    conversations: { 'c-a1': 'Mensagem para a cliente' },
  }, day, {});
  assert.deepEqual(cards.map(card => card.label), ['Prazo vencido', 'Confirmar envio', '2 publicações hoje']);
  assert.deepEqual(cards.map(card => card.kind), ['late', 'send', 'publications']);
  assert.equal(cards[1].title, 'Mensagem para a cliente');
  assert.deepEqual(cards[1].open, { conversationId: 'c-a1' });
  assert.equal(cards[2].mono, true);
});

test('deadlines after tomorrow stay out, and an empty day has no cards', () => {
  assert.deepEqual(needsYou({ ...empty, tasks: [task('t', '2026-11-05')] }, day, {}), []);
  const cards = needsYou({ ...empty, tasks: [task('a', day.tomorrow), task('b', day.today)] }, day, {});
  assert.deepEqual(cards.map(card => card.label), ['Prazo hoje', 'Prazo amanhã']);
});

test('without Processos open there is no publication card', () => {
  assert.equal(needsYou({ ...empty, publications: null }, day, {}).length, 0);
  assert.equal(needsYou({ ...empty, publications: [] }, day, {}).length, 0);
});

test('an action that sends nothing reads Confirmar ação', () => {
  const [card] = needsYou({ ...empty, approvals: [approval('a', '2026-10-28T09:00:00Z', 'k5_vault_delete_case')] }, day, {});
  assert.equal(card.label, 'Confirmar ação');
  assert.equal(card.title, 'A Justisia aguarda sua confirmação');
});

test('Esta semana runs Monday to Sunday, with late deadlines on today and an amber mark through tomorrow', () => {
  // 28/10/2026 is a Wednesday.
  const week = weekStrip(['2026-10-20', '2026-10-28', '2026-10-29', '2026-10-30', '2026-11-03'], day);
  assert.equal(weekEnd(day), '2026-11-01');
  assert.deepEqual(week.map(item => item.date), ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']);
  assert.deepEqual(week.map(item => item.marks), [[], [], ['late', 'soon'], ['soon'], ['later'], [], []]);
  assert.equal(week[2].today, true);
});

test('on a Sunday the week still ends that day and starts on the Monday before', () => {
  const sunday = dayOf(new Date(2026, 10, 1, 10));
  assert.equal(weekEnd(sunday), '2026-11-01');
  assert.equal(weekStrip([], sunday)[0].date, '2026-10-26');
});

test('file kinds, greeting, first name and short dates', () => {
  assert.equal(fileKind('Contrato.DOCX'), 'doc');
  assert.equal(fileKind('planilha.xlsx'), 'sheet');
  assert.equal(fileKind('foto.jpeg'), 'image');
  assert.equal(fileKind('sem-extensao'), 'file');
  assert.equal(greeting(new Date(2026, 9, 28, 8)), 'Bom dia');
  assert.equal(greeting(new Date(2026, 9, 28, 14)), 'Boa tarde');
  assert.equal(greeting(new Date(2026, 9, 28, 21)), 'Boa noite');
  assert.equal(greeting(new Date(2026, 9, 28, 3)), 'Boa noite');
  // 14:30 UTC is 11:30 in Brasília and 17:30 in Moscow.
  assert.equal(greeting(new Date('2026-10-28T14:30:00Z'), 'America/Sao_Paulo'), 'Bom dia');
  assert.equal(greeting(new Date('2026-10-28T14:30:00Z'), 'Europe/Moscow'), 'Boa tarde');
  assert.equal(firstName('  Ana Maria Souza '), 'Ana');
  const now = new Date(2026, 9, 28, 12);
  assert.equal(relativeWhen(new Date(2026, 9, 28, 11, 55).toISOString(), now), 'há 5 min');
  assert.equal(relativeWhen(new Date(2026, 9, 28, 9).toISOString(), now), 'há 3 h');
  assert.equal(relativeWhen(new Date(2026, 9, 27, 9).toISOString(), now), 'ontem');
  assert.equal(relativeWhen(new Date(2026, 9, 7, 9).toISOString(), now), '07/10');
});
