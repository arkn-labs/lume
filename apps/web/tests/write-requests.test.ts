import test from 'node:test';
import assert from 'node:assert/strict';
import { workspaceWriteAreas } from '../src/lib/query/write-requests';

const origin = 'https://lume.test';

test('a successful write to the app API names what it changed; reads and other channels change nothing', () => {
  assert.deepEqual(workspaceWriteAreas('/api/collaboration', { method: 'POST' }, origin), ['collaboration', 'documents']);
  assert.deepEqual(workspaceWriteAreas('/api/cases/c1/pages', { method: 'post' }, origin), ['documents']);
  assert.deepEqual(workspaceWriteAreas(new Request(`${origin}/api/vault/folders`, { method: 'DELETE' }), undefined, origin), ['documents']);
  assert.deepEqual(workspaceWriteAreas('/api/judicial/alerts/a1', { method: 'PATCH' }, origin), ['judicial']);
  assert.equal(workspaceWriteAreas('/api/vault/cases/c1', { method: 'PATCH' }, origin), 'all', 'a case is named on every screen');
  assert.equal(workspaceWriteAreas('/api/office/members', { method: 'POST' }, origin), 'all', 'a route this map does not know refreshes everything');
  assert.equal(workspaceWriteAreas('/api/collaboration', undefined, origin), null, 'a GET only reads');
  assert.equal(workspaceWriteAreas('/api/agenda/activities/list', { method: 'POST', headers: { 'x-k5-capability': 'k5_agenda_list_activities' } }, origin), null,
    'capabilities invalidate by their declared effect, so a read through POST never loops');
  assert.equal(workspaceWriteAreas('/api/knowledge/search', { method: 'POST', headers: { 'x-k5-read': '1' } }, origin), null);
  assert.equal(workspaceWriteAreas('/api/chat', { method: 'POST' }, origin), null, 'the chat invalidates per tool the Lume ran');
  assert.equal(workspaceWriteAreas('/api/auth/sign-out', { method: 'POST' }, origin), null);
  assert.equal(workspaceWriteAreas('https://elsewhere.test/api/collaboration', { method: 'POST' }, origin), null);
  assert.equal(workspaceWriteAreas('/app/calendar', { method: 'POST' }, origin), null, 'server actions and pages are not the API');
});
