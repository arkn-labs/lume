import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Owner } from '@/lib/ai-store';
import type { Transaction } from '@/lib/database';
import { aclReadTransaction } from '@/lib/acl-transaction';
import { assertWorkspaceSession, type WorkspaceContext } from '@/lib/application/context';
import { captureOperationalError } from '@/lib/observability/report';
import { CapabilityError } from '@/lib/capabilities/errors';
import { questionVersion, type EvaluationSource } from './contracts';
import { digest } from './chronology';

export async function recordUsageExample(tx: Transaction, scope: Owner & Pick<WorkspaceContext, 'caseScope'>, source: EvaluationSource, input: unknown, requestedModel: string | null = null) {
  const owner = { userId: scope.userId, officeId: scope.caseScope?.homeOfficeId ?? scope.officeId };
  if (!await tx.prepare('SELECT 1 FROM office_member WHERE office_id=? AND user_id=? FOR SHARE').get(owner.officeId, owner.userId))
    throw new CapabilityError('FORBIDDEN', 'Seu acesso ao escritório foi removido.');
  const identity = source.kind === 'memory' ? { kind: source.kind, conversationId: source.conversationId, messageId: source.messageId } : source;
  const inputDigest = digest(input), sourceKey = digest({ source: identity, inputDigest, questionVersion });
  await tx.prepare(`INSERT INTO usage_evaluation_example
    (id,office_id,user_id,kind,source_key,source_meta,input_digest,question_version,requested_model,artifact_id,conversation_id,reference_id)
    VALUES(?,?,?,?,?,?::jsonb,?,?,?,?,?,?) ON CONFLICT(office_id,user_id,kind,source_key) DO NOTHING`)
    .run(randomUUID(), owner.officeId, owner.userId, source.kind, sourceKey, JSON.stringify(source), inputDigest, questionVersion, requestedModel,
      source.kind === 'chronology' ? source.artifactId : null,
      source.kind === 'memory' ? source.conversationId : null,
      source.kind === 'ranking' ? source.referenceId : null);
  await tx.prepare(`DELETE FROM usage_evaluation_example WHERE id IN (
    SELECT id FROM usage_evaluation_example WHERE office_id=? AND user_id=? AND kind=? AND label IS NULL
    ORDER BY created_at DESC,id DESC OFFSET 250)`)
    .run(owner.officeId, owner.userId, source.kind);
}

export async function captureUsageExamples(tx: Transaction, action: () => Promise<void>) {
  await tx.prepare('SAVEPOINT usage_evaluation_capture').run();
  try { await action(); }
  catch (error) {
    await tx.prepare('ROLLBACK TO SAVEPOINT usage_evaluation_capture').run();
    captureOperationalError(error, 'usage-evaluation.capture');
  } finally { await tx.prepare('RELEASE SAVEPOINT usage_evaluation_capture').run(); }
}

export async function recordMemoryExample(context: WorkspaceContext, input: { conversationId: string; messageId: string; text: string; changed: boolean; requestedModel: string }) {
  const { messageText } = await import('./sources');
  const officeId = context.caseScope?.homeOfficeId ?? context.officeId;
  await aclReadTransaction(async tx => {
    await assertWorkspaceSession(context, tx);
    const row = await tx.prepare('SELECT messages FROM ai_conversation WHERE id=? AND office_id=? AND user_id=?')
      .get<{ messages: string }>(input.conversationId, officeId, context.userId);
    const message = row && messageText(row.messages, input.messageId);
    if (message && message === input.text) await recordUsageExample(tx, context, { kind: 'memory', conversationId: input.conversationId, messageId: input.messageId, changed: input.changed }, { message }, input.requestedModel);
    await assertWorkspaceSession(context, tx);
  });
}
