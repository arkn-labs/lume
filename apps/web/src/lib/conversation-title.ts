export const MAX_CONVERSATION_TITLE = 80;

/** A conversation's title from its first request: one line, cut at a word with "…", never inside one. */
export function titleFromRequest(text: string, max = MAX_CONVERSATION_TITLE) {
  const line = text.replace(/\s+/g, ' ').trim();
  if (!line) return 'Nova conversa';
  if (line.length <= max) return line;
  const budget = max - 1;
  const head = line.slice(0, budget);
  const space = head.lastIndexOf(' ');
  // Only a word longer than half the title (a link, a process number) is cut where it stands.
  const cut = line[budget] === ' ' ? head : space > budget / 2 ? head.slice(0, space) : head;
  return `${cut.replace(/[\s,;:.\-–—(]+$/, '')}…`;
}
