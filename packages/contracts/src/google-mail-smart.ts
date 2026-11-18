import { z } from 'zod';

/**
 * The e-mail module's smart options, as the web's mail-insights and mail-triage routes answer them: a period's
 * overview, one conversation's overview and replies, and a page sorted by subject and priority. The web and the app
 * read the same shapes.
 */
export const digestPeriods = ['day', 'week', 'month'] as const;
export type DigestPeriod = (typeof digestPeriods)[number];

export const digestPeriodNames: Record<DigestPeriod, string> = { day: 'Dia', week: 'Semana', month: 'Mês' };
export const digestPeriodSpan: Record<DigestPeriod, string> = { day: 'das últimas 24 horas', week: 'dos últimos 7 dias', month: 'dos últimos 30 dias' };

export const replyIntents = ['confirm', 'answer', 'request_info', 'schedule', 'decline', 'acknowledge', 'follow_up'] as const;
export type ReplyIntent = (typeof replyIntents)[number];

export const emailInsightInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('digest'), period: z.enum(digestPeriods) }).strict(),
  z.object({ kind: z.literal('thread'), threadId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/) }).strict(),
]);

export const digestThreadSchema = z.object({ threadId: z.string(), subject: z.string(), from: z.string(), date: z.string(), unread: z.boolean() });
export type DigestThread = z.infer<typeof digestThreadSchema>;
export const emailDigestSchema = z.object({
  period: z.enum(digestPeriods), generatedAt: z.string(), count: z.number(), truncated: z.boolean(), judged: z.boolean(), headline: z.string(),
  attention: z.array(digestThreadSchema.extend({ reason: z.string(), needsReply: z.boolean().nullable() })),
  themes: z.array(z.object({ title: z.string(), summary: z.string(), threads: z.array(digestThreadSchema) })),
});
export type EmailDigest = z.infer<typeof emailDigestSchema>;
export const threadInsightSchema = z.object({
  threadId: z.string(), generatedAt: z.string(), overview: z.string(), points: z.array(z.string()),
  needsReply: z.boolean().nullable(), judged: z.boolean(),
  replies: z.array(z.object({ intent: z.enum(replyIntents), label: z.string(), body: z.string(), seedId: z.string().optional() })),
});
export type ThreadInsight = z.infer<typeof threadInsightSchema>;

export const emailInsightResultSchema = z.union([
  z.object({ status: z.literal('ready'), digest: emailDigestSchema }),
  z.object({ status: z.literal('ready'), insight: threadInsightSchema }),
]);
export type EmailInsightResult =
  | { status: 'ready'; digest: EmailDigest }
  | { status: 'ready'; insight: ThreadInsight };

export const emailTriageInput = z.object({ threadIds: z.array(z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/)).min(1).max(20) }).strict();
export const emailTriageItem = z.object({
  threadId: z.string(),
  category: z.enum(['clients', 'proceedings', 'finance', 'scheduling', 'informational', 'other']),
  priority: z.enum(['low', 'normal', 'high']),
  needsReply: z.boolean().nullable(),
  uncertain: z.boolean(),
  analyzedAt: z.string(),
});
export type EmailTriageItem = z.infer<typeof emailTriageItem>;
export const emailTriageResult = z.object({ status: z.enum(['evaluated', 'partial', 'disabled', 'unavailable', 'budget_exceeded']), items: z.array(emailTriageItem) });
export type EmailTriageResult = z.infer<typeof emailTriageResult>;

/** The web's labels of a classified conversation, and the order "Prioridade" sorts by. */
export const triageCategoryLabels: Record<EmailTriageItem['category'], string> = {
  clients: 'Clientes', proceedings: 'Processos', finance: 'Financeiro', scheduling: 'Agenda',
  informational: 'Informativo', other: 'Outros',
};
export const triagePriorityLabels: Record<EmailTriageItem['priority'], string> = { high: 'Alta', normal: 'Normal', low: 'Baixa' };
export const triagePriorityOrder: Record<EmailTriageItem['priority'], number> = { high: 0, normal: 1, low: 2 };
