import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isTabPinned,
  parsePinnedTabs,
  resolveSwitcherAnchor,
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

test('resolveSwitcherAnchor keeps last non-pinned destination when opening a pinned tab', () => {
  const home = { href: '/app/inicio', label: 'Início' };
  const cofre = { href: '/app/vault', label: 'Cofre' };
  const agenda = { href: '/app/calendar', label: 'Agenda' };

  // From Início -> pinned Agenda: switcher stays on Início.
  assert.deepEqual(
    resolveSwitcherAnchor({
      previous: home,
      current: agenda,
      currentIsPinned: true,
      previousIsPinned: false,
      home,
    }),
    home,
  );

  // From unpinned Cofre -> pinned Agenda: switcher stays on Cofre.
  assert.deepEqual(
    resolveSwitcherAnchor({
      previous: cofre,
      current: agenda,
      currentIsPinned: true,
      previousIsPinned: false,
      home,
    }),
    cofre,
  );

  // If the previous anchor itself becomes pinned, fall back to Início.
  assert.deepEqual(
    resolveSwitcherAnchor({
      previous: cofre,
      current: cofre,
      currentIsPinned: true,
      previousIsPinned: true,
      home,
    }),
    home,
  );

  // Navigating to a new unpinned destination updates the switcher.
  assert.deepEqual(
    resolveSwitcherAnchor({
      previous: home,
      current: cofre,
      currentIsPinned: false,
      previousIsPinned: false,
      home,
    }),
    cofre,
  );
});
