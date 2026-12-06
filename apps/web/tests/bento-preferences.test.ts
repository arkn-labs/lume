import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BENTO_CARDS,
  BENTO_STORAGE_KEY,
  DEFAULT_BENTO_PREFERENCES,
  isDefaultBentoPreferences,
  parseBentoPreferences,
  readBentoPreferences,
  serializeBentoPreferences,
  visibleBentoCount,
} from '../src/components/inicio/bento-preferences';

test('DEFAULT_BENTO_PREFERENCES enables every registered Horizon bento card', () => {
  assert.equal(visibleBentoCount(DEFAULT_BENTO_PREFERENCES), BENTO_CARDS.length);
  assert.equal(isDefaultBentoPreferences(DEFAULT_BENTO_PREFERENCES), true);
  for (const card of BENTO_CARDS) {
    assert.equal(DEFAULT_BENTO_PREFERENCES[card.id], true);
  }
});

test('parseBentoPreferences handles null, malformed JSON, and partial overrides safely', () => {
  assert.deepEqual(parseBentoPreferences(null), { ...DEFAULT_BENTO_PREFERENCES });
  assert.deepEqual(parseBentoPreferences('{invalid'), { ...DEFAULT_BENTO_PREFERENCES });
  assert.deepEqual(parseBentoPreferences('[]'), { ...DEFAULT_BENTO_PREFERENCES });

  const parsed = parseBentoPreferences(JSON.stringify({ alerts: false, cases: false, unknown: false }));
  assert.equal(parsed.alerts, false);
  assert.equal(parsed.cases, false);
  assert.equal(parsed.working, true);
  assert.equal(parsed.needs, true);
  assert.equal(visibleBentoCount(parsed), BENTO_CARDS.length - 2);
  assert.equal(isDefaultBentoPreferences(parsed), false);
});

test('serializeBentoPreferences round-trips through readBentoPreferences with custom storage', () => {
  const custom = { ...DEFAULT_BENTO_PREFERENCES, recents: false, alerts: false };
  const serialized = serializeBentoPreferences(custom);
  const store = new Map<string, string>([[BENTO_STORAGE_KEY, serialized]]);
  const restored = readBentoPreferences({ getItem: (key) => store.get(key) ?? null });
  assert.deepEqual(restored, custom);
});
