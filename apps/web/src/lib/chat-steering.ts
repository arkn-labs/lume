import type { InputProcessor, ProcessLLMRequestArgs } from '@mastra/core/processors';

/** One instruction the person sent while Justisia was already working on this conversation. */
export type SteeringNote = { id: string; text: string };

/**
 * The notes waiting for the turn in flight, in the order they were sent. The steer route pushes and
 * the turn takes; both live in the same ChatRun (this process, or the conversation's Durable
 * Object), so no store is needed. A note the turn never takes is not persisted by the server: the
 * page that sent it sends it again as a normal message when the turn ends.
 */
export class SteeringMailbox {
  private pending: SteeringNote[] = [];
  private readonly seen = new Set<string>();

  /** True when the note is (or already was) in the mailbox; blank notes never enter it. */
  push(note: SteeringNote): boolean {
    if (!note.id || !note.text.trim()) return false;
    if (this.seen.has(note.id)) return true;
    this.seen.add(note.id);
    this.pending.push({ id: note.id, text: note.text });
    return true;
  }

  /** Every waiting note, in order; taking empties the mailbox. */
  take(): SteeringNote[] {
    const taken = this.pending;
    this.pending = [];
    return taken;
  }
}

const steeringText = (notes: readonly SteeringNote[]) =>
  `A pessoa enviou ${notes.length === 1 ? 'a mensagem abaixo' : 'as mensagens abaixo'} enquanto você trabalhava neste pedido. Considere ${notes.length === 1 ? 'isso' : 'cada uma'} a partir de agora, aproveitando o que já foi feito, sem recomeçar o trabalho:\n\n${notes.map(note => note.text).join('\n\n')}`;

type PromptMessage = { role: string; content: unknown };

/**
 * The prompt with each delivered batch back at the index where it first entered. The processor's
 * changes never persist to the loop's own message list, so every later request rebuilds the prompt
 * without the steering; re-inserting at the recorded index keeps the conversation append-only.
 */
export function insertSteering<T extends PromptMessage>(prompt: readonly T[], batches: ReadonlyArray<{ index: number; notes: readonly SteeringNote[] }>, makeMessage: (notes: readonly SteeringNote[]) => T): T[] {
  if (!batches.length) return [...prompt];
  const byIndex = new Map<number, SteeringNote[]>();
  for (const batch of [...batches].sort((a, b) => a.index - b.index)) {
    const index = Math.max(0, Math.min(batch.index, prompt.length));
    byIndex.set(index, [...(byIndex.get(index) ?? []), ...batch.notes]);
  }
  const result: T[] = [];
  for (let index = 0; index <= prompt.length; index += 1) {
    const notes = byIndex.get(index);
    if (notes?.length) result.push(makeMessage(notes));
    if (index < prompt.length) result.push(prompt[index]!);
  }
  return result;
}

/**
 * An input processor that reads the mailbox before each model call of the turn: notes that arrived
 * since the last call enter the prompt at its end, and stay there for the rest of the turn.
 * `onDelivered` fires once per note, when a model call is about to see it.
 */
export function createSteeringProcessor({ take, onDelivered }: { take: () => SteeringNote[]; onDelivered?: (notes: SteeringNote[]) => void }): InputProcessor {
  const batches: Array<{ index: number; notes: SteeringNote[] }> = [];
  return {
    id: 'k5-steering',
    name: 'Instruções durante o turno',
    processLLMRequest: ({ prompt }: ProcessLLMRequestArgs) => {
      const fresh = take();
      if (fresh.length) {
        batches.push({ index: prompt.length, notes: fresh });
        onDelivered?.(fresh);
      }
      if (!batches.length) return undefined;
      const messages = insertSteering(prompt as unknown as readonly PromptMessage[], batches, notes => ({
        role: 'user',
        content: [{ type: 'text', text: steeringText(notes) }],
      }));
      return { prompt: messages as unknown as typeof prompt };
    },
  };
}
