import type { HumanReviewItem } from './document-human-review-contract';

const MESSAGE_LIMIT = 18_000;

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
