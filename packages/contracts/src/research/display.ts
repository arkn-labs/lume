import type { DecisionType, ResearchMaterialStatus, ResultCitationSnapshot, SearchHistoryItem } from './jurisprudence';
import { trademarkCountries, type TrademarkHistoryItem } from './trademarks';

const zone = 'America/Sao_Paulo';
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const monthName = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, month: 'long' });
export const researchDayMonth = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, day: '2-digit', month: '2-digit' });
const DAY_MS = 86_400_000;

/** How long ago a search ran, in the board's words: "hoje", "há 2 dias", "setembro". */
export function researchWhen(date: Date, now = new Date()) {
  const days = Math.round((Date.parse(dayKey.format(now)) - Date.parse(dayKey.format(date))) / DAY_MS);
  if (days <= 0) return 'hoje';
  if (days === 1) return 'ontem';
  if (days < 7) return `há ${days} dias`;
  const year = dayKey.format(date).slice(0, 4);
  return year === dayKey.format(now).slice(0, 4) ? monthName.format(date) : year;
}

/** A search's state in words; a finished one says nothing. */
export const researchStateWords: Record<string, string> = {
  queued: 'na fila', running: 'pesquisando', partial: 'resultados parciais', blocked: 'não concluída', failed: 'não concluída', cancelled: 'cancelada',
  preparing: 'preparando peça', planning: 'preparando questões', review: 'aguarda revisão', retrieving: 'recuperando julgados', assessing: 'comparando candidatos', interrupted: 'interrompida', restricted: 'acesso indisponível',
};

export type ResearchHistoryEntry = { id: string; kind: 'jurisprudence' | 'trademarks'; title: string; detail: string; date: Date };

/** Pesquisa's history: the person's jurisprudence and trademark searches in one list, newest first. */
export function researchHistoryEntries(judgments: readonly SearchHistoryItem[], trademarks: readonly TrademarkHistoryItem[]): ResearchHistoryEntry[] {
  const fromJudgments = judgments.map((item): ResearchHistoryEntry => ({
    id: item.id, kind: 'jurisprudence', title: item.theme, date: new Date(item.createdAt),
    detail: [item.kind === 'document' ? 'Por documento' : item.kind === 'identifier' ? 'Por número' : 'Por tema', item.filters.courts?.join(', ') || item.filters.court || 'Tribunais disponíveis', researchStateWords[item.status]].filter(Boolean).join(' · '),
  }));
  const fromTrademarks = trademarks.map((item): ResearchHistoryEntry => {
    const country = trademarkCountries.find(entry => entry.code === item.input.country)?.name ?? item.input.country;
    const found = item.resultCount === 1 ? '1 registro' : `${item.resultCount} registros`;
    return { id: item.id, kind: 'trademarks', title: item.title, date: new Date(item.createdAt),
      detail: [country, item.resultCount || !researchStateWords[item.state] ? found : null, researchStateWords[item.state]].filter(Boolean).join(' · ') };
  });
  return [...fromJudgments, ...fromTrademarks].sort((a, b) => b.date.getTime() - a.date.getTime());
}

/** The kind of decision, as the search's results name it. */
export const decisionTypeLabels: Record<DecisionType, string> = { acordao: 'Acórdão', decisao: 'Decisão', sentenca: 'Sentença', sumula: 'Súmula', outros: 'Outros', unknown: 'Tipo não informado' };

/** Where the reader stands with a material: available, being fetched, not given by the source. */
export function materialStatusText(status: ResearchMaterialStatus, kind: 'ementa' | 'full_text') {
  const name = kind === 'ementa' ? 'Ementa' : 'Inteiro teor';
  switch (status) {
    case 'ready': return `${name} disponível`;
    case 'pending': return `${name} ainda não obtido`;
    case 'fetching': return `${name} em obtenção`;
    case 'processing': return `${name} em processamento`;
    case 'unavailable': return `${name} não disponibilizado pela fonte`;
    case 'failed': return `Não foi possível obter ${kind === 'ementa' ? 'a ementa' : 'o inteiro teor'}`;
    case 'restricted': return `${name} com acesso restrito`;
  }
}

const formatDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
/** A judgment's date (a day, or a stored timestamp) as dd/mm/aaaa. */
export function judgmentDateLabel(value: string | null) {
  if (!value) return 'Data não informada';
  const parsed = new Date(value.includes('T') ? value : value.includes(' ') ? `${value.replace(' ', 'T')}Z` : `${value}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? value : formatDate.format(parsed);
}

/** A judgment's citation in one line: court, unit, number, title, dates and link. */
export function formatResearchCitation(snapshot: ResultCitationSnapshot): string {
  const c = snapshot.citation;
  return [c.tribunal, c.courtUnit, c.caseNumber, c.title, c.decisionDate ? `julgamento em ${c.decisionDate}` : null, c.judicialPublicationDate ? `publicação judicial em ${c.judicialPublicationDate}` : null, c.sourceUrl].filter(Boolean).join(' · ');
}
/** "Copiar ementa com citação": the ementa and the citation of the same pinned version. */
export function copyResearchEmenta(snapshot: ResultCitationSnapshot): string {
  return [snapshot.ementa, formatResearchCitation(snapshot), snapshot.identity !== 'consistent' ? 'Identidade pendente de conferência.' : null].filter(Boolean).join('\n\n');
}

/** Source codes stay internal; the UI gives a recovery-oriented message in pt-BR. */
export function researchSourceMessage(code: string | null | undefined): string {
  if (!code) return 'Uma fonte não pôde concluir a consulta.';
  const messages: Record<string, string> = {
    no_source_enabled: 'Nenhuma fonte de consulta temática está habilitada para estes filtros. Os resultados conhecidos do acervo continuam disponíveis.',
    source_import_required: 'O inteiro teor desta fonte depende da importação de um recurso oficial pelo operador.',
    budget_exceeded: 'O limite de consultas da fonte foi atingido. Tente mais tarde.',
    rate_limited: 'A fonte pediu uma pausa nas consultas. Tente mais tarde.',
    source_unavailable: 'A fonte está indisponível neste momento.',
    source_records_quarantined: 'Parte dos julgados não pôde ser confirmada na fonte.',
    schema_changed: 'A fonte mudou o formato dos dados. Seus resultados do acervo continuam disponíveis.',
    not_found_in_source: 'O material não foi encontrado na fonte oficial.',
    forbidden: 'A fonte não permite acesso a este material.',
    restricted: 'O acesso a este material foi restringido pela fonte.',
    source_disabled: 'A consulta a esta fonte ainda não está disponível.',
    source_documents_not_permitted: 'A fonte não permite obter este documento.',
  };
  return messages[code] ?? 'Uma fonte não pôde concluir a consulta. Seus resultados do acervo continuam disponíveis.';
}
