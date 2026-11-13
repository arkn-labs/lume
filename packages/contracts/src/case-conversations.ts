/** A row of the case's Conversas: `documents` counts the Lume documents it produced for the case (0: it only cited it). */
export type CaseConversationRow = { id: string; title: string; at: string; documents: number };

/**
 * Conversas of a case: the conversations that cited it (`cited`, from the API) and those that produced
 * one of its Lume documents (`artifacts`), once each, newest first. The person's live list (`live`) has
 * the last word on the title and the date, so a rename or a new message shows at once.
 */
export function caseConversationRows(
  cited: readonly { id: string; title: string; updatedAt: string }[],
  artifacts: readonly { title: string; updatedAt: string; conversationId?: string | null }[],
  live: readonly { id: string; title: string; updatedAt: string }[],
): CaseConversationRow[] {
  const known = new Map(live.map((item) => [item.id, item]));
  const rows = new Map<string, CaseConversationRow>();
  const later = (a: string, b: string) => (a > b ? a : b);
  for (const item of cited) rows.set(item.id, { id: item.id, title: item.title, at: item.updatedAt, documents: 0 });
  for (const item of artifacts) {
    if (!item.conversationId) continue;
    const current = rows.get(item.conversationId);
    rows.set(item.conversationId, {
      id: item.conversationId, title: current?.title || item.title,
      at: current ? later(current.at, item.updatedAt) : item.updatedAt, documents: (current?.documents ?? 0) + 1,
    });
  }
  return [...rows.values()].map((row) => {
    const current = known.get(row.id);
    return current ? { ...row, title: current.title || row.title, at: current.updatedAt } : row;
  }).sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}

/** The row's second line, as the web writes it. */
export function caseConversationNote(documents: number) {
  return documents === 0 ? 'Citou este caso' : documents === 1 ? '1 documento deste caso' : `${documents} documentos deste caso`;
}
