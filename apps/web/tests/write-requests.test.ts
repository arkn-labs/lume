import test from 'node:test';
import assert from 'node:assert/strict';
import { changesWorkspaceData } from '../src/lib/query/write-requests';

const origin = 'https://lume.test';

test('a successful write to the app API marks the cache stale; reads and other channels do not', () => {
  assert.equal(changesWorkspaceData('/api/collaboration', { method: 'POST' }, origin), true);
  assert.equal(changesWorkspaceData('/api/cases/c1/pages', { method: 'post' }, origin), true);
  assert.equal(changesWorkspaceData(new Request(`${origin}/api/vault/folders`, { method: 'DELETE' }), undefined, origin), true);
  assert.equal(changesWorkspaceData('/api/collaboration', undefined, origin), false, 'a GET only reads');
  assert.equal(changesWorkspaceData('/api/agenda/activities/list', { method: 'POST', headers: { 'x-k5-capability': 'k5_agenda_list_activities' } }, origin), false,
    'capabilities invalidate by their declared effect, so a read through POST never loops');
  assert.equal(changesWorkspaceData('/api/knowledge/search', { method: 'POST', headers: { 'x-k5-read': '1' } }, origin), false);
  assert.equal(changesWorkspaceData('/api/chat', { method: 'POST' }, origin), false, 'the chat invalidates per tool the Lume ran');
  assert.equal(changesWorkspaceData('/api/auth/sign-out', { method: 'POST' }, origin), false);
  assert.equal(changesWorkspaceData('https://elsewhere.test/api/collaboration', { method: 'POST' }, origin), false);
  assert.equal(changesWorkspaceData('/app/calendar', { method: 'POST' }, origin), false, 'server actions and pages are not the API');
});
