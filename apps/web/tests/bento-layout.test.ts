import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_BENTO_LAYOUT, isDefaultBentoArrangement, moveBentoCard, nearestBentoSpan, parseBentoLayout, stepBentoCard, stepBentoSpan } from '../src/components/inicio/bento-layout';

test('a saved layout keeps what is valid and falls back for the rest', () => {
  assert.equal(parseBentoLayout(null), DEFAULT_BENTO_LAYOUT);
  assert.equal(parseBentoLayout('not json'), DEFAULT_BENTO_LAYOUT);
  const layout = parseBentoLayout(JSON.stringify({ view: 'cards', order: ['alerts', 'unknown', 'alerts', 'needs'], spans: { needs: 6, alerts: 5, working: 'wide' } }));
  assert.equal(layout.view, 'cards');
  assert.deepEqual(layout.order.slice(0, 2), ['alerts', 'needs']);
  // Every card is still there once, the unsaved ones after the saved.
  assert.deepEqual([...layout.order].sort(), [...DEFAULT_BENTO_LAYOUT.order].sort());
  assert.equal(layout.spans.needs, 6);
  assert.equal(layout.spans.alerts, DEFAULT_BENTO_LAYOUT.spans.alerts);
  assert.equal(layout.spans.working, DEFAULT_BENTO_LAYOUT.spans.working);
  assert.equal(parseBentoLayout(JSON.stringify({ view: 'sideways' })).view, 'split');
  assert.equal(isDefaultBentoArrangement(parseBentoLayout(JSON.stringify({ view: 'compose' }))), true);
  assert.equal(isDefaultBentoArrangement(layout), false);
});

test('a card dropped on another takes its place', () => {
  const order = ['working', 'needs', 'activity', 'agenda'] as const;
  assert.deepEqual(moveBentoCard(order, 'agenda', 'needs'), ['working', 'agenda', 'needs', 'activity']);
  assert.deepEqual(moveBentoCard(order, 'working', 'activity'), ['needs', 'activity', 'working', 'agenda']);
  assert.deepEqual(moveBentoCard(order, 'needs', 'needs'), [...order]);
});

test('a keyboard step skips the cards that are hidden', () => {
  const order = ['working', 'needs', 'activity', 'agenda'] as const;
  const visible = (id: string) => id !== 'needs';
  assert.deepEqual(stepBentoCard(order, 'activity', -1, visible), ['activity', 'working', 'needs', 'agenda']);
  assert.deepEqual(stepBentoCard(order, 'working', -1, visible), [...order]);
  assert.deepEqual(stepBentoCard(order, 'agenda', 1, visible), [...order]);
});

test('widths move one step at a time and a drag snaps to the nearest', () => {
  assert.equal(stepBentoSpan(2, 1), 3);
  assert.equal(stepBentoSpan(6, 1), 6);
  assert.equal(stepBentoSpan(2, -1), 2);
  assert.equal(nearestBentoSpan(0.4), 2);
  assert.equal(nearestBentoSpan(3.4), 3);
  assert.equal(nearestBentoSpan(5.2), 6);
});
