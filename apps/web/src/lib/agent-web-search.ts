import 'server-only';
import { anthropic } from '@ai-sdk/anthropic';
import { openai } from '@ai-sdk/openai';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { traceToolCall } from './observability/report';

/**
 * Web search for the agent. OpenAI and Anthropic run search inside the provider (via AI SDK
 * provider-defined tools so userLocation stays biased to Brazil; Mastra's built-in webSearchTool
 * placeholder has hardcoded empty args). Every other provider, Gemini included because Google
 * Search does not mix with function calling, gets this tool under the same name, backed by Exa.
 *
 * Only the query leaves the office. The model reads the returned page text,
 * and the chat records its URLs for citation review.
 */
const EXA_SEARCH_URL = 'https://api.exa.ai/search';
const EXA_USER_LOCATION = 'BR';
const BR_USER_LOCATION = { type: 'approximate' as const, country: 'BR' };
const RESULTS = 6;
const PAGE_CHARACTERS = 2500;
export const NATIVE_WEB_SEARCH_PROVIDERS = new Set(['openai', 'anthropic']);

/**
 * Official Brazilian court domains (.jus.br): superior courts, judicial councils, TRFs, TRTs,
 * state TJs and state TJMs. Kept as an explicit list because `jus.br` is a two-label public
 * suffix and Exa's `includeDomains` matches registrable hostnames and `*.domain` wildcards.
 */
export const BRAZILIAN_COURT_DOMAINS = [
  // Superior courts and judicial councils
  'stf.jus.br', 'stj.jus.br', 'tst.jus.br', 'tse.jus.br', 'stm.jus.br', 'cjf.jus.br', 'cnj.jus.br', 'csjt.jus.br',
  // Federal regional courts (TRF1–TRF6)
  'trf1.jus.br', 'trf2.jus.br', 'trf3.jus.br', 'trf4.jus.br', 'trf5.jus.br', 'trf6.jus.br',
  // Regional labor courts (TRT1–TRT24)
  'trt1.jus.br', 'trt2.jus.br', 'trt3.jus.br', 'trt4.jus.br', 'trt5.jus.br', 'trt6.jus.br',
  'trt7.jus.br', 'trt8.jus.br', 'trt9.jus.br', 'trt10.jus.br', 'trt11.jus.br', 'trt12.jus.br',
  'trt13.jus.br', 'trt14.jus.br', 'trt15.jus.br', 'trt16.jus.br', 'trt17.jus.br', 'trt18.jus.br',
  'trt19.jus.br', 'trt20.jus.br', 'trt21.jus.br', 'trt22.jus.br', 'trt23.jus.br', 'trt24.jus.br',
  // State courts (27 UFs)
  'tjac.jus.br', 'tjal.jus.br', 'tjam.jus.br', 'tjap.jus.br', 'tjba.jus.br', 'tjce.jus.br',
  'tjdft.jus.br', 'tjes.jus.br', 'tjgo.jus.br', 'tjma.jus.br', 'tjmg.jus.br', 'tjms.jus.br',
  'tjmt.jus.br', 'tjpa.jus.br', 'tjpb.jus.br', 'tjpe.jus.br', 'tjpi.jus.br', 'tjpr.jus.br',
  'tjrj.jus.br', 'tjrn.jus.br', 'tjro.jus.br', 'tjrr.jus.br', 'tjrs.jus.br', 'tjsc.jus.br',
  'tjse.jus.br', 'tjsp.jus.br', 'tjto.jus.br',
  // State military courts
  'tjmmg.jus.br', 'tjmrs.jus.br', 'tjmsp.jus.br',
] as const;

/** Both apex and wildcard subdomain entries per court (well below Exa's 1,200-entry limit). */
export const EXA_JURISPRUDENCE_DOMAINS: readonly string[] = BRAZILIAN_COURT_DOMAINS.flatMap(domain => [domain, `*.${domain}`]);

export const webSearchFocusValues = ['geral', 'jurisprudencia'] as const;
export type WebSearchFocus = (typeof webSearchFocusValues)[number];

