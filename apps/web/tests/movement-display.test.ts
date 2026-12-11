import assert from 'node:assert/strict';
import test from 'node:test';
import { courtDate, movementState, movementWhen, partiesSummary, sourceAcceptsQueries } from '../src/lib/judicial/movement-display';

const cleared = { enabled: true, liveTransportEnabled: true, permissions: { query: 'permitido', cache: 'permitido' } };
const unclear = { enabled: true, liveTransportEnabled: false, permissions: { query: 'nao_esclarecido', cache: 'nao_esclarecido' } };
const job = (status: string, errorCode: string | null = null) => ({ status, errorCode });

test('a movement shows the court clock it was written in, whatever the offset', () => {
  assert.deepEqual(movementWhen({ eventAt: '2026-07-17T09:36:26-03:00', eventPrecision: 'second' }),
    { date: '17/07/2026', time: '09:36', dateTime: '2026-07-17T09:36:26-03:00' });
  // 23:50 in Manaus is already the next day in Brasília and in UTC; the day and hour stay Manaus's.
  assert.deepEqual(movementWhen({ eventAt: '2026-12-31T23:50-04:00', eventPrecision: 'minute' }),
    { date: '31/12/2026', time: '23:50', dateTime: '2026-12-31T23:50-04:00' });
  assert.equal(movementWhen({ eventAt: '2026-01-01T00:05:00+09:00', eventPrecision: 'second' }).date, '01/01/2026');
});

test('a movement with only a day shows no time, even when the instant carries one', () => {
  assert.deepEqual(movementWhen({ eventAt: '2026-07-17T00:00:00-03:00', eventPrecision: 'date' }),
    { date: '17/07/2026', time: null, dateTime: '2026-07-17' });
  assert.deepEqual(movementWhen({ eventAt: '2026-07-17', eventPrecision: 'date' }),
    { date: '17/07/2026', time: null, dateTime: '2026-07-17' });
});

test('an instant in UTC is marked as such, and unreadable text is shown as written', () => {
  assert.equal(movementWhen({ eventAt: '2026-07-17T12:36:26Z', eventPrecision: 'second' }).time, '12:36 UTC');
  assert.deepEqual(movementWhen({ eventAt: 'ontem', eventPrecision: 'minute' }), { date: 'ontem', time: null, dateTime: null });
});

test('the filing date reads in the court clock too', () => {
  assert.equal(courtDate('2025-02-03T23:30:00-03:00'), '03/02/2025');
  assert.equal(courtDate(null), null);
  assert.equal(courtDate('sem data'), null);
});

test('parties read one side against the other, the first name standing for the rest', () => {
  assert.equal(partiesSummary([
    { name: 'MARIA DA SILVA', pole: 'active' }, { name: 'BANCO DO BRASIL S/A', pole: 'passive' },
  ]), 'Maria da Silva × Banco do Brasil S/A');
  assert.equal(partiesSummary([
    { name: 'BANCO DO BRASIL S/A', pole: 'passive' }, { name: 'MARIA DA SILVA', pole: 'active' },
    { name: 'JOÃO DOS SANTOS', pole: 'active' }, { name: 'Seguradora Líder', pole: 'passive' }, { name: 'José Souza', pole: 'passive' },
  ]), 'Maria da Silva e outros × Banco do Brasil S/A e outros');
});

test('a repeated party counts once, and a cover without both sides still names who it has', () => {
  assert.equal(partiesSummary([
    { name: 'MARIA DA SILVA', pole: 'active' }, { name: 'Maria da Silva', pole: 'active' }, { name: 'ESTADO DE PERNAMBUCO', pole: 'passive' },
  ]), 'Maria da Silva × Estado de Pernambuco');
  assert.equal(partiesSummary([{ name: 'MARIA DA SILVA', pole: 'active' }]), 'Maria da Silva');
  assert.equal(partiesSummary([{ name: 'MARIA DA SILVA', pole: null }, { name: 'JOÃO DOS SANTOS', pole: null }]), 'Maria da Silva e outros');
  assert.equal(partiesSummary([]), null);
  assert.equal(partiesSummary([{ name: '  ', pole: 'active' }]), null);
});

