import 'server-only';
import { database } from '@/lib/database';
import { createConversation, conversation, renameConversation as storeRenameConversation } from '@/lib/ai-store';
import { requireAgentApproval } from './approvals-service';
import { caseAccess } from '@/lib/collaboration/access';
import { forgetThread, describeMemory, clearMemory, upsertMemoryEntry, removeMemoryEntryById } from '@/lib/agent-memory';
import { CapabilityError } from '@/lib/capabilities/errors';
import type { CapabilityInput, CapabilityOutput } from '@/lib/capabilities/contracts';
import type { WorkspaceContext } from './context';

export async function listConversations(context: WorkspaceContext, input: CapabilityInput<'k5_conversations_list'>): Promise<CapabilityOutput<'k5_conversations_list'>> {
  const limit = input.limit ?? 50;
  // hasDocument: the conversation produced a document the same person owns in the same office.
  // running: a turn holds its lease now (chat-lease.ts); a finished turn sets busy_until back to 0.
  const rows = await database.prepare(
    `SELECT c.id, c.title, c.updated_at AS updatedAt,
      EXISTS (SELECT 1 FROM ai_artifact a WHERE a.conversation_id=c.id AND a.office_id=? AND a.user_id=?) AS hasDocument,
      c.busy_until > (extract(epoch FROM clock_timestamp()) * 1000)::bigint AS running
    FROM ai_conversation c WHERE c.office_id=? AND c.user_id=? ORDER BY c.updated_at DESC LIMIT ?`
  ).all(context.officeId, context.userId, context.officeId, context.userId, limit) as Array<{ id: string; title: string; updatedAt: string; hasDocument: unknown; running: unknown }>;
  const yes = (value: unknown) => value === true || value === 1 || value === 't';
  return { conversations: rows.map(row => ({ ...row, hasDocument: yes(row.hasDocument), running: yes(row.running) })) };
}

export async function getConversation(context: WorkspaceContext, input: CapabilityInput<'k5_conversations_get'>): Promise<CapabilityOutput<'k5_conversations_get'>> {
  const stored = await conversation(database, { officeId: context.officeId, userId: context.userId }, input.conversationId);
  if (!stored) throw new CapabilityError('NOT_FOUND', 'Conversa não encontrada.');
  return {
    conversation: stored.conversation,
    messageCount: stored.messages.length,
  };
}

export async function createNewConversation(context: WorkspaceContext, input: CapabilityInput<'k5_conversations_create'>): Promise<CapabilityOutput<'k5_conversations_create'>> {
  const created = await createConversation(database, { officeId: context.officeId, userId: context.userId });
  if (input.title?.trim()) {
    await database.prepare('UPDATE ai_conversation SET title=? WHERE id=? AND office_id=? AND user_id=?')
      .run(input.title.trim(), created.id, context.officeId, context.userId);
    created.title = input.title.trim();
  }
  return { conversation: created };
}

export async function renameConversation(context: WorkspaceContext, input: CapabilityInput<'k5_conversations_rename'>): Promise<CapabilityOutput<'k5_conversations_rename'>> {
  const renamed = await storeRenameConversation(database, context, input.conversationId, input.title);
  if (!renamed) throw new CapabilityError('NOT_FOUND', 'Conversa não encontrada.');
  return { conversation: renamed };
}

/** Shared-case access never makes another person's private conversations visible. */
export async function listCaseConversations(context: WorkspaceContext, caseId: string) {
  await caseAccess(context.userId, caseId);
  const conversations = await database.prepare(`SELECT c.id,c.title,c.updated_at AS updatedAt
    FROM ai_conversation_case cited
    JOIN ai_conversation c ON c.id=cited.conversation_id
      AND c.office_id=cited.office_id AND c.user_id=cited.user_id
    WHERE cited.case_id=? AND cited.office_id=? AND cited.user_id=?
    ORDER BY c.updated_at DESC,c.id DESC LIMIT 50`)
    .all<{ id: string; title: string; updatedAt: string }>(caseId, context.officeId, context.userId);
  return { conversations };
}

export async function deleteConversation(context: WorkspaceContext, input: CapabilityInput<'k5_conversations_delete'>): Promise<CapabilityOutput<'k5_conversations_delete'>> {
  const row = await database.prepare('SELECT id, busy_until FROM ai_conversation WHERE id=? AND office_id=? AND user_id=?')
    .get(input.conversationId, context.officeId, context.userId) as { id: string; busy_until: number } | undefined;
  if (!row) throw new CapabilityError('NOT_FOUND', 'Conversa não encontrada.');
  if (row.busy_until > Date.now()) throw new CapabilityError('CONFLICT', 'Não é possível excluir uma conversa com resposta em processamento.');
  await requireAgentApproval(context, 'k5_conversations_delete', input.approvalId, { conversationId: input.conversationId }, input.conversationId, 'Excluir uma conversa pede confirmação.');

  await database.prepare('DELETE FROM ai_conversation WHERE id=? AND office_id=? AND user_id=?').run(input.conversationId, context.officeId, context.userId);
  await forgetThread(context, input.conversationId);
  return { success: true };
}

export async function getMemory(context: WorkspaceContext): Promise<CapabilityOutput<'k5_memory_get'>> {
  return describeMemory(context);
}

export async function upsertAgentMemory(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_memory_upsert'>,
): Promise<CapabilityOutput<'k5_memory_upsert'>> {
  const result = await upsertMemoryEntry(context, { ...input, source: 'agent' });
  return {
    entry: { id: result.entry.id, category: result.entry.category, content: result.entry.content },
    totalEntries: result.totalEntries,
    remainingChars: result.remainingChars,
  };
}

export async function deleteAgentMemoryEntry(
  context: WorkspaceContext,
  input: CapabilityInput<'k5_memory_delete'>,
): Promise<CapabilityOutput<'k5_memory_delete'>> {
  return removeMemoryEntryById(context, input.id);
}

export async function clearAgentMemory(context: WorkspaceContext): Promise<CapabilityOutput<'k5_memory_clear'>> {
  return clearMemory(context);
}
