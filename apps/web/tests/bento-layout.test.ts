import assert from 'node:assert/strict';
import test from 'node:test';
import { clampBentoHeight, clampBentoSpan, DEFAULT_BENTO_LAYOUT, isDefaultBentoArrangement, moveBentoCard, parseBentoLayout, stepBentoCard, stepInicioView } from '../src/components/inicio/bento-layout';

test('a saved layout keeps what is valid and falls back for the rest', () => {
  assert.equal(parseBentoLayout(null), DEFAULT_BENTO_LAYOUT);
  assert.equal(parseBentoLayout('not json'), DEFAULT_BENTO_LAYOUT);
  const layout = parseBentoLayout(JSON.stringify({ view: 'cards', order: ['alerts', 'unknown', 'alerts', 'needs'], spans: { needs: 6, alerts: 2, working: 'wide' }, heights: { needs: 333, alerts: 'tall', cases: 20 } }));
  assert.equal(layout.view, 'cards');
  assert.deepEqual(layout.order.slice(0, 2), ['alerts', 'needs']);
  // Every card is still there once, the unsaved ones after the saved.
  assert.deepEqual([...layout.order].sort(), [...DEFAULT_BENTO_LAYOUT.order].sort());
  assert.equal(layout.spans.needs, 6);
  assert.equal(layout.spans.alerts, DEFAULT_BENTO_LAYOUT.spans.alerts);
  assert.equal(layout.spans.working, DEFAULT_BENTO_LAYOUT.spans.working);
  assert.deepEqual(layout.heights, { needs: 336, cases: 160 });
  assert.equal(isDefaultBentoArrangement(parseBentoLayout(JSON.stringify({ heights: { needs: 320 } }))), false);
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

test('a pulled edge settles on a whole column and a height inside its limits', () => {
  assert.equal(clampBentoSpan(0.4), 3);
  assert.equal(clampBentoSpan(7.4), 7);
  assert.equal(clampBentoSpan(7.6), 8);
  assert.equal(clampBentoSpan(40), 12);
  assert.equal(clampBentoHeight(10), 160);
  assert.equal(clampBentoHeight(301), 304);
  assert.equal(clampBentoHeight(5000), 960);
});

test('the arrows walk the three views and stop at the ends', () => {
  assert.equal(stepInicioView('split', 'up'), 'cards');
  assert.equal(stepInicioView('cards', 'up'), 'cards');
  assert.equal(stepInicioView('cards', 'down'), 'split');
  assert.equal(stepInicioView('split', 'down'), 'compose');
  assert.equal(stepInicioView('compose', 'down'), 'compose');
  assert.equal(stepInicioView('compose', 'up'), 'split');
});
