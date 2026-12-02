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
  artifact: 'Documento da Justisia',
  client: 'Cliente',
  case: 'Caso',
  associate: 'Associado',
  file: 'Arquivo do Cofre',
  page: 'Nota do caso',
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
