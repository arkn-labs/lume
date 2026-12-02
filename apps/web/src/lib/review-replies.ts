import type { HumanReviewItem } from './document-human-review-contract';

const MESSAGE_LIMIT = 18_000;

type Decided = Pick<HumanReviewItem, 'decision' | 'note' | 'origin'>;

/** A comment is open until the person resolves it. */
export const isOpen = (item: Pick<HumanReviewItem, 'decision'>) => item.decision !== 'confirmed';
/**
 * A reply waits to be sent to the Lume, and so does a comment of the person's own, which is its
 * own request. A comment already sent waits for the Lume's next version instead.
 */
export const isReplied = (item: Decided) => item.origin === 'person'
  ? item.decision === 'pending' || item.decision === 'in_review'
  : item.decision === 'in_review' && item.note.trim().length > 0;

/** What "Enviar ao Lume" would send, and when it cannot, why not. */
export function sendState(items: readonly Decided[] | null): { count: number; reason: string | null } {
  if (!items) return { count: 0, reason: 'Aguarde os comentários carregarem.' };
  const count = items.filter(isReplied).length;
  if (count > 0) return { count, reason: null };
  const open = items.filter(isOpen);
  if (open.length === 0) return { count, reason: 'Não há comentário aberto para enviar.' };
  if (open.every(item => item.decision === 'needs_adjustment')) return { count, reason: 'Os comentários abertos já foram enviados. A Justisia os resolve na nova versão.' };
  return { count, reason: 'Responda um ponto da Justisia ou comente um trecho do texto para enviar.' };
}

/**
 * The message that hands the Lume every reply at once, each with the point and the text it answers.
 * The person's own comments go as they wrote them.
 */
export function repliesMessage(items: readonly Pick<HumanReviewItem, 'label' | 'automaticStatus' | 'quote' | 'note' | 'origin'>[]) {
  const parts = items.map((item, index) => (item.origin === 'person' ? [
    `${index + 1}. Meu comentário`,
    item.quote ? `Trecho: "${item.quote}"` : null,
    `Pedido: ${item.note.trim()}`,
  ] : [
    `${index + 1}. ${item.label}`,
    `Comentário: ${item.automaticStatus}`,
    item.quote ? `Trecho: "${item.quote}"` : null,
    `Minha resposta: ${item.note.trim()}`,
  ]).filter(Boolean).join('\n'));
  const message = `Ajuste o documento conforme minhas respostas e meus comentários de revisão.\n\n${parts.join('\n\n')}`;
  return message.length > MESSAGE_LIMIT ? `${message.slice(0, MESSAGE_LIMIT - 1)}…` : message;
}
