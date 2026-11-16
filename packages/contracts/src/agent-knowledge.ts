/**
 * The Lume's knowledge (Perfil → Personalizar Lume → Conhecimento), as the web and the native app show and edit it:
 * Cofre documents the Lume reads in every conversation ('always') or only searches when the subject calls for them
 * ('search'). The server keeps them per office and per person; these helpers know nothing about the database.
 */

export type KnowledgeScope = 'office' | 'personal';
export type KnowledgeMode = 'always' | 'search';
export type Knowledge = {
  id: string; documentId: string; name: string; status: string; characters: number;
  mode: KnowledgeMode; note: string; version: number;
};
/** A Cofre document that can become knowledge. */
export type KnowledgeCandidate = { id: string; name: string; status: string; characters: number; caseName: string | null };
export type KnowledgeList = { office: Knowledge[]; personal: Knowledge[]; budget: number };
/** What GET /api/agent/knowledge answers: the knowledge, its budget and the Cofre documents that can join it, newest first. */
export type KnowledgeSettings = KnowledgeList & { candidates: KnowledgeCandidate[] };

/** Characters of always-read text in one chat prompt, office and personal together. */
export const ALWAYS_BUDGET = 40_000;

export const KNOWLEDGE_MODE_LABEL: Record<KnowledgeMode, string> = { always: 'Ler sempre', search: 'Buscar quando precisar' };
export const KNOWLEDGE_MODE_HELP: Record<KnowledgeMode, string> = {
  always: 'O texto vai junto em toda conversa. Bom para documentos curtos que valem sempre, como um manual de redação.',
  search: 'O Lume procura no documento só quando o assunto pede. Bom para documentos longos, como contratos e modelos.',
};
export const KNOWLEDGE_STATUS_LABEL: Record<string, string> = { queued: 'Na fila', processing: 'Processando', ready: 'Pronto', failed: 'Falhou no processamento' };

/** Shown under the meter once the always-read documents pass the budget. */
export const KNOWLEDGE_OVER_BUDGET = 'O que passar do limite será buscado quando precisar.';

/** Short documents are cheap to read every time; longer ones default to search. */
const SHORT_DOCUMENT = 10_000;
export const defaultKnowledgeMode = (characters: number): KnowledgeMode => characters > 0 && characters <= SHORT_DOCUMENT ? 'always' : 'search';

/** One document as the person sees it, with every copy of it (office and personal) that a change applies to. */
export type KnowledgeEntry = { item: Knowledge; scope: KnowledgeScope; copies: { item: Knowledge; scope: KnowledgeScope }[] };

/** Mirrors the prompt: office first, each document once. */
export function knowledgeEntries(state: Pick<KnowledgeList, 'office' | 'personal'>): KnowledgeEntry[] {
  const copies = (['office', 'personal'] as const).flatMap(scope => state[scope].map(item => ({ item, scope })));
  const documents = [...new Set(copies.map(copy => copy.item.documentId))];
  return documents.map(documentId => {
    const own = copies.filter(copy => copy.item.documentId === documentId);
    return { ...own[0]!, copies: own };
  });
}

/** The characters the ready always-read documents take from the budget. */
export const alwaysReadChars = (entries: readonly KnowledgeEntry[]) =>
  entries.filter(({ item }) => item.mode === 'always' && item.status === 'ready').reduce((sum, { item }) => sum + item.characters, 0);

/** The size of a document's text for a row: "820", "12 mil". */
export const thousands = (value: number) => value >= 1000 ? `${Math.round(value / 1000).toLocaleString('pt-BR')} mil` : value.toLocaleString('pt-BR');

/** The meter's figure: "12 mil de 40 mil". */
export const knowledgeUsage = (used: number, budget: number) => `${thousands(used)} de ${thousands(budget)}`;

/** The row's detail: the text's size once processed, the processing state before. */
export const knowledgeMeta = (item: Pick<Knowledge, 'status' | 'characters'>) =>
  item.status === 'ready' ? `${thousands(item.characters)} caracteres` : KNOWLEDGE_STATUS_LABEL[item.status] ?? item.status;
