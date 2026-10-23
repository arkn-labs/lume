import type { HumanReviewItem } from './document-human-review-contract';

const MESSAGE_LIMIT = 18_000;

/** The message that hands the Lume every reply at once, each with the point and the text it answers. */
export function repliesMessage(items: readonly Pick<HumanReviewItem, 'label' | 'automaticStatus' | 'quote' | 'note'>[]) {
  const parts = items.map((item, index) => [
    `${index + 1}. ${item.label}`,
    `Comentário: ${item.automaticStatus}`,
    item.quote ? `Trecho: "${item.quote}"` : null,
    `Minha resposta: ${item.note.trim()}`,
  ].filter(Boolean).join('\n'));
  const message = `Ajuste o documento conforme minhas respostas aos comentários de revisão.\n\n${parts.join('\n\n')}`;
  return message.length > MESSAGE_LIMIT ? `${message.slice(0, MESSAGE_LIMIT - 1)}…` : message;
}
