import { testDb } from './test-setup';
import { fixtureSession } from './session-fixture';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { agentTools, runCapability } from '../src/lib/agent-tools';
import { moduleToolSelection } from '../src/lib/agent-tools/selection';
import { capabilities } from '../src/lib/capabilities/contracts';
import { createArtifact, listArtifacts } from '../src/lib/application/artifacts-service';
import { updatePrivateDocument, createPrivateDocument } from '../src/lib/documents/service';
import { personPolicy } from '../src/lib/content-policy';
import { decideAgentApproval, describeAgentApproval } from '../src/lib/application/agent-approvals';
import { approvalIdFromMessage } from '../src/lib/application/approvals-service';
import { CapabilityError } from '../src/lib/capabilities/errors';
import { createClient, createActivity } from '../src/lib/application/agenda-service';
import { saveArtifactToVault } from '../src/lib/application/vault-service';
import { readVaultDocumentFile } from '../src/lib/vault';
import { delegateTask } from '../src/lib/application/task-delegation';
import { eventInsertStatement } from '../src/lib/notifications/events';
import { unreadCount } from '../src/lib/notifications/repository';
import { createChatAttachment, claimChatAttachments, resolveChatAttachments } from '../src/lib/chat-attachments';
import { createConversation } from '../src/lib/ai-store';
import { PDFDocument } from 'pdf-lib';
import { downloadManagedFile } from '../src/lib/client-portal/service';

