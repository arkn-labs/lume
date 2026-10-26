import { fixtureSession } from './session-fixture';
import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { recordingWriter } from './shared-writing-fixture';
import { ensureOfficeForUser } from '../src/lib/offices';
import { createConversation } from '../src/lib/ai-store';
import { authorizeMessageScope } from '../src/lib/chat-scope-server';
import { recordPersonRequest } from '../src/lib/documents/shared-writing';
import { createPrivateDocument } from '../src/lib/documents/service';
import { createPage, getPage, proposePageWrite } from '../src/lib/case-pages/service';
import { decideAgentApproval } from '../src/lib/application/agent-approvals';
import { observePage } from '../src/lib/content-policy';
import { saveArtifactToVault } from '../src/lib/application/vault-service';
import { processDocument } from '../src/lib/vault';
import type { WorkspaceContext } from '../src/lib/application/context';

async function fixture() {
  const userId = randomUUID();
  await db.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@sources.test`, 'Pessoa');
  const { officeId } = await ensureOfficeForUser(db, { id: userId, officeName: 'Fontes' });
  const context: WorkspaceContext = { userId, officeId, sessionId: await fixtureSession(userId) };
  const caseId = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, officeId, 'Caso selecionado', userId);
  const { id: conversationId } = await createConversation(db, context);
  const request = async (text: string, pageId?: string, continuationId?: string) => {
    const scope = await authorizeMessageScope(context, { caseId, documentIds: [], researchReferenceIds: [], ...(pageId ? { document: { kind: 'case-page' as const, caseId, id: pageId } } : {}) });
    return { ...context, invocation: 'agent' as const, conversationId, generationId: randomUUID(),
      submissionId: await recordPersonRequest(context, conversationId, randomUUID(), text, scope, [], { continuationId }) };
  };
  return { context, caseId, conversationId, request };
}

test('reciprocal A2 from B1 and B2 from A1 commit concurrently on the same page identities', async t => {
  const f = await fixture();
  const a = (await createPage(f.context, { caseId: f.caseId, folderId: null, title: 'A', content: 'A1' })).page;
  const b = (await createPage(f.context, { caseId: f.caseId, folderId: null, title: 'B', content: 'B1' })).page;
  async function sourceFile(page: typeof a) {
    const source = await observePage(f.context.userId, page.id, f.caseId);
    const artifact = await createPrivateDocument(f.context, { title: source.title, content: source.content, sources: [source.policy] });
    const copy = await saveArtifactToVault(f.context, { artifactId: artifact.id, version: 1, format: 'docx', scope: 'library' });
    await processDocument(copy.document.id, f.context.officeId);
    return copy.document.id;
  }
  const [aFile, bFile] = await Promise.all([sourceFile(a), sourceFile(b)]);
  async function request(page: typeof a, sourceId: string) {
    const convo = await createConversation(db, f.context);
    const scope = await authorizeMessageScope(f.context, { caseId: f.caseId, documentIds: [sourceId], researchReferenceIds: [], document: { kind: 'case-page', id: page.id, caseId: f.caseId } });
    return { ...f.context, invocation: 'agent' as const, conversationId: convo.id, generationId: randomUUID(),
      submissionId: await recordPersonRequest(f.context, convo.id, randomUUID(), 'Incorpore a fonte selecionada.', scope, []) };
  }
  const [ac, bc] = await Promise.all([request(a, bFile), request(b, aFile)]);
  await recordingWriter(t, f.context.userId, [{ title: 'A', content: 'A2 de B1' }, { title: 'B', content: 'B2 de A1' }, { title: 'A', content: 'A3 de B2' }]);
  const [ap, bp] = await Promise.all([
    proposePageWrite(ac, 'k5_case_pages_update', { caseId: f.caseId, pageId: a.id, version: 1 }),
    proposePageWrite(bc, 'k5_case_pages_update', { caseId: f.caseId, pageId: b.id, version: 1 }),
  ]);
  await Promise.all([decideAgentApproval(f.context, ap.approvalId, 'confirm'), decideAgentApproval(f.context, bp.approvalId, 'confirm')]);
  const a2 = (await getPage(f.context, { caseId: f.caseId, pageId: a.id })).page;
  const b2 = (await getPage(f.context, { caseId: f.caseId, pageId: b.id })).page;
  assert.equal(a2.version, 2); assert.equal(b2.version, 2);
  const back = await request(a2, await sourceFile(b2));
  const a3 = await proposePageWrite(back, 'k5_case_pages_update', { caseId: f.caseId, pageId: a.id, version: 2 });
  await decideAgentApproval(f.context, a3.approvalId, 'confirm');
  assert.equal((await getPage(f.context, { caseId: f.caseId, pageId: a.id })).page.version, 3);
  assert.equal((await getPage(f.context, { caseId: f.caseId, pageId: b.id })).page.version, 2);
});
