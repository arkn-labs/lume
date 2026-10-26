import { testDb } from './test-setup';
import { fixtureSession } from './session-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { runCapability } from '../src/lib/agent-tools';
import { CapabilityError } from '../src/lib/capabilities/errors';
import { createVaultFolder } from '../src/lib/vault';
import { approvalIdFromMessage } from '../src/lib/application/approvals-service';
import { decideAgentApproval } from '../src/lib/application/agent-approvals';
import type { WorkspaceContext } from '../src/lib/application/context';
import { conversation, saveMessages } from '../src/lib/ai-store';

async function office() {
  const officeId = randomUUID(); const userId = randomUUID(); const caseId = randomUUID();
  await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Advogada');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, officeId, 'Divórcio', userId);
  const context: WorkspaceContext = { officeId, userId,sessionId:await fixtureSession(userId) };
  return { context, caseId, agent: { ...context, invocation: 'webmcp' as const } };
}

async function proposal(promise: Promise<unknown>) {
  try { await promise; } catch (error) {
    assert.ok(error instanceof CapabilityError); assert.equal(error.code, 'APPROVAL_REQUIRED');
    const id = approvalIdFromMessage(error.message); assert.ok(id, 'the refusal names the proposal'); return id;
  }
  assert.fail('expected the action to wait for confirmation');
}

async function chatWithApproval(context: WorkspaceContext, approvalId: string) {
  const { conversation } = await runCapability(context, 'k5_conversations_create', { title: 'Organizar pastas' }) as { conversation: { id: string } };
  const messages = [{ id: randomUUID(), role: 'assistant', parts: [{ type: 'text', text: 'Posso remover a pasta.' },
    { type: 'data-approval', id: approvalId, data: { approvalId, capability: 'k5_vault_delete_folder', summary: 'Remover a pasta', state: 'pending' } }] }];
  await testDb.prepare('UPDATE ai_conversation SET messages=? WHERE id=?').run(JSON.stringify(messages), conversation.id);
  return conversation.id;
}

test('legacy completed messages keep their known outcome when no separate result was stored', async () => {
  const { context, agent, caseId } = await office();
  const folder = await createVaultFolder(context.officeId, context.userId, caseId, 'Antiga');
  const id = await proposal(runCapability(agent, 'k5_vault_delete_folder', { folderId: folder.id }));
  const conversationId = await chatWithApproval(context, id);
  const result = await decideAgentApproval(context, id, 'confirm');
  const stored = await conversation(testDb, context, conversationId);
  assert.ok(stored);
  await saveMessages(testDb, context, conversationId, stored.messages);
  await testDb.prepare('UPDATE capability_approval SET chat_result=NULL WHERE id=?').run(id);
  const restored = await conversation(testDb, context, conversationId);
  const part = restored?.messages[0].parts.find(part => part.type === 'data-approval');
  assert.ok(part && part.type === 'data-approval');
  assert.equal((part.data as { state: string }).state, result.state);
});

test('WebMCP approvals: Confirmar runs the research proposal, and an agent write without approval stays refused', async () => {
  const { context, agent } = await office();
  const theme = `usucapião extraordinária ${randomUUID().slice(0, 8)}`;
  const approvalId = await proposal(runCapability(agent, 'k5_research_start_search', { theme, includeSources: false }));
  const decided = await decideAgentApproval(context, approvalId, 'confirm');
  assert.equal(decided.state, 'confirmed', decided.result);
  const search = await testDb.prepare('SELECT id FROM research_search WHERE office_id=? AND user_id=? AND theme=?').get<{ id: string }>(context.officeId, context.userId, theme);
  assert.ok(search, 'the confirmed proposal created the search');
  const pageApproval = await proposal(runCapability(agent, 'k5_research_request_page', { searchId: search.id }));
  const page = await decideAgentApproval(context, pageApproval, 'confirm');
  assert.equal(page.state, 'confirmed', page.result);
  await assert.rejects(runCapability(agent, 'k5_research_cancel_downloads', { searchId: search.id }), { code: 'FORBIDDEN', message: 'Esta ação exige a interface humana.' });
});
