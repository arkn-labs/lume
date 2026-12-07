import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isTabPinned,
  parsePinnedTabs,
  serializePinnedTabs,
  togglePinnedTabList,
} from '../src/components/shell/pinned-tabs';

test('parsePinnedTabs rejects invalid inputs and deduplicates normalized /app/ hrefs', () => {
  assert.deepEqual(parsePinnedTabs(null), []);
  assert.deepEqual(parsePinnedTabs('{bad'), []);
  assert.deepEqual(
    parsePinnedTabs(
      JSON.stringify([
        { href: '/app/vault', label: 'Cofre' },
        { href: '/app/vault', label: 'Cofre duplicado' },
        { href: 'https://evil.test/phish', label: 'Externo' },
        { href: '/app/calendar', label: 'Agenda' },
      ]),
    ),
    [
      { href: '/app/vault', label: 'Cofre' },
      { href: '/app/calendar', label: 'Agenda' },
    ],
  );
});

test('togglePinnedTabList pins and unpins tabs cleanly and round-trips through serializePinnedTabs', () => {
  const afterPin = togglePinnedTabList([], { href: '/app/finance', label: 'Financeiro' });
  assert.equal(isTabPinned(afterPin, '/app/finance'), true);

  const restored = parsePinnedTabs(serializePinnedTabs(afterPin));
  assert.deepEqual(restored, [{ href: '/app/finance', label: 'Financeiro' }]);

  const afterUnpin = togglePinnedTabList(restored, { href: '/app/finance', label: 'Financeiro' });
  assert.equal(isTabPinned(afterUnpin, '/app/finance'), false);
  assert.deepEqual(afterUnpin, []);
});
