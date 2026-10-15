// Pure helpers for documents the agent writes in a conversation. No database or server imports,
// so they are unit tested directly (tests/artifact-edits.test.ts).

export type Edit = { find: string; replace: string };
export type EditFailure = { index: number; reason: 'missing' | 'ambiguous'; find: string };

const count = (text: string, part: string) => {
  let total = 0;
  for (let at = text.indexOf(part); at >= 0 && total < 2; at = text.indexOf(part, at + part.length)) total++;
  return total;
};

/**
 * Applies the edits in order, each against the text the previous one left. All or nothing: a
 * trecho that is missing or appears twice fails the whole call, because replacing "the first one"
 * silently is how a clause in the wrong section gets rewritten.
 */
export function applyEdits(content: string, edits: Edit[]): { content: string } | { failure: EditFailure } {
  let next = content;
  for (const [index, edit] of edits.entries()) {
    const found = count(next, edit.find);
    if (found !== 1) return { failure: { index, reason: found ? 'ambiguous' : 'missing', find: edit.find } };
    const at = next.indexOf(edit.find);
    next = `${next.slice(0, at)}${edit.replace}${next.slice(at + edit.find.length)}`;
  }
  return { content: next };
}

export function editFailureMessage(failure: EditFailure) {
  const excerpt = failure.find.length > 80 ? `${failure.find.slice(0, 77)}…` : failure.find;
  return failure.reason === 'missing'
    ? `A edição ${failure.index + 1} não encontrou o trecho "${excerpt}". Leia a versão atual com k5_artifacts_get e copie o trecho exato.`
    : `O trecho "${excerpt}" da edição ${failure.index + 1} aparece mais de uma vez. Inclua palavras vizinhas para torná-lo único.`;
}

/**
 * Tells the model which document the person has open beside the chat and, for a request made
 * from a selection, which excerpt it is about. The excerpt is the person's document text, so it is
 * quoted as data and cannot close its own block.
 */
export function documentFocusPrompt(document: { id: string; title: string; version: number }, excerpt?: string) {
  const name = document.title.replace(/["\n<>]/g, ' ').trim();
  const lines = [`Documento aberto ao lado da conversa: "${name}" (id ${document.id}, versão ${document.version}). Quando a pessoa falar do documento, do texto ou de um trecho sem dizer qual, é este.`];
  if (excerpt?.trim()) {
    lines.push(
      'A pessoa selecionou o trecho abaixo ao enviar esta mensagem.',
      `<trecho_selecionado>\n${excerpt.trim().replace(/<\/?\s*trecho_selecionado/gi, '[trecho')}\n</trecho_selecionado>`,
    );
  }
  return lines.join('\n');
}
