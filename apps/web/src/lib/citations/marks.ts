// The verification marks the prompts ask the model to write beside each citation (chat-turn.ts,
// playbooks): [conferido mês/ano] when the official text was read in the conversation, [consolidado]
// for a stable provision not read, [verificar] and [verificar-dispositivo] for what came from memory.
// Screens show them as colored words, never as bracket text; copied text keeps them in plain words.

export type MarkTone = 'success' | 'warning' | 'muted';
export type TextPart = { text: string; mark?: never } | { text: string; mark: MarkTone };

const MARK = String.raw`\[(?:conferido [a-z]{3}\/\d{4}|consolidado|verificar(?:-dispositivo)?)\]`;

function markOf(raw: string): { text: string; mark: MarkTone } | null {
  const value = raw.toLowerCase();
  if (value.startsWith('[conferido ')) return { text: value.slice(1, -1), mark: 'success' };
  if (value === '[consolidado]') return { text: 'estável', mark: 'muted' };
  if (value === '[verificar]' || value === '[verificar-dispositivo]') return { text: 'a verificar', mark: 'warning' };
  return null;
}

/** A text with its verification marks apart, for the screen to show them in color. */
export function splitMarks(value: string): TextPart[] {
  // A sentence's period stays with the sentence, not after the colored mark.
  return value.replace(new RegExp(String.raw`\s*(${MARK})\.`, 'gi'), '.$1').split(new RegExp(String.raw`\s*(${MARK})`, 'i')).filter(Boolean)
    .map((part): TextPart => markOf(part) ?? { text: part });
}

export const hasMarks = (value: string) => new RegExp(MARK, 'i').test(value);

/** Copied text: "(conferido dez/2026)" and "(a verificar)" read as words in an e-mail or a petition draft. */
export const plainMarks = (value: string) => value.replace(new RegExp(MARK, 'gi'), raw => `(${markOf(raw)!.text})`);

const OPENINGS = ['[consolidado]', '[verificar-dispositivo]', '[conferido '];

/** While the answer streams, a mark still being written ("[confer") stays off screen until it closes. */
export function dropPartialMark(value: string) {
  const tail = /\s*(\[[^\]\n]{0,24})$/.exec(value);
  if (!tail) return value;
  const open = tail[1]!.toLowerCase();
  const partial = OPENINGS.some(mark => mark.startsWith(open)) || /^\[conferido [a-z]{0,3}(?:\/\d{0,4})?$/.test(open);
  return partial ? value.slice(0, tail.index) : value;
}