/** Compact system-prompt guidance for case-law searches, matching chat-turn.ts toolInstructions tone. */
export const JURISPRUDENCE_SEARCH_GUIDANCE =
  'Para pesquisar jurisprudência e precedentes, consulte primeiro o acervo interno quando disponível (módulo research: k5_research_search_corpus e k5_research_get_judgment) e depois use web_search restrita a sites oficiais de tribunais brasileiros — com foco "jurisprudencia" quando a ferramenta aceitar esse parâmetro, ou consultas com site:jus.br (por exemplo, site:stj.jus.br ou site:stf.jus.br) nos demais casos. Use apenas jurisprudência brasileira, salvo quando a pessoa pedir expressamente direito estrangeiro ou comparado. Notícias, portais jurídicos e blogs servem só para localizar um julgado, nunca como fonte. Só cite um precedente com tribunal, classe processual, número e data de julgamento confirmados em página oficial, e envie os julgados encontrados na web para k5_research_score_jurisprudence; se não localizar o número ou a página oficial, informe isso com clareza e marque o ponto para conferência em vez de citá-lo como precedente.';

export const webPage = z.object({
  title: z.string(),
  url: z.string(),
  publishedDate: z.string().nullable(),
  text: z.string(),
});
export type WebPage = z.output<typeof webPage>;

const exaResponse = z.object({
  results: z.array(z.object({
    title: z.string().nullish(),
    url: z.string(),
    publishedDate: z.string().nullish(),
    text: z.string().nullish(),
  })),
});

export const exaApiKey = () => process.env.EXA_API_KEY?.trim() || undefined;

/** Exa's search modes offered to people: speed against depth. `deep` researches in several steps and takes longer. */
export const exaSearchTypes = ['instant', 'fast', 'auto', 'deep'] as const;
export type ExaSearchType = (typeof exaSearchTypes)[number];

export async function exaSearch(query: string, options: { apiKey: string; signal?: AbortSignal; numResults?: number; type?: ExaSearchType; foco?: WebSearchFocus; fetch?: typeof fetch }): Promise<WebPage[]> {
  const type = options.type ?? 'auto';
  const includeDomains = options.foco === 'jurisprudencia' ? EXA_JURISPRUDENCE_DOMAINS : undefined;
  const response = await (options.fetch ?? fetch)(EXA_SEARCH_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': options.apiKey },
    body: JSON.stringify({
      query, type, numResults: options.numResults ?? RESULTS, userLocation: EXA_USER_LOCATION,
      ...(includeDomains ? { includeDomains } : {}),
      contents: { text: { maxCharacters: PAGE_CHARACTERS } },
    }),
    signal: AbortSignal.any([AbortSignal.timeout(type === 'deep' ? 120_000 : 30_000), ...(options.signal ? [options.signal] : [])]),
  });
  // The status is enough to diagnose; the body may echo the query.
  if (!response.ok) throw new Error(`Exa search failed with status ${response.status}.`);
  const parsed = exaResponse.parse(await response.json());
  return parsed.results.flatMap(result => {
    try {
      if (!/^https?:$/.test(new URL(result.url).protocol)) return [];
    } catch { return []; }
    return [{ title: result.title?.trim() || result.url, url: result.url, publishedDate: result.publishedDate ?? null, text: result.text?.trim() ?? '' }];
  });
}

export function exaWebSearchTool(apiKey: string) {
  return createTool({
    id: 'web_search',
    description: 'Pesquisa na web pública e devolve as páginas encontradas (título, link, data e trecho do texto). Use para fatos atuais e informações públicas que não estão no Cofre. Para buscar jurisprudência e precedentes brasileiros, informe foco: "jurisprudencia" para restringir a busca a sites oficiais de tribunais brasileiros (.jus.br).',
    inputSchema: z.object({
      query: z.string().trim().min(2).max(400).describe('Consulta de busca, com os termos que identificam o assunto.'),
      foco: z.enum(webSearchFocusValues).default('geral').describe('Use "jurisprudencia" para restringir os resultados a domínios oficiais de tribunais brasileiros (.jus.br) ao pesquisar precedentes e decisões judiciais. Padrão: "geral".'),
    }),
    outputSchema: z.object({ results: z.array(webPage) }),
    execute: async ({ query, foco = 'geral' }, context) => ({
      results: await traceToolCall('web_search', () => exaSearch(query, { apiKey, foco, signal: context?.abortSignal })),
    }),
  });
}

/** The provider's own search when it has one (biased to BR), Exa when configured, otherwise no web search. */
export function webSearchFor(provider: string): Record<string, unknown> {
  if (provider === 'openai') return { web_search: openai.tools.webSearch({ userLocation: BR_USER_LOCATION }) };
  if (provider === 'anthropic') return { web_search: anthropic.tools.webSearch_20250305({ userLocation: BR_USER_LOCATION }) };
  const apiKey = exaApiKey();
  return apiKey ? { web_search: exaWebSearchTool(apiKey) } : {};
}
