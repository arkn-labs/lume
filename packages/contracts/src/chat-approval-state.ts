import { z } from 'zod';
import type { UIMessage } from 'ai';
import { statusWords } from '@k5/contracts/agenda';

export const approvalDecision = z.object({
  state: z.enum(['confirmed', 'cancelled', 'failed']),
  result: z.string(),
  href: z.string().optional(),
});
export type ApprovalDecision = z.infer<typeof approvalDecision>;
export type ApprovalState = 'pending' | ApprovalDecision['state'];

export function applyApprovalDecisions(messages: UIMessage[], decisions: ReadonlyMap<string, ApprovalDecision>): UIMessage[] {
  return messages.map(message => ({ ...message, parts: message.parts.map(part => {
    if (part.type !== 'data-approval' || !part.data || typeof part.data !== 'object' || !('approvalId' in part.data) || typeof part.data.approvalId !== 'string') return part;
    const decision = decisions.get(part.data.approvalId);
    return decision ? { ...part, data: { ...part.data, ...decision } } : part;
  }) }));
}

/** A confirmation card's state in the person's words, on the web and in the app. */
export const APPROVAL_STATE_LABELS = {
  pending: 'Aguardando sua confirmação',
  confirmed: 'Confirmado',
  cancelled: 'Cancelado',
  failed: 'Não concluído',
} as const satisfies Record<ApprovalState, string>;

/** The state line of a card: its state, then what the server said, without saying the state twice. */
export function approvalOutcome(state: ApprovalState, result?: string): string {
  const label = APPROVAL_STATE_LABELS[state];
  if (!result) return label;
  return result.startsWith(label) ? result : `${label} · ${result}`;
}

const LEGACY_TASK_CARD = /^Publicar a tarefa compartilhada [\s\S]*\bEstado (pending|in_progress|completed|cancelled)\b/;

/**
 * The card's text as the server stored it. Shared-task cards saved before the server named the
 * task state in Portuguese (T72) still read "Notas. . Estado pending. Prazo . ..."; those are
 * written the way the server writes them now: the state in Portuguese, no empty notes or deadline.
 */
export function approvalSummary(summary: string): string {
  if (!LEGACY_TASK_CARD.test(summary)) return summary;
  return summary
    .replace(/\bEstado (pending|in_progress|completed|cancelled)\b/, (_, state: keyof typeof statusWords) => `Estado ${statusWords[state]}`)
    .replace(/\. \. /g, '. ')
    .replace(/\bPrazo \.(?= |$)/, 'Sem prazo.');
}
