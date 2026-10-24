import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStoredTabs, tabOf, titleOf } from '../src/components/shell/canvas-tabs';
import { placeOf } from '../src/components/shell/places';
import { canvasModules } from '../src/lib/canvas-protocol';
import { canonicalCanvasHref, moduleResource } from '../src/lib/lume-workspace';
import { appNavigation, calendarSections, officeSections } from '../src/lib/navigation';
import { calendarHref, clientHref, legacyAgendaHref, officeHref, queryOf, taskHref } from '../src/lib/office-routes';

test('each module names its own views, and Convites is part of Associados', () => {
  assert.deepEqual(calendarSections.map(section => section.label), ['Agenda', 'Tarefas']);
  assert.deepEqual(officeSections.map(section => section.label), ['Clientes', 'Associados', 'Atividade']);
  assert.deepEqual(appNavigation.filter(item => item.slug === 'calendar' || item.slug === 'office').map(item => item.label), ['Calendário', 'Escritório']);
  assert.equal(appNavigation.some(item => (item.slug as string) === 'agenda'), false);
});

test('a module opens on its default view, which has no view in its address', () => {
  assert.equal(calendarHref(), '/app/calendar');
  assert.equal(calendarHref('calendar', { activityId: 'a 1' }), '/app/calendar?activityId=a+1');
  assert.equal(calendarHref('tasks', { clientId: 'c', action: 'new' }), '/app/calendar?view=tasks&clientId=c&action=new');
  assert.equal(officeHref(), '/app/office');
  assert.equal(officeHref('associates'), '/app/office?view=associates');
  assert.equal(officeHref('activity', { categoria: 'acesso' }), '/app/office?view=activity&categoria=acesso');
  assert.equal(taskHref('t/1', 'kanban'), '/app/calendar/tasks/t%2F1?from=kanban');
  assert.equal(clientHref('c1'), '/app/office/clients/c1');
  assert.equal(queryOf({ a: '1', b: ['2', '3'], c: undefined }), '?a=1&b=2&b=3');
  assert.equal(queryOf({}), '');
});

test('the old Escritório addresses resolve to the view they moved to', () => {
  const cases: Record<string, string> = {
    '/app/agenda': '/app/calendar?view=tasks',
    '/app/agenda?view=tasks&layout=kanban': '/app/calendar?view=tasks&layout=kanban',
    '/app/agenda?action=new': '/app/calendar?view=tasks&action=new',
    '/app/agenda?clientId=c1&action=new': '/app/calendar?view=tasks&clientId=c1&action=new',
    '/app/agenda?caseId=k1': '/app/calendar?view=tasks&caseId=k1',
    '/app/agenda?activityId=a1': '/app/calendar?view=tasks&activityId=a1',
    '/app/agenda?proposalId=p1': '/app/calendar?view=tasks&proposalId=p1',
    '/app/agenda?view=calendar': '/app/calendar',
    '/app/agenda?view=calendar&activityId=a1': '/app/calendar?activityId=a1',
    '/app/agenda?view=calendar&personalEventId=e1': '/app/calendar?personalEventId=e1',
    '/app/agenda?view=clients': '/app/office',
    '/app/agenda?view=clients&clientId=c1': '/app/office?clientId=c1',
    '/app/agenda?view=associates&associate=u1': '/app/office?view=associates&associate=u1',
    '/app/agenda?view=invites': '/app/office?view=associates',
    '/app/agenda?view=activity&categoria=acesso&dias=7': '/app/office?view=activity&categoria=acesso&dias=7',
    '/app/agenda?view=nope': '/app/calendar?view=tasks',
    '/app/agenda/tasks/t1': '/app/calendar/tasks/t1',
    '/app/agenda/tasks/t1?from=kanban': '/app/calendar/tasks/t1?from=kanban',
    '/app/agenda/clients/c%201': '/app/office/clients/c%201',
  };
  for (const [old, current] of Object.entries(cases)) assert.equal(legacyAgendaHref(old), current, old);
  for (const href of ['/app/calendar', '/app/office', '/app/agendamento', '/app/agenda/other/x', '/app/agenda/tasks', '/app/vault']) assert.equal(legacyAgendaHref(href), null, href);
});

test('the canvas takes an old address as the new one and gives one place one address', () => {
  assert.equal(canonicalCanvasHref('/app/agenda?view=invites&lume=1&__canvas=n'), '/app/office?view=associates');
  assert.equal(canonicalCanvasHref('/app/agenda/clients/c1'), '/app/office/clients/c1');
  assert.equal(canonicalCanvasHref('/app/agenda?view=calendar'), '/app/calendar');
  assert.equal(canonicalCanvasHref('/app/calendar?view=calendar'), '/app/calendar');
  assert.equal(canonicalCanvasHref('/app/office?view=clients'), '/app/office');
  assert.equal(canonicalCanvasHref('/app/calendar?view=tasks'), '/app/calendar?view=tasks');
  assert.deepEqual(moduleResource('/app/agenda?view=tasks'), { kind: 'module', slug: 'calendar', href: '/app/calendar?view=tasks', title: 'Calendário' });
  assert.deepEqual(moduleResource('/app/office/clients/c1'), { kind: 'module', slug: 'office', href: '/app/office/clients/c1', title: 'Escritório' });
});

test('the Lume opens the views by their old module names at their new addresses', () => {
  assert.deepEqual([canvasModules.tarefas.href, canvasModules.agenda.href, canvasModules.clientes.href], ['/app/calendar?view=tasks', '/app/calendar', '/app/office']);
  for (const entry of Object.values(canvasModules)) assert.ok(canonicalCanvasHref(entry.href), entry.href);
});

test('the tab and its place: the module names the tab, the view names the place', () => {
  const place = (href: string) => { const { tab, title } = placeOf(href); return [tab, title]; };
  assert.deepEqual(place('/app/calendar'), ['calendar', 'Calendário']);
  assert.deepEqual(place('/app/calendar?view=tasks'), ['calendar', 'Tarefas']);
  assert.deepEqual(place('/app/calendar/tasks/t1'), ['calendar', 'Tarefa']);
  assert.deepEqual(place('/app/office'), ['office', 'Escritório']);
  assert.deepEqual(place('/app/office?view=associates'), ['office', 'Associados']);
  assert.deepEqual(place('/app/office?view=activity'), ['office', 'Atividade']);
  assert.deepEqual(place('/app/office/clients/c1'), ['office', 'Cliente']);
  assert.deepEqual(place('/app/agenda?view=invites'), ['office', 'Associados']);
  assert.deepEqual(place('/app/agenda/tasks/t1'), ['calendar', 'Tarefa']);
  assert.notEqual(placeOf('/app/calendar').icon, placeOf('/app/office').icon);
});

test('tabs saved with the old Escritório addresses come back at the new ones', () => {
  const saved = JSON.stringify([{ href: '/app/agenda?view=tasks' }, { href: '/app/agenda?view=associates' }, { href: '/app/agenda/clients/c1', described: { pathname: '/app/agenda/clients/c1', title: 'Maria', subject: { kind: 'module', slug: 'agenda', title: 'Maria' } } }]);
  const tabs = parseStoredTabs(saved);
  assert.deepEqual(tabs.map(tab => tab.href), ['/app/calendar?view=tasks', '/app/office?view=associates', '/app/office/clients/c1']);
  assert.deepEqual(tabs.map(tabOf), ['calendar', 'office', 'office']);
  assert.equal(titleOf(tabs[2]), 'Cliente');
});
