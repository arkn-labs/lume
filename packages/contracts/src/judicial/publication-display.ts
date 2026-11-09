import { formatCnjNumber } from './cnj';

/**
 * How a publication reads on screen and in alerts. The DJEN names the court, the organ, the class
 * and the act; Processos and Início group by proceeding and name each publication by its act, so
 * two communications of one process read as one process with two acts, not as a duplicate.
 */
export type PublicationFacts = {
  id: string;
  cnjNumber: string | null;
  courtAcronym: string | null;
  organName: string | null;
  className: string | null;
  communicationKind: string | null;
  documentKind: string | null;
  caseName?: string | null;
};

export type ProcessGroup<T extends PublicationFacts> = {
  key: string;
  cnjNumber: string | null;
  publications: T[];
};

const locale = 'pt-BR';

/**
 * The source writes classes in capitals with lower-case accented letters ("AçãO TRABALHISTA - RITO
 * ORDINáRIO"). Text that is mostly capitals becomes sentence case; anything else is kept.
 */
export function readable(value: string | null | undefined): string | null {
  const text = value?.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const letters = text.match(/\p{L}/gu) ?? [];
  const capitals = letters.filter((letter) => letter !== letter.toLocaleLowerCase(locale)).length;
  if (!letters.length || capitals / letters.length < 0.6) return text;
  const lower = text.toLocaleLowerCase(locale);
  return lower.charAt(0).toLocaleUpperCase(locale) + lower.slice(1);
}

/** The act: "Despacho_Intimação_Intimação (Outros)" reads "Despacho", "Sentença (Outras)" reads "Sentença". */
export function actLabel(publication: Pick<PublicationFacts, 'documentKind' | 'communicationKind'>): string {
  const document = publication.documentKind?.split('_')[0]?.replace(/\s*\((outros|outras)\)\s*$/i, '');
  return readable(document) ?? readable(publication.communicationKind) ?? 'Publicação';
}

export function formatCnj(cnjNumber: string | null): string | null {
  return cnjNumber ? formatCnjNumber(cnjNumber) : null;
}

/** "TRT6 · CEJUSC Olinda". */
export function courtLine(publication: Pick<PublicationFacts, 'courtAcronym' | 'organName'>): string | null {
  return [publication.courtAcronym, publication.organName].filter(Boolean).join(' · ') || null;
}

/** What names the proceeding: the case it is linked to, its class, or its number. */
export function processTitle(publication: PublicationFacts): string {
  const number = formatCnj(publication.cnjNumber);
  return publication.caseName || readable(publication.className) || (number ? `Processo ${number}` : 'Processo não informado pela fonte');
}

/** The acts of a proceeding in one phrase: "Notificação e distribuição". */
export function actsPhrase(publications: Pick<PublicationFacts, 'documentKind' | 'communicationKind'>[]): string {
  const acts = [...new Set(publications.map(actLabel))]
    .map((act, index) => index ? act.charAt(0).toLocaleLowerCase(locale) + act.slice(1) : act);
  return acts.length > 1 ? `${acts.slice(0, -1).join(', ')} e ${acts.at(-1)}` : acts[0] ?? 'Publicação';
}

/** Publications grouped by proceeding, in the order they arrive; one without a number stands alone. */
export function groupByProcess<T extends PublicationFacts>(publications: T[]): ProcessGroup<T>[] {
  const groups = new Map<string, ProcessGroup<T>>();
  for (const publication of publications) {
    const key = publication.cnjNumber ?? `publicacao:${publication.id}`;
    const group = groups.get(key) ?? { key, cnjNumber: publication.cnjNumber, publications: [] };
    group.publications.push(publication);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** The alert line for a publication found by OAB, which is also what the Lume reads in the inbox. */
export function oabAlertSummary(publication: Omit<PublicationFacts, 'id'>, oab: { oabNumber: string; uf: string }): string {
  const number = formatCnj(publication.cnjNumber);
  const where = [publication.courtAcronym && ` no ${publication.courtAcronym}`, publication.organName && ` (${publication.organName})`].filter(Boolean).join('');
  const detail = `${actLabel(publication)}${where}${number ? `, processo ${number}` : ''}`;
  const source = `Publicação no DJEN para OAB ${oab.oabNumber}/${oab.uf}.`;
  return detail === 'Publicação' ? source : `${detail}. ${source}`;
}

/** The day a publication reached the gazette, which is the day the person reads it by. */
export function publicationDay(publication: { madeAvailableOn: string | null; publishedOn: string | null; collectedAt: string }): string {
  return publication.madeAvailableOn ?? publication.publishedOn ?? publication.collectedAt.slice(0, 10);
}

/** Publications by day, and inside each day by proceeding: two acts of one process read as one process. */
export function publicationsByDay<T extends PublicationFacts & Parameters<typeof publicationDay>[0]>(publications: T[]): { day: string; groups: ProcessGroup<T>[] }[] {
  const days = new Map<string, T[]>();
  for (const publication of publications) {
    const day = publicationDay(publication);
    days.set(day, [...(days.get(day) ?? []), publication]);
  }
  return [...days].map(([day, items]) => ({ day, groups: groupByProcess(items) }));
}
