import { testDb as db } from './test-setup';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { googleFixture } from './google-fixture';
import { createConversation } from '../src/lib/ai-store';
import { createPrivateDocument, updatePrivateDocument } from '../src/lib/documents/service';
import { createPage } from '../src/lib/case-pages/service';
import { observePage } from '../src/lib/content-policy';
import { runCapability } from '../src/lib/agent-tools';
import { decideAgentApproval } from '../src/lib/application/agent-approvals';
import { getApprovalProposal } from '../src/lib/application/approvals-service';

async function fixture() {
  const f = await googleFixture();
  const caseId = randomUUID();
  await db.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, f.officeId, 'Fontes selecionadas', f.userId);
  const { id: conversationId } = await createConversation(db, f.context);
  return { ...f, caseId, conversationId };
}

test('WebMCP: consumed private edit replays exact A2 through actual approval execution after unrelated A3 revocation', async () => {
  const f = await fixture();
  const original = await createPrivateDocument(f.context, { title: 'Documento', content: 'A1 original' });
  const input = { artifactId: original.id, version: 1, edits: [{ find: 'A1', replace: 'A2' }] };
  const context = { ...f.context, invocation: 'webmcp' as const, conversationId: f.conversationId, contentSources: [] };
  await assert.rejects(runCapability(context, 'k5_artifacts_edit', input), { code: 'APPROVAL_REQUIRED' });
  const approval = await db.prepare("SELECT id FROM capability_approval WHERE user_id=? AND capability_name='k5_artifacts_edit'").get<{ id: string }>(f.userId);
  assert.equal((await decideAgentApproval(f.context, approval!.id, 'confirm')).state, 'confirmed');
  const before = (await getApprovalProposal(f.context, approval!.id)).content_result;
  const source = (await createPage(f.context, { caseId: f.caseId, title: 'S', content: 'Restricted S' })).page;
  const policy = (await observePage(f.userId, source.id, f.caseId)).policy;
  await updatePrivateDocument({ ...f.context, invocation: 'webmcp', conversationId: f.conversationId, contentSources: [policy] }, { id: original.id, version: 2, title: 'A3', content: 'A3 uses S' });
  await db.prepare('UPDATE vault_case SET deleted_at=CURRENT_TIMESTAMP WHERE id=?').run(f.caseId);
  assert.equal((await decideAgentApproval(f.context, approval!.id, 'confirm')).state, 'confirmed');
  assert.deepEqual((await getApprovalProposal(f.context, approval!.id)).content_result, before);
  assert.deepEqual(await db.prepare('SELECT version,content FROM ai_artifact WHERE id=?').get(original.id), { version: 3, content: 'A3 uses S' });
  assert.equal((await runCapability(f.context, 'k5_artifacts_edit', { ...input, approvalId: approval!.id }) as { artifact: { version: number } }).artifact.version, 2);
});
