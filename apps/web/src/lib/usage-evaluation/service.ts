import 'server-only';
import { z } from 'zod';
import type { Transaction } from '@/lib/database';
import { documentTransaction } from '@/lib/documents/service';
import type { WorkspaceContext } from '@/lib/application/context';
import { CapabilityError } from '@/lib/capabilities/errors';
import { digest } from './chronology';
import { reviewSchema, sourceSchema, type UsageExample } from './contracts';
import { readExampleSource } from './sources';

type ExampleRow = { id: string; kind: UsageExample['kind']; source_meta: unknown; input_digest: string; question_version: string;
  requested_model: string | null; label: string | null; review_version: number; reviewed_at: string | null; created_at: string };
const reviewedLabel = z.enum(['remember', 'temporary', 'confirmed', 'relevant', 'irrelevant', 'skip']);
async function assertMember(context: WorkspaceContext, tx: Transaction) {
  if (!await tx.prepare('SELECT 1 FROM office_member WHERE office_id=? AND user_id=? FOR SHARE').get(context.officeId, context.userId))
    throw new CapabilityError('FORBIDDEN', 'Seu acesso ao escritório foi removido.');
}

async function example(context: WorkspaceContext, row: ExampleRow, tx: Transaction): Promise<UsageExample | null> {
  const source = sourceSchema.parse(row.source_meta);
  if (source.kind !== row.kind) return null;
  let content: Awaited<ReturnType<typeof readExampleSource>>;
  try { content = await readExampleSource(context, source, tx); }
  catch (error) {
    if (error instanceof CapabilityError && ['FORBIDDEN', 'NOT_FOUND', 'NOT_READY', 'CONFLICT', 'SOURCE_UNAVAILABLE'].includes(error.code)) return null;
    throw error;
  }
  if (!content || digest(content.input) !== row.input_digest) return null;
  const group = source.kind === 'memory' ? source.conversationId : source.kind === 'chronology' ? source.artifactId
    : 'question' in content.input ? digest([content.input.question, content.input.facts]) : digest(content.input);
  const base = { id: row.id, title: content.title, createdAt: row.created_at, inputDigest: row.input_digest,
    questionVersion: row.question_version, requestedModel: row.requested_model,
    split: parseInt(digest([context.officeId, context.userId, source.kind, group]).slice(0, 8), 16) % 5 === 0 ? 'validation' as const : 'development' as const,
    review: row.label && row.reviewed_at
      ? { kind: 'reviewed' as const, version: row.review_version, label: reviewedLabel.parse(row.label), reviewedAt: row.reviewed_at }
      : { kind: 'pending' as const, version: row.review_version },
  };
  if (source.kind === 'memory' && 'message' in content.input && 'memoryChanged' in content.observed)
    return { ...base, kind: 'memory', input: content.input, observed: content.observed };
  if (source.kind === 'chronology' && 'quote' in content.input && 'before' in content.observed)
    return { ...base, kind: 'chronology', input: content.input, observed: content.observed };
  if (source.kind === 'ranking' && 'question' in content.input && 'selected' in content.observed)
    return { ...base, kind: 'ranking', input: content.input, observed: content.observed };
  return null;
}

export async function listUsageExamples(context: WorkspaceContext) {
  return documentTransaction(context, async tx => {
    await assertMember(context, tx);
    const rows = await tx.prepare(`SELECT * FROM usage_evaluation_example WHERE office_id=? AND user_id=?
      ORDER BY (label IS NULL) DESC,created_at DESC,id DESC LIMIT 150`).all<ExampleRow>(context.officeId, context.userId);
    const examples: UsageExample[] = [];
    for (const row of rows) { const value = await example(context, row, tx); if (value) examples.push(value); }
    return examples;
  });
}

export async function reviewUsageExample(context: WorkspaceContext, raw: unknown) {
  const input = reviewSchema.parse(raw);
  return documentTransaction(context, async tx => {
    await assertMember(context, tx);
    const row = await tx.prepare('SELECT * FROM usage_evaluation_example WHERE id=? AND office_id=? AND user_id=? FOR UPDATE')
      .get<ExampleRow>(input.id, context.officeId, context.userId);
    if (!row || row.kind !== input.kind) throw new CapabilityError('NOT_FOUND', 'Exemplo não encontrado.');
    const value = await example(context, row, tx);
    if (!value || input.inputDigest !== value.inputDigest || input.version !== row.review_version)
      throw new CapabilityError('CONFLICT', 'O exemplo ou a conferência mudou. Recarregue a lista.');
    await tx.prepare(`UPDATE usage_evaluation_example SET label=?,review_version=review_version+1,reviewed_at=CURRENT_TIMESTAMP
      WHERE id=? AND office_id=? AND user_id=?`).run(input.label, row.id, context.officeId, context.userId);
    return { saved: true };
  });
}

export async function exportUsageDataset(context: WorkspaceContext) {
  return documentTransaction(context, async tx => {
    await assertMember(context, tx);
    const rows = await tx.prepare(`SELECT * FROM usage_evaluation_example WHERE office_id=? AND user_id=? AND label IS NOT NULL AND label<>'skip'
      ORDER BY created_at,id`).all<ExampleRow>(context.officeId, context.userId);
    const examples = [];
    for (const row of rows) {
      const value = await example(context, row, tx);
      if (!value || value.review.kind !== 'reviewed') continue;
      const expected = value.kind === 'chronology' ? value.observed.after : value.review.label;
      examples.push({ id: value.id, kind: value.kind, source: sourceSchema.parse(row.source_meta), input: value.input, observed: value.observed, expected, inputDigest: value.inputDigest,
        questionVersion: value.questionVersion, requestedModel: value.requestedModel, split: value.split,
        reviewVersion: value.review.version, reviewedAt: value.review.reviewedAt, createdAt: value.createdAt });
    }
    const outcomes = new Map<string, Set<string>>();
    for (const item of examples) {
      const key = `${item.kind}:${item.inputDigest}`;
      const values = outcomes.get(key) ?? new Set<string>(); values.add(JSON.stringify(item.expected)); outcomes.set(key, values);
    }
    const seen = new Set<string>();
    return { schemaVersion: 'lume.usage-evaluation.v1', purpose: 'private_evaluation', locale: 'pt-BR', exportedAt: new Date().toISOString(),
      examples: examples.filter(item => {
        const key = `${item.kind}:${item.inputDigest}`;
        if (outcomes.get(key)?.size !== 1 || seen.has(key)) return false;
        seen.add(key); return true;
      }),
      conflictingInputs: [...outcomes.values()].filter(values => values.size > 1).length };
  });
}
