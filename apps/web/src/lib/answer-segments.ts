/** What goes between two text blocks of one answer (around a tool call) when the model wrote no break of its own. */
export const SEGMENT_BREAK = '\n\n';

export function segmentBreak(answer: string, next: string): string {
  if (!answer || !next || /\s$/.test(answer) || /^\s/.test(next)) return '';
  return SEGMENT_BREAK;
}

/** Keeps the text blocks of a streamed answer apart: `open` at each `text-start`, `delta` for each `text-delta`. */
export function segmentJoiner() {
  let opening = false;
  return {
    open() { opening = true; },
    delta(answer: string, text: string): string {
      if (!opening || !text) return text;
      opening = false;
      return segmentBreak(answer, text) + text;
    },
  };
}
