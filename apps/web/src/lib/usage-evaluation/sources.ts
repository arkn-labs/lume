import 'server-only';
import { z } from 'zod';
import type { Transaction } from '@/lib/database';
import type { WorkspaceContext } from '@/lib/application/context';
import { artifactPolicy, assertPolicyAccess, parsePolicy } from '@/lib/content-policy';
import { readProvenance, sourceAccess } from '@/lib/case-pages/provenance';
import { assertResearchCaseAccess } from '@/lib/research/case-profile';
import { requireMaterialSnapshot } from '@/lib/research/case-material';
import { chronologyChanges } from './chronology';
import type { EvaluationSource, UsageExample } from './contracts';

const messagesSchema = z.array(z.object({ id: z.string(), role: z.string(), parts: z.array(z.unknown()) }));
const textPart = z.object({ type: z.literal('text'), text: z.string() });
export function messageText(raw: string, messageId: string) {
  const parsed = messagesSchema.safeParse(JSON.parse(raw));
  const message = parsed.success ? parsed.data.find(item => item.id === messageId && item.role === 'user') : undefined;
  if (!message) return null;
  const text = message.parts.flatMap(part => { const result = textPart.safeParse(part); return result.success ? [result.data.text] : []; }).join('\n').trim();
  return text && Buffer.byteLength(text) <= 8000 ? text : null;
}

const assessmentInput = z.object({
  state: z.object({
    profile: z.object({ legalQuestion: z.string().trim().min(1), documentedFacts: z.array(z.object({ text: z.string() })), allegedFacts: z.array(z.string()) }),
    judgment: z.object({ title: z.string(), excerpts: z.array(z.object({ text: z.string() })) }),
  }),
  policy: z.unknown(),
});
export function rankingInput(raw: unknown) {
  const value = assessmentInput.safeParse(typeof raw === 'string' ? JSON.parse(raw) : raw);
  if (!value.success || !value.data.state.judgment.excerpts.some(excerpt => excerpt.text.trim())) return null;
  return { title: value.data.state.judgment.title,
    input: { question: value.data.state.profile.legalQuestion,
      facts: [...value.data.state.profile.documentedFacts.map(fact => fact.text), ...value.data.state.profile.allegedFacts].join('\n'),
      excerpt: value.data.state.judgment.excerpts.map(excerpt => excerpt.text).join('\n') },
    policy: parsePolicy(value.data.policy),
  };
}

type ExampleContent = { title: string; input: UsageExample['input']; observed: UsageExample['observed'] };
export async function readExampleSource(context: WorkspaceContext, source: EvaluationSource, tx: Transaction): Promise<ExampleContent | null> {
  switch (source.kind) {
    case 'memory': {
      const row = await tx.prepare('SELECT title,messages FROM ai_conversation WHERE id=? AND office_id=? AND user_id=?')
        .get<{ title: string; messages: string }>(source.conversationId, context.officeId, context.userId);
      if (!row) return null;
      const provenance = await readProvenance(context, 'conversation', source.conversationId, tx);
      await sourceAccess(context.userId, provenance?.dependencies ?? [], tx);
      const message = messageText(row.messages, source.messageId);
      return message ? { title: row.title, input: { message }, observed: { memoryChanged: source.changed } } : null;
    }
    case 'chronology': {
      const rows = await tx.prepare(`SELECT a.title,v.version,v.content FROM ai_artifact a JOIN ai_artifact_version v ON v.artifact_id=a.id
        WHERE a.id=? AND a.office_id=? AND a.user_id=? AND a.kind='chronology' AND v.version IN (?,?)`)
        .all<{ title: string; version: number; content: string }>(source.artifactId, context.officeId, context.userId, source.beforeVersion, source.afterVersion);
      const before = rows.find(row => row.version === source.beforeVersion), after = rows.find(row => row.version === source.afterVersion);
      if (!before || !after) return null;
      await assertPolicyAccess(context.userId, await artifactPolicy(context, source.artifactId, tx, source.beforeVersion), tx);
      await assertPolicyAccess(context.userId, await artifactPolicy(context, source.artifactId, tx, source.afterVersion), tx);
      const change = chronologyChanges(before.content, after.content).find(item => item.quoteDigest === source.quoteDigest);
      return change ? { title: after.title, input: change.input, observed: change.observed } : null;
    }
    case 'ranking': {
      const row = await tx.prepare(`SELECT a.input_snapshot,r.case_id,r.material_version_id FROM research_case_reference r JOIN research_case_assessment a ON a.id=r.assessment_id
        WHERE r.id=? AND r.office_id=? AND r.created_by=? AND r.deleted_at IS NULL AND a.id=?`)
        .get<{ input_snapshot: unknown; case_id: string; material_version_id: string }>(source.referenceId, context.officeId, context.userId, source.assessmentId);
      if (!row) return null;
      await assertResearchCaseAccess(context, row.case_id, tx);
      if (!(await requireMaterialSnapshot(row.material_version_id, tx)).aiAllowed) return null;
      const value = rankingInput(row.input_snapshot);
      if (!value) return null;
      await assertPolicyAccess(context.userId, value.policy, tx);
      return { title: value.title, input: value.input, observed: { selected: true } };
    }
  }
}
