import assert from 'node:assert/strict';
import test from 'node:test';
import { nextStatus, officeActions, quoteState, stableJson, waitingOn, type QuoteAction, type QuotePosition, type QuoteStatus } from '../src/lib/honorarios/negotiation';

/*
 * The negotiation's rules, without a database: every action from every stored status, the expiry
 * read from the date, and the version a client may accept. The server applies the same function
 * under the proposal's row lock (tests/honorarios-quote-negotiation.test.ts).
 */
const today = '2026-12-11';
const at = (status: QuoteStatus, extra: Partial<QuotePosition> = {}): QuotePosition =>
  ({ status, sentVersion: status === 'draft' ? null : 2, sentValidUntil: '2026-12-20', latestVersion: 2, ...extra });

test('the allowed transitions and where each one leads', () => {
  const cases: [QuoteStatus, QuoteAction, QuoteStatus, { version?: number; validUntil?: string | null }?, Partial<QuotePosition>?][] = [
    ['draft', 'send', 'sent', { version: 1, validUntil: '2026-12-20' }, { latestVersion: 1 }],
    ['sent', 'send', 'sent', { version: 3, validUntil: '2026-12-31' }, { latestVersion: 3 }],
    ['negotiating', 'send', 'sent', { version: 3, validUntil: null }, { latestVersion: 3 }],
    ['sent', 'office_message', 'sent'],
    ['negotiating', 'office_message', 'sent'],
    ['sent', 'client_message', 'negotiating'],
    ['negotiating', 'client_message', 'negotiating'],
    ['sent', 'accept', 'accepted', { version: 2 }],
    ['negotiating', 'accept', 'accepted', { version: 2 }],
    ['sent', 'decline', 'declined'],
    ['negotiating', 'decline', 'declined'],
    ['sent', 'withdraw', 'withdrawn'],
    ['negotiating', 'withdraw', 'withdrawn'],
    ['draft', 'edit', 'draft'],
    ['sent', 'edit', 'sent'],
    ['declined', 'edit', 'declined'],
  ];
  for (const [from, action, to, target, extra] of cases) {
    const outcome = nextStatus(at(from, extra), action, today, target);
    assert.deepEqual(outcome, { ok: true, status: to }, `${from} + ${action}`);
  }
});

test('the refused transitions say why', () => {
  const cases: [QuoteStatus, QuoteAction, RegExp, { version?: number; validUntil?: string | null }?][] = [
    ['accepted', 'edit', /aceitou/],
    ['accepted', 'send', /aceitou/, { version: 2 }],
    ['declined', 'send', /recusou/, { version: 2 }],
    ['withdrawn', 'send', /retirou/, { version: 2 }],
    ['draft', 'office_message', /Envie a proposta/],
    ['draft', 'withdraw', /ainda não foi enviada/],
    ['accepted', 'withdraw', /aceitou/],
    ['draft', 'client_message', /não encontrada/],
    ['draft', 'accept', /não encontrada/, { version: 1 }],
    ['draft', 'decline', /não encontrada/],
    ['accepted', 'accept', /já aceitou/, { version: 2 }],
    ['declined', 'accept', /recusou/, { version: 2 }],
    ['withdrawn', 'accept', /retirou/, { version: 2 }],
    ['withdrawn', 'client_message', /retirou/],
    ['accepted', 'decline', /já aceitou/],
    ['sent', 'send', /já tem esta versão/, { version: 2 }],
  ];
  for (const [from, action, message, target] of cases) {
    const outcome = nextStatus(at(from), action, today, target);
    assert.equal(outcome.ok, false, `${from} + ${action}`);
    if (!outcome.ok) { assert.equal(outcome.code, 'CONFLICT'); assert.match(outcome.message, message); }
  }
});

test('only the version with the client can be accepted, and only the latest saved one can be sent', () => {
  const stale = nextStatus(at('sent', { sentVersion: 3, latestVersion: 3 }), 'accept', today, { version: 2 });
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.match(stale.message, /versão mais nova/);
  // A newer version saved but not sent does not stop the client from accepting the one they have.
  assert.deepEqual(nextStatus(at('sent', { sentVersion: 2, latestVersion: 4 }), 'accept', today, { version: 2 }), { ok: true, status: 'accepted' });
  const old = nextStatus(at('negotiating', { latestVersion: 4 }), 'send', today, { version: 3, validUntil: null });
  assert.equal(old.ok, false);
  if (!old.ok) assert.match(old.message, /versão atual/);
});

test('a proposal past its validity reads as expired, cannot be accepted, and comes back with a new version', () => {
  const expired = at('sent', { sentValidUntil: '2026-12-10' });
  assert.equal(quoteState(expired.status, expired.sentValidUntil, today), 'expired');
  assert.equal(quoteState('negotiating', '2026-12-10', today), 'expired');
  assert.equal(quoteState('sent', '2026-12-11', today), 'sent', 'the last day still counts');
  assert.equal(quoteState('accepted', '2026-12-10', today), 'accepted', 'an accepted proposal never expires');
  assert.equal(quoteState('sent', null, today), 'sent', 'without a validity it never expires');
  const accept = nextStatus(expired, 'accept', today, { version: 2 });
  assert.equal(accept.ok, false);
  if (!accept.ok) assert.match(accept.message, /valia até 10\/12\/2026/);
  // The client can still write (to ask for a new version) or decline; the office can answer.
  assert.equal(nextStatus(expired, 'client_message', today).ok, true);
  assert.equal(nextStatus(expired, 'decline', today).ok, true);
  assert.equal(nextStatus(expired, 'office_message', today).ok, true);
  // A version whose own validity already passed is not sent.
  const late = nextStatus(at('sent', { sentValidUntil: '2026-12-10', latestVersion: 3 }), 'send', today, { version: 3, validUntil: '2026-12-01' });
  assert.equal(late.ok, false);
  if (!late.ok) assert.equal(late.code, 'INVALID');
  assert.deepEqual(nextStatus(at('sent', { sentValidUntil: '2026-12-10', latestVersion: 3 }), 'send', today, { version: 3, validUntil: '2026-12-31' }), { ok: true, status: 'sent' });
  assert.equal(waitingOn('expired'), 'office');
  assert.equal(waitingOn('sent'), 'client');
  assert.equal(waitingOn('negotiating'), 'office');
  assert.equal(waitingOn('accepted'), null);
});

test('the office sees which actions are open', () => {
  assert.deepEqual(officeActions(at('draft', { latestVersion: 1 }), today, '2026-12-20'), { send: true, reply: false, withdraw: false, edit: true });
  assert.deepEqual(officeActions(at('negotiating'), today, '2026-12-20'), { send: false, reply: true, withdraw: true, edit: true });
  assert.deepEqual(officeActions(at('negotiating', { latestVersion: 3 }), today, '2026-12-20'), { send: true, reply: true, withdraw: true, edit: true });
  assert.deepEqual(officeActions(at('accepted'), today, null), { send: false, reply: false, withdraw: false, edit: false });
});

test('the content hash does not depend on the order of an object\'s keys', () => {
  assert.equal(stableJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: null } }), stableJson({ a: { c: null, d: [1, { y: 2, z: 1 }] }, b: 1 }));
  assert.notEqual(stableJson({ a: 1 }), stableJson({ a: 2 }));
  assert.equal(stableJson({ a: undefined, b: 1 }), '{"b":1}');
});
