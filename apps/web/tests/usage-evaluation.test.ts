import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { ensureOfficeForUser } from '../src/lib/offices';
import { fixtureSession } from './session-fixture';
import { createPrivateDocument, updatePrivateDocument } from '../src/lib/documents/service';
import { exportUsageDataset, listUsageExamples, reviewUsageExample } from '../src/lib/usage-evaluation/service';
import type { WorkspaceContext } from '../src/lib/application/context';

async function person(): Promise<WorkspaceContext> {
  const userId = randomUUID();
  await db.prepare('INSERT INTO "user"(id,name,email) VALUES(?,?,?)').run(userId, 'Ana', `${userId}@evaluation.test`);
  const { officeId } = await ensureOfficeForUser(db, { id: userId, officeName: 'Escritório de avaliação' });
  return { userId, officeId, sessionId: await fixtureSession(userId) };
}
const chronology = (date: string) => `# Cronologia\n\n## ${date}\n\nAssinatura do contrato\n\n> O contrato foi assinado em 12/03/2022.\n\nFonte: contrato.pdf`;
async function generatedChronology(owner: WorkspaceContext, title: string) {
  const runId = randomUUID(), runLease = randomUUID();
  await db.prepare(`INSERT INTO ai_run(id,office_id,user_id,kind,input,status,lease_token,lease_until,model_id)
    VALUES(?,?,?,'chronology','{}','running',?,?,?)`).run(runId, owner.officeId, owner.userId, runLease, Date.now() + 300_000, 'fixture-model');
  const document = await createPrivateDocument(owner, { title, kind: 'chronology', content: chronology('11/03/2022'), runId, runLease });
  await db.prepare("UPDATE ai_run SET status='completed',progress=100,artifact_id=? WHERE id=?").run(document.id, runId);
  return document;
}

test('another person cannot borrow the owner office to read or label an example, and revoked sessions cannot export it', async () => {
  const owner = await person(), colleague = await person();
  const document = await generatedChronology(owner, 'Cronologia particular');
  await updatePrivateDocument(owner, { id: document.id, title: document.title, content: chronology('12/03/2022'), version: 1 });
  const [example] = await listUsageExamples(owner);
  const sameOffice = { ...colleague, officeId: owner.officeId };
  await assert.rejects(listUsageExamples(sameOffice), { code: 'FORBIDDEN' });
  await assert.rejects(reviewUsageExample(sameOffice, { id: example.id, kind: 'chronology', inputDigest: example.inputDigest, version: 0, label: 'confirmed' }), { code: 'FORBIDDEN' });
  await db.prepare('DELETE FROM session WHERE id=?').run(owner.sessionId);
  await assert.rejects(exportUsageDataset(owner), { code: 'UNAUTHENTICATED' });
});
