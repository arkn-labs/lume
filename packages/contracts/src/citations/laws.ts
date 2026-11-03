// Which law a citation belongs to and where its official text lives. Pure and client-safe: the
// chat shows the link, and detection uses the name to place an "art. 7º" written without its law.

export type CitationLaw = { id: string; label: string; url: string };

const PLANALTO = 'https://www.planalto.gov.br/ccivil_03/';
const number = (digits: string) => String.raw`[Ll]ei\s*(?:n[º°o.]*\s*)?${digits.replace(/^(\d+)(\d{3})$/, '$1\\.?$2')}\b`;

/** Every address was opened in the official source in October 2026 (legal-plugins, fontes-conferidas). */
const LAWS: ReadonlyArray<CitationLaw & { pattern: RegExp }> = [
  { id: 'cf', label: 'Constituição Federal', url: `${PLANALTO}constituicao/constituicao.htm`, pattern: /\b(?:CF|CRFB)(?:\/88)?\b|[Cc]onstitui[çc][ãa]o(?:\s+Federal|\s+da\s+Rep[úu]blica)?/ },
  { id: 'lgpd', label: 'LGPD', url: `${PLANALTO}_ato2015-2018/2018/lei/l13709compilado.htm`, pattern: new RegExp(String.raw`\bLGPD\b|[Ll]ei\s+Geral\s+de\s+Prote[çc][ãa]o\s+de\s+Dados|${number('13709')}`) },
  { id: 'mci', label: 'Marco Civil da Internet', url: `${PLANALTO}_ato2011-2014/2014/lei/l12965.htm`, pattern: new RegExp(String.raw`Marco\s+Civil(?:\s+da\s+Internet)?|${number('12965')}`) },
  { id: 'cpc', label: 'CPC', url: `${PLANALTO}_ato2015-2018/2015/lei/l13105.htm`, pattern: new RegExp(String.raw`\bCPC\b|[Cc][óo]digo\s+de\s+Processo\s+Civil|${number('13105')}`) },
  { id: 'cdc', label: 'CDC', url: `${PLANALTO}leis/l8078compilado.htm`, pattern: new RegExp(String.raw`\bCDC\b|[Cc][óo]digo\s+de\s+Defesa\s+do\s+Consumidor|${number('8078')}`) },
  { id: 'clt', label: 'CLT', url: `${PLANALTO}decreto-lei/del5452compilado.htm`, pattern: /\bCLT\b|Consolida[çc][ãa]o\s+das\s+Leis\s+do\s+Trabalho|Decreto-Lei\s*(?:n[º°o.]*\s*)?5\.?452\b/ },
  { id: 'cc', label: 'Código Civil', url: `${PLANALTO}leis/2002/l10406compilada.htm`, pattern: new RegExp(String.raw`[Cc][óo]digo\s+Civil|\bCC(?:\/02|\/2002)?\b|${number('10406')}`) },
  { id: 'l9099', label: 'Lei 9.099/1995', url: `${PLANALTO}leis/l9099.htm`, pattern: new RegExp(number('9099')) },
  { id: 'l9307', label: 'Lei de Arbitragem', url: `${PLANALTO}leis/l9307.htm`, pattern: new RegExp(String.raw`Lei\s+de\s+Arbitragem|${number('9307')}`) },
  { id: 'l8036', label: 'Lei do FGTS', url: `${PLANALTO}leis/l8036consol.htm`, pattern: new RegExp(String.raw`Lei\s+do\s+FGTS|${number('8036')}`) },
  { id: 'l6019', label: 'Lei 6.019/1974', url: `${PLANALTO}leis/l6019.htm`, pattern: new RegExp(number('6019')) },
  { id: 'l12506', label: 'Lei 12.506/2011', url: `${PLANALTO}_ato2011-2014/2011/lei/l12506.htm`, pattern: new RegExp(number('12506')) },
  { id: 'l8213', label: 'Lei 8.213/1991', url: `${PLANALTO}leis/l8213cons.htm`, pattern: new RegExp(number('8213')) },
  { id: 'l11419', label: 'Lei 11.419/2006', url: `${PLANALTO}_ato2004-2006/2006/lei/l11419.htm`, pattern: new RegExp(number('11419')) },
];

const plain = ({ id, label, url }: CitationLaw): CitationLaw => ({ id, label, url });

/** The law a piece of text names; the last one when it names several, since it sits nearest what follows. */
export function lawIn(text: string): CitationLaw | null {
  let found: { law: CitationLaw; at: number } | null = null;
  for (const law of LAWS) {
    for (const match of text.matchAll(new RegExp(law.pattern.source, `${law.pattern.flags.replace('g', '')}g`))) {
      if (!found || match.index > found.at) found = { law: plain(law), at: match.index };
    }
  }
  return found?.law ?? null;
}

/**
 * The law of a citation at `start` in `text`: the one it names itself, else the nearest one named
 * before it, else the only law the whole answer names. Null when it stays unclear. The chat shows
 * the law beside the citation, so a wrong guess is visible to whoever reviews it.
 */
export function lawForCitation(citation: string, text: string, start: number): CitationLaw | null {
  const own = lawIn(citation);
  if (own) return own;
  const before = lawIn(text.slice(0, start));
  if (before) return before;
  const named = new Set(LAWS.filter(law => law.pattern.test(text)).map(law => law.id));
  return named.size === 1 ? plain(LAWS.find(law => named.has(law.id))!) : null;
}

/** The official text at the article, when the citation names one: Planalto anchors read "art7", "art1238". */
export function lawHref(law: CitationLaw, citation: string): string {
  const article = /\barts?\.?\s*(\d[\d.]*)|\bartigos?\s+(\d[\d.]*)/i.exec(citation);
  const digits = (article?.[1] ?? article?.[2])?.replace(/\./g, '');
  return digits ? `${law.url}#art${digits}` : law.url;
}