test('a confirmed link never consulted says so, and a queued or running collection comes first', () => {
  assert.equal(movementState({ source: cleared, job: null, lastCollectedAt: null, movementCount: 0 }), 'not_consulted');
  assert.equal(movementState({ source: cleared, job: job('queued'), lastCollectedAt: null, movementCount: 0 }), 'consulting');
  assert.equal(movementState({ source: cleared, job: job('running'), lastCollectedAt: '2026-12-10T12:00:00Z', movementCount: 5 }), 'consulting');
  // A retry waits in the queue with the previous attempt's error still on it.
  assert.equal(movementState({ source: cleared, job: job('queued', 'timeout'), lastCollectedAt: null, movementCount: 0 }), 'consulting');
});

test('a proceeding the public query does not show is unavailable, never a failure or an empty one', () => {
  assert.equal(movementState({ source: cleared, job: job('failed', 'not_found_in_source'), lastCollectedAt: null, movementCount: 0 }), 'unavailable');
  // It was public before and is not any more: what was collected stays, under the same state.
  assert.equal(movementState({ source: cleared, job: job('failed', 'not_found_in_source'), lastCollectedAt: '2026-12-01T12:00:00Z', movementCount: 3 }), 'unavailable');
});

test('a source that is off or whose use conditions are not cleared is inactive', () => {
  assert.equal(sourceAcceptsQueries(unclear), false);
  assert.equal(sourceAcceptsQueries({ ...cleared, enabled: false }), false);
  assert.equal(sourceAcceptsQueries({ ...cleared, permissions: { query: 'permitido', cache: 'restrito' } }), false);
  assert.equal(sourceAcceptsQueries(cleared), true);
  assert.equal(sourceAcceptsQueries(undefined), false);
  assert.equal(movementState({ source: unclear, job: null, lastCollectedAt: null, movementCount: 0 }), 'source_inactive');
  assert.equal(movementState({ source: { ...cleared, enabled: false }, job: job('completed'), lastCollectedAt: '2026-12-01T12:00:00Z', movementCount: 3 }), 'source_inactive');
  // Switched off after the request was queued: the collector refuses with this code.
  assert.equal(movementState({ source: cleared, job: job('failed', 'human_action_required'), lastCollectedAt: null, movementCount: 0 }), 'source_inactive');
  // Cleared on paper, with no real access: a collection that ended badly never reached the court.
  assert.equal(movementState({ source: { ...cleared, liveTransportEnabled: false }, job: job('quarantined', 'schema_changed'), lastCollectedAt: null, movementCount: 0 }), 'source_inactive');
  // The same source answering from recorded samples is not inactive while its collections complete.
  assert.equal(movementState({ source: { ...cleared, liveTransportEnabled: false }, job: job('completed'), lastCollectedAt: '2026-12-01T12:00:00Z', movementCount: 2 }), 'ready');
});

test('any other failure can be retried; a completed collection is ready or empty by what it brought', () => {
  assert.equal(movementState({ source: cleared, job: job('failed', 'timeout'), lastCollectedAt: null, movementCount: 0 }), 'failed');
  assert.equal(movementState({ source: cleared, job: job('quarantined', 'schema_changed'), lastCollectedAt: '2026-12-01T12:00:00Z', movementCount: 4 }), 'failed');
  assert.equal(movementState({ source: cleared, job: job('completed'), lastCollectedAt: '2026-12-01T12:00:00Z', movementCount: 0 }), 'empty');
  assert.equal(movementState({ source: cleared, job: job('completed'), lastCollectedAt: '2026-12-01T12:00:00Z', movementCount: 4 }), 'ready');
  assert.equal(movementState({ source: cleared, job: job('cancelled'), lastCollectedAt: '2026-12-01T12:00:00Z', movementCount: 4 }), 'ready');
});
