import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStoredTabs, tabOf, titleOf } from '../src/components/shell/canvas-tabs';
import { currentHref, financeHref, legacyHonorariosHref } from '../src/lib/office-routes';

test('tabs saved with the old Escritório addresses come back at the new ones', () => {
  const saved = JSON.stringify([{ href: '/app/agenda?view=tasks' }, { href: '/app/agenda?view=associates' }, { href: '/app/agenda/clients/c1', described: { pathname: '/app/agenda/clients/c1', title: 'Maria', subject: { kind: 'module', slug: 'agenda', title: 'Maria' } } }]);
  const tabs = parseStoredTabs(saved);
  assert.deepEqual(tabs.map(tab => tab.href), ['/app/calendar?view=tasks', '/app/office?view=associates', '/app/office/clients/c1']);
  assert.deepEqual(tabs.map(tabOf), ['calendar', 'office', 'office']);
  assert.equal(titleOf(tabs[2]), 'Cliente');
});

test('financeHref omits the default overview view and legacyHonorariosHref maps old addresses into Financeiro', () => {
  assert.equal(financeHref(), '/app/finance');
  assert.equal(financeHref('overview'), '/app/finance');
  assert.equal(financeHref('entries', { custas: '1' }), '/app/finance?view=entries&custas=1');
  assert.equal(financeHref('honorarios', { agreementId: 'a1' }), '/app/finance?view=honorarios&agreementId=a1');

  assert.equal(legacyHonorariosHref('/app/honorarios'), '/app/finance?view=honorarios');
  assert.equal(legacyHonorariosHref('/app/honorarios?clientId=c1&agreementId=a1&ignored=x'), '/app/finance?view=honorarios&clientId=c1&agreementId=a1');
  assert.equal(legacyHonorariosHref('/app/honorarios/propostas?clientId=c1'), '/app/finance/propostas?clientId=c1');
  assert.equal(legacyHonorariosHref('/app/finance'), null);
  assert.equal(currentHref('/app/honorarios?novo=1'), '/app/finance?view=honorarios&novo=1');

  const tabs = parseStoredTabs(JSON.stringify([{ href: '/app/honorarios?agreementId=a1' }, { href: '/app/honorarios/propostas' }]));
  assert.deepEqual(tabs.map(tab => tab.href), ['/app/finance?view=honorarios&agreementId=a1', '/app/finance/propostas']);
  assert.deepEqual(tabs.map(tabOf), ['finance', 'finance']);
});
