import assert from 'node:assert/strict';
import test from 'node:test';
import { dayOf, initials, publicationRows, todayItems, updatedLabel, type JudicialPublication } from '../src/components/inicio/today';
import type { AgendaActivity } from '../src/lib/capabilities/agenda';
import type { HonorarioInstallment } from '../src/lib/honorarios/contracts';

const now = new Date(2026, 9, 6, 10, 30);
const day = dayOf(now);

function activity(overrides: Partial<AgendaActivity>): AgendaActivity {
  return { id: 'a', kind: 'task', title: 'Atividade', status: 'pending', notes: '', dueOn: null, startsAt: null, endsAt: null, caseId: null, clientId: null, assigneeId: null, version: 1, createdAt: '', updatedAt: '', ...overrides };
}

function fee(overrides: Partial<HonorarioInstallment>): HonorarioInstallment {
  return { id: 'f', agreementId: 'g', number: 3, installmentCount: 10, clientId: 'c', clientName: 'Felipe Antunes da Silva', caseId: null, caseName: null, title: 'Honorários', dueOn: '2026-10-07', amountCents: 150000, receivedCents: 0, pendingCents: 150000, status: 'pending', overdue: false, canManage: true, origin: 'fee', ...overrides };
}

const publication = (overrides: Partial<JudicialPublication>): JudicialPublication => ({
  id: 'p', installationId: 'djen', courtCode: 'DJEN', courtName: 'Diário de Justiça Eletrônico Nacional', linkId: null, caseId: null, caseName: null,
  cnjNumber: '00010507620255060104', edition: null, page: null, madeAvailableOn: '2026-10-06', publishedOn: null, revisionKind: 'original',
  supersedesId: null, collectedAt: '2026-10-06T05:51:00.000Z', courtAcronym: 'TRT6', organName: 'CEJUSC Olinda',
  className: 'AçãO TRABALHISTA - RITO ORDINáRIO', communicationKind: 'Intimação', documentKind: 'Notificação', excerpt: '', ...overrides,
});

test('Hoje puts the urgent items first, then follows the day', () => {
  const items = todayItems({
    tasks: [activity({ id: 'today', title: 'Revisar quadro de credores', dueOn: '2026-10-06', caseId: 'k' }), activity({ id: 'late', title: 'Réplica', dueOn: '2026-10-02' })],
    caseTasks: [{ id: 'shared', caseId: 'k', caseName: 'Execução fiscal', title: 'Juntar procuração', dueOn: '2026-10-05' }],
    meetings: [activity({ id: 'meet', kind: 'meeting', title: 'Reunião com Felipe', startsAt: new Date(2026, 9, 6, 15).toISOString(), endsAt: new Date(2026, 9, 6, 16).toISOString() })],
    fees: [fee({}), fee({ id: 'later', dueOn: '2026-10-20' })],
  }, day, { k: 'Execução fiscal' });
  assert.deepEqual(items.map((item) => [item.key, item.when, item.urgent]), [
    ['task:late', '02/10', 'Vencida'],
    ['case-task:shared', '05/10', 'Vencida'],
    ['meeting:meet', '15:00', null],
    ['task:today', 'hoje', null],
    ['fee:f', '07/10', null],
  ]);
  assert.equal(items[3].detail, 'Execução fiscal');
  assert.equal(items[4].title, 'Parcela 3 de 10 vence amanhã');
  assert.match(items[4].detail ?? '', /^Felipe Antunes da Silva · R\$\s1\.500,00$/);
  assert.equal(items[0].href, '/app/calendar/tasks/late');
  assert.equal(items[1].href, '/app/vault/cases/k?section=tasks&task=shared', 'a shared case task opens in its case');
});

test('a task without a date stays out of Hoje', () => {
  assert.deepEqual(todayItems({ tasks: [activity({ dueOn: null })], caseTasks: [], meetings: [], fees: [] }, day, {}), []);
});

test("the day's publications read as one row per proceeding, with its acts and court", () => {
  const rows = publicationRows([
    publication({}),
    publication({ id: 'p2', documentKind: 'Distribuição', communicationKind: 'Lista de distribuição' }),
    publication({ id: 'p3', cnjNumber: '00047816420258172710', courtAcronym: 'TJPE', organName: '2ª Vara Cível da Comarca de Igarassu',
      className: 'ALIMENTOS - LEI ESPECIAL Nº 5.478/68', documentKind: 'Sentença (Outras)', caseId: 'k', caseName: 'Alimentos da Ana' }),
  ]);
  assert.deepEqual(rows.map((row) => [row.title, row.detail, row.count, row.href]), [
    ['Ação trabalhista - rito ordinário', 'Notificação e distribuição · TRT6 · CEJUSC Olinda', 2, '/app/publications?processo=00010507620255060104'],
    ['Alimentos da Ana', 'Sentença · TJPE · 2ª Vara Cível da Comarca de Igarassu', 1, '/app/vault/cases/k'],
  ]);
});

test('times read like the prototype', () => {
  assert.equal(updatedLabel(new Date(2026, 9, 6, 9, 20).toISOString(), now), 'atualizado há 1 h');
  assert.equal(updatedLabel(new Date(2026, 9, 6, 10, 25).toISOString(), now), 'atualizado há 5 min');
  assert.equal(updatedLabel(new Date(2026, 9, 5, 18).toISOString(), now), 'atualizado ontem');
  assert.equal(updatedLabel(new Date(2026, 8, 28).toISOString(), now), 'atualizado em 28/09');
  assert.equal(initials('Helena Mendes da Rocha'), 'HR');
  assert.equal(initials('verificação'), 'VE');
});
