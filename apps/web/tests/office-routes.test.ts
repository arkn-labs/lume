import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStoredTabs, tabOf, titleOf } from '../src/components/shell/canvas-tabs';

test('tabs saved with the old Escritório addresses come back at the new ones', () => {
  const saved = JSON.stringify([{ href: '/app/agenda?view=tasks' }, { href: '/app/agenda?view=associates' }, { href: '/app/agenda/clients/c1', described: { pathname: '/app/agenda/clients/c1', title: 'Maria', subject: { kind: 'module', slug: 'agenda', title: 'Maria' } } }]);
  const tabs = parseStoredTabs(saved);
  assert.deepEqual(tabs.map(tab => tab.href), ['/app/calendar?view=tasks', '/app/office?view=associates', '/app/office/clients/c1']);
  assert.deepEqual(tabs.map(tabOf), ['calendar', 'office', 'office']);
  assert.equal(titleOf(tabs[2]), 'Cliente');
});
