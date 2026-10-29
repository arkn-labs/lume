// Plain-text statuses for the citation check, shared by the chat and the document's comments.
import type { CitationItem, CitationStatus } from './verdict';
import { lawHref, type CitationLaw } from './laws';

export const citationStatusLabel: Record<CitationStatus, string> = {
  verified: 'Confere com a fonte consultada',
  weak: 'A fonte sustenta só em parte',
  contradicted: 'A fonte diz o contrário',
  no_source: 'Fonte correspondente não identificada',
  unchecked: 'Não verificada',
};
export const citationKindLabel = { statute: 'Norma', precedent: 'Precedente' } as const;
export const citationLabel = (item: CitationItem) => item.source?.hasContent === false ? 'Link disponível; conteúdo não conferido'
  // Nothing consulted backs it, but the official text is one click away.
  : item.status === 'no_source' && item.law ? 'Não conferida; leia o artigo no texto oficial'
  : citationStatusLabel[item.status];
export const toReview = (items: CitationItem[]) => items.filter(item => item.status !== 'verified');
/** Only web links become anchors; anything else stays text. */
export const sourceHref = (url: string | null | undefined) => url && /^https?:\/\//i.test(url) ? url : null;

const severity: Record<CitationStatus, number> = { contradicted: 0, no_source: 1, weak: 2, unchecked: 3, verified: 4 };
const sameCitation = (text: string) => text.toLowerCase().replace(/[°ª]/g, 'º').replace(/\s+/g, ' ').trim();

export type CitationEntry = CitationItem & { count: number; href: string | null };
export type CitationGroup = { law: CitationLaw | null; items: CitationEntry[] };

/**
 * The citations to review, one per law in the order the answer first cites it, each citation once
 * with how often it appears and the worst status it got. `href` opens the official text at the
 * article, or the source the Lume consulted.
 */
export function citationGroups(items: CitationItem[]): CitationGroup[] {
  const groups = new Map<string, CitationGroup>();
  for (const item of items) {
    const law = item.law ?? null;
    const group = groups.get(law?.id ?? '') ?? { law, items: [] };
    groups.set(law?.id ?? '', group);
    const same = group.items.find(entry => sameCitation(entry.text) === sameCitation(item.text));
    if (same) {
      same.count++;
      if (severity[item.status] < severity[same.status]) Object.assign(same, { ...item, count: same.count, href: same.href });
      continue;
    }
    group.items.push({ ...item, count: 1, href: law ? lawHref(law, item.text) : sourceHref(item.source?.url) });
  }
  // Citations without a known law (precedents, unnamed norms) close the list.
  return [...groups.values()].sort((a, b) => Number(!a.law) - Number(!b.law));
}
