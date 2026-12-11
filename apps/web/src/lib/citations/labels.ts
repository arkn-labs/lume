// Plain-text statuses for the citation check, shared by the chat and the document's comments.
import type { CitationItem, CitationStatus } from './verdict';
import { lawHref, lawIn, type CitationLaw } from './laws';

export const citationStatusLabel: Record<CitationStatus, string> = {
  verified: 'Confere com a fonte consultada',
  weak: 'A fonte sustenta só em parte',
  contradicted: 'A fonte diz o contrário',
  no_source: 'Fonte não encontrada',
  unchecked: 'Ainda não conferida',
};
export const citationKindLabel = { statute: 'Norma', precedent: 'Precedente' } as const;
export const citationLabel = (item: CitationItem) => item.source?.hasContent === false ? 'Link disponível; conteúdo não conferido'
  // The answer's own "[conferido]": the article's official text was read in this conversation.
  : item.status === 'verified' && item.source?.official ? (item.confidence === null ? 'Conferida no texto oficial' : 'Confere com o texto oficial')
  // Nothing consulted backs it, but the official text is one click away.
  : item.status === 'no_source' && item.law ? 'Não conferida; leia o artigo no texto oficial'
  : citationStatusLabel[item.status];
export const toReview = (items: CitationItem[]) => items.filter(item => item.status !== 'verified');

/**
 * The words that went into a saved reply's key (`document-human-review.ts`): rewording a label on
 * screen must not detach the replies people already wrote.
 */
export const savedCitationLabel = (item: CitationItem) => {
  const label = citationLabel(item);
  return label === citationStatusLabel.no_source ? 'Fonte correspondente não identificada' : label;
};

/** Green confirmed, amber needs a look, red wrong, neutral not judged. The bar, the words and the text's underline agree. */
export const citationTone = { verified: 'success', weak: 'warning', no_source: 'warning', contradicted: 'danger', unchecked: 'muted' } as const satisfies Record<CitationStatus, string>;

const countWords: Record<CitationStatus, (count: number) => string> = {
  verified: count => `${count} ${count === 1 ? 'confere' : 'conferem'}`,
  weak: count => `${count} em parte`,
  no_source: count => `${count} sem fonte`,
  contradicted: count => `${count} ${count === 1 ? 'contradiz' : 'contradizem'}`,
  unchecked: count => `${count} a conferir`,
};
const countOrder: CitationStatus[] = ['verified', 'weak', 'no_source', 'contradicted', 'unchecked'];

/** How many distinct citations are in each state, in the order the bar shows them; states with none stay out. */
export function citationCounts(items: CitationItem[]) {
  const rows = citationRows(items);
  return countOrder.flatMap(status => {
    const count = rows.filter(row => row.status === status).length;
    return count ? [{ status, count, tone: citationTone[status], label: countWords[status](count) }] : [];
  });
}
/** Only web links become anchors; anything else stays text. */
export const sourceHref = (url: string | null | undefined) => url && /^https?:\/\//i.test(url) ? url : null;

const severity: Record<CitationStatus, number> = { contradicted: 0, no_source: 1, weak: 2, unchecked: 3, verified: 4 };

const plainText = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** "art. 335 do CPC", "Art. 335, CPC", "artigo 335 do Código de Processo Civil": the articles and their parts, without spelling. */
function provision(text: string) {
  const plain = plainText(text);
  const opening = /\b(?:arts?\.?|artigos?)\s*(?=\d)/.exec(plain);
  if (!opening) return null;
  let rest = plain.slice(opening.index + opening[0].length);
  let articles = '';
  for (;;) {
    const article = /^(\d[\d.]*\d|\d)(?:\s*[-–]\s*([a-z])(?![a-z]))?\s*[ºª°]?/.exec(rest);
    if (!article) break;
    articles += article[1]!.replace(/\./g, '').replace(/^0+(?=\d)/, '') + (article[2] ? `-${article[2]}` : '');
    rest = rest.slice(article[0].length);
    const joint = /^\s*(e|ou|a|ao|ate)\s+(?=\d)/.exec(rest);
    if (!joint) break;
    articles += joint[1] === 'e' || joint[1] === 'ou' ? ',' : '~';
    rest = rest.slice(joint[0].length);
  }
  // The parts named before the law: "§ 1º", "parágrafo único", "IV", "alínea b". "caput" is the article itself.
  const own = rest.split(/\b(?:d[oa]s?|n[oa]s?|lei|codigo|constituicao)\b/)[0]!;
  const parts = [...own.matchAll(/§+\s*(\d+)|(?:paragrafo|par\.)\s*unico|\b([ivx]+)\b|\bal(?:inea|\.)\s*["“']?([a-z])\b/g)]
    .map(part => part[1] ? `p${part[1]}` : part[2] ? part[2] : part[3] ? `al${part[3]}` : 'pu');
  return `${articles}|${parts.join(',')}`;
}

/** One key per provision, however the answer wrote it: article, law (by name or abbreviation), spacing, case and "art."/"artigo". */
export function citationKey({ text, law }: Pick<CitationItem, 'text' | 'law'>) {
  const lawId = law?.id ?? lawIn(text)?.id ?? '';
  const article = provision(text);
  if (article) return `art:${lawId}:${article}`;
  // A law cited whole: "Lei 8.078/90" and "Lei nº 8.078/1990" are the same law.
  if (lawId && lawIn(text)) return `law:${lawId}`;
  return `text:${plainText(text).replace(/\bn[º°o.]*\s*(?=\d)/g, '').replace(/(\d)\.(?=\d)/g, '$1').replace(/\b(?:d[oae]s?|n[oa]s?)\b/g, '').replace(/[^a-z0-9/]+/g, '')}`;
}

export type CitationEntry = CitationItem & { count: number; href: string | null };
export type CitationGroup = { law: CitationLaw | null; items: CitationEntry[] };

/**
 * The citations to review, one per law in the order the answer first cites it, each provision once
 * (`citationKey`) with how often it appears and the worst status it got. `href` opens the official
 * text the answer read, else the official text at the article, else the source the Lume consulted.
 */
export function citationGroups(items: CitationItem[]): CitationGroup[] {
  const groups = new Map<string, CitationGroup>();
  const keys = new Map<CitationEntry, string>();
  for (const item of items) {
    const law = item.law ?? lawIn(item.text);
    const group = groups.get(law?.id ?? '') ?? { law, items: [] };
    groups.set(law?.id ?? '', group);
    const key = citationKey({ text: item.text, law });
    const same = group.items.find(entry => keys.get(entry) === key);
    if (same) {
      same.count++;
      if (severity[item.status] < severity[same.status]) Object.assign(same, { ...item, law: same.law, count: same.count, href: same.href });
      continue;
    }
    const entry = { ...item, law, count: 1, href: (item.source?.official && sourceHref(item.source.url)) || (law ? lawHref(law, item.text) : sourceHref(item.source?.url)) };
    keys.set(entry, key);
    group.items.push(entry);
  }
  // Citations without a known law (precedents, unnamed norms) close the list.
  return [...groups.values()].sort((a, b) => Number(!a.law) - Number(!b.law));
}

/** Each citation once, the worst first. */
export const citationRows = (items: CitationItem[]) => citationGroups(items).flatMap(group => group.items).sort((a, b) => severity[a.status] - severity[b.status]);
/** "art. 7º" says nothing alone: its law joins it, unless the text already names it. */
export const citationName = ({ text, law }: Pick<CitationItem, 'text' | 'law'>) => law && !text.toLowerCase().includes(law.label.toLowerCase()) ? `${text}, ${law.label}` : text;
