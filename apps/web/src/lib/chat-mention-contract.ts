import { z } from 'zod';

export const MAX_CHAT_MENTIONS = 12;

export const chatMentionKindSchema = z.enum([
  'artifact',
  'client',
  'case',
  'associate',
  'file',
  'page',
  'task',
]);
export type ChatMentionKind = z.infer<typeof chatMentionKindSchema>;

export const chatMentionSchema = z.object({
  kind: chatMentionKindSchema,
  id: z.string().min(1).max(128),
  caseId: z.string().min(1).max(128).nullable().optional(),
  label: z.string().trim().min(1).max(240),
  detail: z.string().trim().max(240).optional(),
  href: z.string().max(2048).optional(),
});
export type ChatMention = z.infer<typeof chatMentionSchema>;

export const chatMentionScopeSchema = z.object({
  kind: chatMentionKindSchema,
  id: z.string().min(1).max(128),
  caseId: z.string().min(1).max(128).nullable().optional(),
  label: z.string().trim().min(1).max(240).optional(),
  detail: z.string().trim().max(240).optional(),
  href: z.string().max(2048).optional(),
});
export type ChatMentionScopeItem = z.infer<typeof chatMentionScopeSchema>;

export const CHAT_MENTION_KIND_LABELS: Record<ChatMentionKind, string> = {
  artifact: 'Documento do Lume',
  client: 'Cliente',
  case: 'Caso',
  associate: 'Associado',
  file: 'Arquivo do Cofre',
  page: 'Página do caso',
  task: 'Tarefa',
};

export function mentionKey(item: Pick<ChatMentionScopeItem, 'kind' | 'id' | 'caseId'>): string {
  return `${item.kind}:${item.caseId ?? ''}:${item.id}`;
}

export function mentionPart(item: ChatMention) {
  return {
    type: 'data-mention' as const,
    id: `mention-${item.kind}-${item.id}`,
    data: item,
  };
}

export type ActiveMentionQuery = {
  start: number;
  end: number;
  query: string;
};

/**
 * Finds an active `@` mention query ending at `caret`, ignoring email addresses,
 * already-completed mentions in `selectedLabels`, and a dismissed `@` position.
 */
export function findActiveMention(
  text: string,
  caret: number,
  selectedLabels: readonly string[] = [],
  dismissedAt: number | null = null,
): ActiveMentionQuery | null {
  const pos = Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, pos);
  const at = before.lastIndexOf('@');
  if (at < 0 || dismissedAt === at) return null;
  if (at > 0 && !/[\s([{"]/.test(before[at - 1]!)) return null;
  const query = before.slice(at + 1);
  if (query.includes('\n') || query.length > 60 || query.startsWith(' ') || /\s{2,}/.test(query)) return null;
  const normalized = query.toLocaleLowerCase('pt-BR');
  for (const rawLabel of selectedLabels) {
    const label = rawLabel.trim().toLocaleLowerCase('pt-BR');
    if (label && (normalized === label || normalized.startsWith(`${label} `))) return null;
  }
  if (query.split(/\s+/).length > 4) return null;
  return { start: at, end: pos, query };
}

export function applyMentionSelection(
  text: string,
  mention: Pick<ActiveMentionQuery, 'start' | 'end'>,
  label: string,
): { text: string; caret: number } {
  const before = text.slice(0, mention.start);
  const after = text.slice(mention.end);
  const inserted = `@${label.trim()}`;
  const needsSpace = !after.startsWith(' ');
  const nextBefore = `${before}${inserted}${needsSpace ? ' ' : ''}`;
  return {
    text: `${nextBefore}${after}`,
    caret: nextBefore.length,
  };
}
