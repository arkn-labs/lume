import { formatCnjNumber } from './normalization/cnj';
import type { PublicationParty } from './oab-contracts';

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
  parties?: PublicationParty[] | null;
};

export type ProcessGroup<T extends PublicationFacts> = {
  key: string;
  cnjNumber: string | null;
  publications: T[];
};

const locale = 'pt-BR';

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
/** Acronyms of taxes, laws, courts and bodies that the source writes in capitals and that stay in capitals. */
const ACRONYMS = new Set([
  'IPTU', 'IPVA', 'ITBI', 'ITCMD', 'ITR', 'INSS', 'ICMS', 'ISS', 'ISSQN', 'IPI', 'IOF', 'IRPF', 'IRPJ', 'CSLL', 'PIS', 'PASEP', 'COFINS',
  'FGTS', 'CLT', 'CPC', 'CPP', 'CC', 'CF', 'CTN', 'CDC', 'ECA', 'LOAS', 'BPC', 'RGPS', 'RPV', 'SFH', 'FIES', 'SUS',
  'OAB', 'CNJ', 'STJ', 'STF', 'TST', 'TSE', 'STM', 'TRT', 'TRF', 'TRE', 'TJ', 'TJM', 'TJDFT', 'JEF', 'JEC', 'JECC', 'JECRIM', 'CEJUSC', 'DJEN', 'DJE', 'PJE',
  'MP', 'MPF', 'MPT', 'MPE', 'MPU', 'DPU', 'DPE', 'AGU', 'PGFN', 'PGE', 'PGM', 'INCRA', 'IBAMA', 'ICMBIO', 'ANATEL', 'ANEEL', 'ANVISA', 'ANS', 'ANAC',
  'BACEN', 'CEF', 'BNDES', 'CADE', 'CVM', 'INPI', 'DETRAN', 'DNIT', 'DER', 'CPF', 'CNPJ', 'CEP', 'CNH', 'RG', 'CTPS',
  'MEI', 'EPP', 'EIRELI', 'LTDA', 'SA', 'SS', 'UF',
  ...UFS.filter(uf => uf !== 'SE'), ...UFS.map(uf => `TJ${uf}`), ...UFS.map(uf => `TRE${uf}`),
]);
/** Acronyms that are also Portuguese words ("se", "me"): capitals only at the end of the text, as in "Aracaju - SE". */
const TRAILING_ACRONYMS = new Set(['SE', 'ME']);
const SMALL_WORDS = new Set(['a', 'o', 'e', 'as', 'os', 'à', 'às', 'ao', 'aos', 'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'nas', 'nos',
  'por', 'pela', 'pelo', 'pelas', 'pelos', 'para', 'com', 'sem', 'sob', 'ou']);
const ROMAN = /^(?=[IVX])X{0,3}(?:IX|IV|V?I{0,3})$/;

function keepsCapitals(upper: string, last: boolean): boolean {
  return ACRONYMS.has(upper) || (last && TRAILING_ACRONYMS.has(upper)) || ROMAN.test(upper)
    // A court with its region or seat number: "TRT6", "TRF5".
    || /^\p{Lu}{2,}\d+$/u.test(upper);
}

/**
 * Text that is mostly capitals in sentence case ("Ação trabalhista - rito ordinário") or, for names
 * of people, courts and organs, in title case ("2ª Vara Cível da Comarca de São Paulo"), keeping
 * acronyms and roman numerals. Text already in mixed case is kept as written.
 */
function recase(value: string | null | undefined, casing: 'sentence' | 'title'): string | null {
  const text = value?.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const letters = text.match(/\p{L}/gu) ?? [];
  const capitals = letters.filter((letter) => letter !== letter.toLocaleLowerCase(locale)).length;
  if (!letters.length || capitals / letters.length < 0.6) return text;
  const words = text.split(' ');
  let first = true;
  return words.map((word, index) => {
    const last = index === words.length - 1;
    // Company forms written with punctuation: "S/A", "S.A.", "S/C".
    if (/^S[./][AC]\.?$/i.test(word)) { first = false; return word.toLocaleUpperCase(locale); }
    return word.replace(/[\p{L}\p{N}]+/gu, (part) => {
      const upper = part.toLocaleUpperCase(locale);
      const lower = part.toLocaleLowerCase(locale);
      const opening = first;
      first = false;
      if (keepsCapitals(upper, last)) return upper;
      if (opening || (casing === 'title' && !SMALL_WORDS.has(lower))) return lower.charAt(0).toLocaleUpperCase(locale) + lower.slice(1);
      return lower;
    });
  }).join(' ');
}

/**
 * The source writes classes in capitals with lower-case accented letters ("AçãO TRABALHISTA - RITO
 * ORDINáRIO"). Text that is mostly capitals becomes sentence case; anything else is kept.
 */
export function readable(value: string | null | undefined): string | null {
  return recase(value, 'sentence');
}

/** A name in title case: "JUÍZO DA 2ª VARA CÍVEL DE SÃO PAULO" reads "Juízo da 2ª Vara Cível de São Paulo". */
export function readableName(value: string | null | undefined): string | null {
  return recase(value, 'title');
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
  return [publication.courtAcronym, readableName(publication.organName)].filter(Boolean).join(' · ') || null;
}

function side(names: string[]): string {
  return names.length > 2 ? `${names[0]} e outros` : names.join(' e ');
}

/** "Maria da Silva x Banco do Brasil S/A": one side against the other when the source says who is who. */
export function partiesTitle(parties: PublicationParty[] | null | undefined): string | null {
  const seen = new Set<string>();
  const named = (parties ?? []).flatMap((party) => {
    const name = readableName(party.name);
    const key = name?.toLocaleLowerCase(locale);
    if (!name || !key || seen.has(key)) return [];
    seen.add(key);
    return [{ name, pole: party.pole }];
  });
  if (!named.length) return null;
  const active = named.filter((party) => party.pole === 'active').map((party) => party.name);
  const passive = named.filter((party) => party.pole === 'passive').map((party) => party.name);
  return active.length && passive.length ? `${side(active)} x ${side(passive)}` : side(named.map((party) => party.name));
}

/** What names the proceeding: the case it is linked to, its parties, its class, or its number. */
export function processTitle(publication: PublicationFacts): string {
  const number = formatCnj(publication.cnjNumber);
  return publication.caseName || partiesTitle(publication.parties) || readable(publication.className)
    || (number ? `Processo ${number}` : 'Processo não informado pela fonte');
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
  const organ = readableName(publication.organName);
  const where = [publication.courtAcronym && ` no ${publication.courtAcronym}`, organ && ` (${organ})`].filter(Boolean).join('');
  const detail = `${actLabel(publication)}${where}${number ? `, processo ${number}` : ''}`;
  const source = `Publicação no DJEN para OAB ${oab.oabNumber}/${oab.uf}.`;
  return detail === 'Publicação' ? source : `${detail}. ${source}`;
}
