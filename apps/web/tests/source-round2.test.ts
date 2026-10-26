import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { googleFixture } from './google-fixture';
import { createConversation } from '../src/lib/ai-store';
import { createPrivateDocument } from '../src/lib/documents/service';
import { runCapability } from '../src/lib/agent-tools';

async function fixture() {
  const f = await googleFixture();
  const caseId = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, f.officeId, 'Revisão 2', f.userId);
  const { id: conversationId } = await createConversation(db, f.context);
  return { ...f, caseId, conversationId };
}

test('legacy protected JSON cache rows cannot return bytes without a retained replay binding', async () => {
  const f = await fixture();
  const artifact = await createPrivateDocument(f.context, { title: 'Legacy', content: 'Legacy cached protected text' });
  const input = { artifactId: artifact.id, version: artifact.version, title: 'New', content: 'New bytes', idempotencyKey: randomUUID() };
  await runCapability(f.context, 'k5_artifacts_update', input);
  await db.prepare('UPDATE capability_idempotency SET replay_binding=NULL WHERE office_id=? AND idempotency_key=?').run(f.officeId, `${f.userId}:${input.idempotencyKey}`);
  await assert.rejects(runCapability(f.context, 'k5_artifacts_update', input), { code: 'NOT_FOUND' });
  assert.equal((await db.prepare('SELECT version FROM ai_artifact WHERE id=?').get<{ version: number }>(artifact.id))?.version, 2);
});