async function office() {
  const officeId = randomUUID(), userId = randomUUID();
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@example.test`, 'Advogada');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Toolkit');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId, sessionId: await fixtureSession(userId) };
}

async function proposal(operation: Promise<unknown>) {
  try { await operation; } catch (error) {
    assert.ok(error instanceof CapabilityError);
    assert.equal(error.code, 'APPROVAL_REQUIRED');
    const id = approvalIdFromMessage(error.message);
    assert.ok(id);
    return id;
  }
  assert.fail('A ação deve esperar Confirmar.');
}

test('WebMCP: artifact deletion confirms one current document, preserves copies and serializes repeated decisions', async () => {
  const context = await office(), other = await office();
  const { artifact } = await createArtifact(context, { title: 'Minuta dos sócios', content: '# Contrato\n\nParticipação de 20%.' });
  const { artifact: kept } = await createArtifact(context, { title: 'Outra minuta', content: 'Texto preservado.' });
  const copy = await saveArtifactToVault(context, { artifactId: artifact.id, version: artifact.version, format: 'docx', scope: 'library' });
  const originalBytes = (await readVaultDocumentFile(context.officeId, copy.document.id, context.userId)).buffer;
  const agent = { ...context, invocation: 'webmcp' as const };
  const input = { artifactId: artifact.id, version: artifact.version };
  await assert.rejects(runCapability({ ...other, invocation: 'webmcp' }, 'k5_artifacts_delete', input), { code: 'NOT_FOUND' });
  const cancelled = await proposal(runCapability(agent, 'k5_artifacts_delete', input));
  assert.equal((await decideAgentApproval(context, cancelled, 'cancel')).state, 'cancelled');
  assert.ok(await testDb.prepare('SELECT 1 FROM ai_artifact WHERE id=?').get(artifact.id));
  const approvalId = await proposal(runCapability(agent, 'k5_artifacts_delete', input));
  assert.match(await describeAgentApproval(context, 'k5_artifacts_delete', input), /Minuta dos sócios.*histórico.*versão 1/);
  await testDb.prepare("UPDATE capability_approval SET status='approved' WHERE id=?").run(approvalId);
  await assert.rejects(runCapability(agent, 'k5_artifacts_delete', { ...input, artifactId: kept.id, approvalId }), { code: 'FORBIDDEN' });
  const decisions = await Promise.all([decideAgentApproval(context, approvalId, 'confirm'), decideAgentApproval(context, approvalId, 'confirm')]);
  assert.ok(decisions.every(item => item.state === 'confirmed'));
  assert.equal(await testDb.prepare('SELECT 1 FROM ai_artifact WHERE id=?').get(artifact.id), undefined);
  assert.equal(await testDb.prepare('SELECT 1 FROM ai_artifact_version WHERE artifact_id=?').get(artifact.id), undefined);
  assert.equal(await testDb.prepare('SELECT 1 FROM ai_artifact_policy WHERE artifact_id=?').get(artifact.id), undefined);
  assert.ok(await testDb.prepare('SELECT 1 FROM ai_artifact WHERE id=?').get(kept.id));
  assert.deepEqual((await readVaultDocumentFile(context.officeId, copy.document.id, context.userId)).buffer, originalBytes);
});

test('WebMCP: artifact deletion refuses stale versions and revoked sessions without consuming approval', async () => {
  const context = await office(), agent = { ...context, invocation: 'webmcp' as const };
  const { artifact } = await createArtifact(context, { title: 'Minuta revisada', content: 'Versão inicial.' });
  const input = { artifactId: artifact.id, version: artifact.version };
  const approvalId = await proposal(runCapability(agent, 'k5_artifacts_delete', input));
  await updatePrivateDocument(context, { id: artifact.id, title: artifact.title, content: 'Versão corrigida pela pessoa.', version: artifact.version });
  assert.equal((await decideAgentApproval(context, approvalId, 'confirm')).state, 'failed');
  assert.equal((await testDb.prepare('SELECT content FROM ai_artifact WHERE id=?').get(artifact.id))?.content, 'Versão corrigida pela pessoa.');
  assert.equal((await testDb.prepare('SELECT status FROM capability_approval WHERE id=?').get(approvalId))?.status, 'approved');
  const fresh = await proposal(runCapability(agent, 'k5_artifacts_delete', { ...input, version: 2 }));
  await testDb.prepare('DELETE FROM session WHERE id=?').run(context.sessionId);
  assert.equal((await decideAgentApproval(context, fresh, 'confirm')).state, 'failed');
  assert.ok(await testDb.prepare('SELECT 1 FROM ai_artifact WHERE id=?').get(artifact.id));
});

test('artifact search is literal, paginates past recent items and stays within its case context', async () => {
  const context = await office(), other = await office(), caseId = randomUUID();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, context.officeId, 'Sócios', context.userId);
  const created = [];
  for (let index = 0; index < 12; index++) created.push((await createArtifact(context, { title: `Minuta Sócios ${index}`, content: 'Texto.' })).artifact);
  await createArtifact(context, { title: 'Documento 20%', content: 'Percentual literal.' });
  await createArtifact(other, { title: 'Minuta Sócios externa', content: 'Conteúdo de outra conta.' });
  const first = await listArtifacts(context, { query: 'Sócios', limit: 5 });
  assert.equal(first.artifacts.length, 5);
  assert.equal(first.nextOffset, 5);
  const rest = await listArtifacts(context, { query: 'Sócios', limit: 30, offset: first.nextOffset! });
  assert.equal(rest.artifacts.length, 7);
  assert.equal(rest.nextOffset, null);
  assert.equal(new Set([...first.artifacts, ...rest.artifacts].map(item => item.id)).size, 12);
  assert.deepEqual((await listArtifacts(context, { query: '%', limit: 30 })).artifacts.map(item => item.title), ['Documento 20%']);
  const scoped = { ...context, listingScope: { caseId, artifactId: created[0].id, documentIds: [] } };
  assert.deepEqual((await listArtifacts(scoped, { query: 'Sócios', limit: 30 })).artifacts.map(item => item.id), [created[0].id]);
  assert.equal((await listArtifacts(scoped, { limit: 30 })).outsideContext, 12);
  assert.equal((await listArtifacts(scoped, { query: 'Sócios', everywhere: true, limit: 30 })).artifacts.length, 12);
});

test('WebMCP: portal tools bind the client, email and access version to a confirmed invitation and revocation', async () => {
  const context = await office(), other = await office(), agent = { ...context, invocation: 'webmcp' as const };
  const { client } = await createClient(context, { name: 'Cliente do portal' });
  const input = { clientId: client.id, email: 'cliente@example.test', version: 0, idempotencyKey: randomUUID() };
  assert.equal(capabilities.k5_portal_get.output.parse(await runCapability(agent, 'k5_portal_get', { clientId: client.id })).access, null);
  await assert.rejects(runCapability({ ...other, invocation: 'webmcp' }, 'k5_portal_invite', input), { code: 'NOT_FOUND' });
  const approvalId = await proposal(runCapability(agent, 'k5_portal_invite', input));
  assert.equal(await testDb.prepare('SELECT 1 FROM client_portal_access WHERE client_id=?').get(client.id), undefined);
  assert.match(await describeAgentApproval(context, 'k5_portal_invite', input), /Cliente do portal.*cliente@example.test/);
  await testDb.prepare("UPDATE capability_approval SET status='approved' WHERE id=?").run(approvalId);
  await assert.rejects(runCapability(agent, 'k5_portal_invite', { ...input, idempotencyKey: randomUUID(), email: 'alterado@example.test', approvalId }), { code: 'FORBIDDEN' });
  assert.equal((await decideAgentApproval(context, approvalId, 'confirm')).state, 'confirmed');
  const access = capabilities.k5_portal_get.output.parse(await runCapability(agent, 'k5_portal_get', { clientId: client.id })).access;
  assert.ok(access); assert.equal(access.email, input.email); assert.equal(access.state, 'invited');
  assert.equal((await decideAgentApproval(context, approvalId, 'confirm')).state, 'confirmed');
  const revoke = await proposal(runCapability(agent, 'k5_portal_revoke', { clientId: client.id, version: access.version, idempotencyKey: randomUUID() }));
  assert.equal((await decideAgentApproval(context, revoke, 'confirm')).state, 'confirmed');
  assert.equal(capabilities.k5_portal_get.output.parse(await runCapability(agent, 'k5_portal_get', { clientId: client.id })).access?.state, 'revoked');
});

test('WebMCP: portal publishes the exact confirmed chat PDF once, scopes attachments and removes the published copy', async () => {
  const context = await office(), other = await office();
  const { client } = await createClient(context, { name: 'Cliente do PDF' });
  const conversation = await createConversation(testDb, context);
  const pdf = await PDFDocument.create(); pdf.addPage().drawText('Contrato para conferir.');
  const bytes = new Uint8Array(await pdf.save());
  const attachment = await createChatAttachment(context, conversation.id, new File([bytes], 'contrato.pdf', { type: 'application/pdf' }));
  await claimChatAttachments(context, conversation.id, 'pedido', await resolveChatAttachments(context, conversation.id, 'pedido', [attachment.id]));
  const agent = { ...context, invocation: 'webmcp' as const, conversationId: conversation.id };
  const input = { clientId: client.id, attachmentId: attachment.id, idempotencyKey: randomUUID() };
  await assert.rejects(runCapability({ ...other, invocation: 'webmcp', conversationId: conversation.id }, 'k5_portal_publish_attachment', input), { code: 'NOT_FOUND' });
  await assert.rejects(runCapability({ ...agent, conversationId: randomUUID() }, 'k5_portal_publish_attachment', { ...input, idempotencyKey: randomUUID() }), { code: 'NOT_FOUND' });
  const approvalId = await proposal(runCapability(agent, 'k5_portal_publish_attachment', input));
  assert.equal(capabilities.k5_portal_get.output.parse(await runCapability(agent, 'k5_portal_get', { clientId: client.id })).files.length, 0);
  assert.equal((await decideAgentApproval(context, approvalId, 'confirm')).state, 'confirmed');
  assert.equal((await decideAgentApproval(context, approvalId, 'confirm')).state, 'confirmed');
  const view = capabilities.k5_portal_get.output.parse(await runCapability(agent, 'k5_portal_get', { clientId: client.id }));
  assert.equal(view.files.length, 1); assert.equal(view.files[0].name, 'contrato.pdf');
  assert.ok((await downloadManagedFile(context, client.id, view.files[0].id)).bytes.equals(Buffer.from(bytes)));
  const removal = await proposal(runCapability(agent, 'k5_portal_remove_file', { clientId: client.id, fileId: view.files[0].id, idempotencyKey: randomUUID() }));
  assert.equal((await decideAgentApproval(context, removal, 'confirm')).state, 'confirmed');
  assert.equal(capabilities.k5_portal_get.output.parse(await runCapability(agent, 'k5_portal_get', { clientId: client.id })).files.length, 0);
  assert.ok(await testDb.prepare('SELECT 1 FROM ai_chat_attachment WHERE id=?').get(attachment.id));
});

test('portal publication refuses stale, foreign and Lume-disabled artifact sources before proposing delivery', async () => {
  const context = await office(), other = await office(), agent = { ...context, invocation: 'agent' as const };
  const { client } = await createClient(context, { name: 'Cliente da revisão' });
  const caseId = randomUUID();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, context.officeId, 'Caso admitido', context.userId);
  const artifact = await createPrivateDocument(context, { title: 'Minuta do caso', content: 'Texto.', sources: [{ ...personPolicy('', ''), guards: [{ kind: 'case', id: caseId }] }] });
  const foreign = await createPrivateDocument(other, { title: 'Documento alheio', content: 'Texto privado.' });
  const input = { clientId: client.id, artifactId: artifact.id, version: artifact.version, idempotencyKey: randomUUID() };
  await assert.rejects(runCapability(agent, 'k5_portal_publish_artifact', { ...input, version: artifact.version + 1 }), { code: 'CONFLICT' });
  await assert.rejects(runCapability(agent, 'k5_portal_publish_artifact', { ...input, artifactId: foreign.id, idempotencyKey: randomUUID() }), { code: 'NOT_FOUND' });
  await testDb.prepare('UPDATE vault_case SET lume_enabled=false WHERE id=?').run(caseId);
  await assert.rejects(runCapability(agent, 'k5_portal_publish_artifact', { ...input, idempotencyKey: randomUUID() }), { code: 'FORBIDDEN' });
  assert.equal(await testDb.prepare('SELECT 1 FROM client_portal_file WHERE client_id=?').get(client.id), undefined);
});

test('WebMCP: task delegation is discoverable, waits for confirmation and binds the version the person approved', async () => {
  const context = await office(), agent = { ...context, invocation: 'webmcp' as const };
  const { activity } = await createActivity(context, { kind: 'task', title: 'Revisar contrato' });
  const input = { activityId: activity.id, version: activity.version, idempotencyKey: randomUUID() };
  const pending = await proposal(runCapability(agent, 'k5_agenda_delegate_task', input));
  assert.equal(await testDb.prepare('SELECT 1 FROM agenda_delegation WHERE activity_id=?').get(activity.id), undefined);
  assert.equal((await decideAgentApproval(context, pending, 'cancel')).state, 'cancelled');
  await assert.rejects(delegateTask(context, { activityId: activity.id }, { ready: async () => true, expectedVersion: activity.version + 1 }), { code: 'CONFLICT' });
  const selection = moduleToolSelection(new Set(Object.keys(agentTools(agent))));
  const tools = selection.activeFor(['artifacts', 'portal', 'agenda']);
  assert.ok(tools.includes('k5_artifacts_delete'));
  assert.ok(tools.includes('k5_portal_publish_artifact'));
  assert.ok(tools.includes('k5_agenda_delegate_task'));
});

test('WebMCP: notification bulk tools respect the read cutoff, confirmation and personal office', async () => {
  const context = await office(), other = await office(), agent = { ...context, invocation: 'webmcp' as const };
  async function arrival(owner: typeof context, createdAt: string) {
    const id = randomUUID();
    await testDb.batch([
      eventInsertStatement(testDb, { id, officeId: owner.officeId, eventType: 'system.feedback.resolved', sourceKind: 'system',
        sourceId: null, sourceVersion: null, actorUserId: owner.userId, intendedRecipientIds: [owner.userId], data: {},
        dedupeKey: `toolkit:${id}`, createdAt, expiresAt: null, pushEligible: false }),
      testDb.prepare('INSERT INTO notification_recipient(event_id,office_id,user_id,created_at) VALUES(?,?,?,?)').bind(id, owner.officeId, owner.userId, createdAt),
    ]);
    return { id, createdAt };
  }
  const old = await arrival(context, '2026-10-10T12:00:00.000Z');
  await arrival(context, '2026-10-10T13:00:00.000Z');
  await arrival(other, '2026-10-10T11:00:00.000Z');
  assert.deepEqual(await runCapability(agent, 'k5_notifications_read_all', { cutoff: old }), { updated: 1 });
  assert.equal(await unreadCount(context), 1); assert.equal(await unreadCount(other), 1);
  const approvalId = await proposal(runCapability(agent, 'k5_notifications_delete_all', { idempotencyKey: randomUUID() }));
  assert.equal(await unreadCount(context), 1);
  assert.equal((await decideAgentApproval(context, approvalId, 'confirm')).state, 'confirmed');
  assert.equal(await unreadCount(context), 0); assert.equal(await unreadCount(other), 1);
  assert.equal((await decideAgentApproval(context, approvalId, 'confirm')).state, 'confirmed');
});

test('case history is available to the owner and rejects another office', async () => {
  const context = await office(), other = await office();
  const caseId = randomUUID();
  await testDb.prepare('INSERT INTO vault_case(id,office_id,name,created_by) VALUES(?,?,?,?)').run(caseId, context.officeId, 'Histórico', context.userId);
  const result = capabilities.k5_collaboration_case_activity.output.parse(await runCapability({ ...context, invocation: 'agent' }, 'k5_collaboration_case_activity', { caseId }));
  assert.deepEqual(result.activity, []);
  await assert.rejects(runCapability({ ...other, invocation: 'agent' }, 'k5_collaboration_case_activity', { caseId }), { code: 'NOT_FOUND' });
});
