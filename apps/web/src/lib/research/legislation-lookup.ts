import 'server-only';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { traceToolCall } from '../observability/report';

/**
 * Finds a federal norm by kind, number and year through LexML's URN resolver, the path its robots.txt
 * allows. LexML's search API sits behind a security check, so this only identifies a known norm: it
 * returns the official name, summary and links, not the text of the articles. Only the kind, number
 * and year leave the server.
 */
export const LEGISLATION_TOOL = 'k5_legislation_lookup';
const LEXML_URN = 'https://www.lexml.gov.br/urn/';
const TIMEOUT_MS = 15_000;

const KINDS = ['lei', 'lei.complementar', 'decreto', 'decreto.lei', 'medida.provisoria', 'emenda.constitucional'] as const;

export const legislationInput = z.object({
  kind: z.enum(KINDS).describe('Espécie da norma federal.'),
  number: z.number().int().positive().max(99_999_999),
  year: z.number().int().min(1800).max(2200),
});
type LegislationInput = z.infer<typeof legislationInput>;

const legislationOutput = z.object({
  status: z.enum(['found', 'not_found', 'unavailable']),
  urn: z.string().nullable(),
  title: z.string().nullable(),
  summary: z.string().nullable(),
  links: z.array(z.object({ source: z.string(), url: z.string() })),
  note: z.string(),
});
export type LegislationResult = z.infer<typeof legislationOutput>;

export const legislationUrn = ({ kind, number, year }: LegislationInput) => `urn:lex:br:federal:${kind}:${year};${number}`;

const empty = (status: 'not_found' | 'unavailable', note: string): LegislationResult => ({ status, urn: null, title: null, summary: null, links: [], note });

const decode = (text: string) => text.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const clean = (text: string) => decode(text.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const row = (html: string, label: string) => {
  const match = new RegExp(`<strong>${label}</strong></div>\\s*<div[^>]*>([\\s\\S]*?)</div>`).exec(html);
  return match ? clean(match[1]!) || null : null;
};
const firstUrl = (html: string, pattern: RegExp) => {
  const match = pattern.exec(html);
  return match ? decode(match[0]!).replace(/^http:/, 'https:') : null;
};

/** Reads a LexML norm page. A page without the norm's "Nome Uniforme" is never treated as a result. */
export function parseLexmlPage(html: string): LegislationResult {
  if (/urn não encontrada/i.test(html)) return empty('not_found', 'O LexML não encontrou essa norma. Confira espécie, número e ano.');
  const urn = row(html, 'Nome Uniforme');
  if (!urn || !urn.startsWith('urn:lex:')) return empty('unavailable', 'O LexML não devolveu a página da norma. Nada foi confirmado.');
  const title = /<title>([^<]*)/.exec(html)?.[1];
  const candidates: Array<[string, string | null]> = [
    ['Normas.leg.br', `https://normas.leg.br/?urn=${urn}`],
    ['LexML', `${LEXML_URN}${urn}`],
    ['Senado Federal', firstUrl(html, /https?:\/\/legis\.senado\.leg\.br\/norma\/\d+(?![\d/])/)],
    ['Câmara dos Deputados', firstUrl(html, /https?:\/\/www2\.camara\.gov\.br\/legin\/fed\/[^"'<\s]+-norma-[^"'<\s]+\.html/)],
    ['Planalto', firstUrl(html, /https?:\/\/legislacao\.planalto\.gov\.br\/legisla\/legislacao\.nsf\/[^"'<\s]+/)],
  ];
  return {
    status: 'found',
    urn,
    title: title ? clean(title).split(' :: ')[0]!.trim() || null : null,
    summary: row(html, 'Ementa'),
    links: candidates.flatMap(([source, url]) => url ? [{ source, url }] : []),
    note: 'Identificação oficial da norma, sem o texto dos artigos e sem confirmar vigência de dispositivo.',
  };
}

export async function lookupLegislation(input: LegislationInput, signal?: AbortSignal, fetcher: typeof fetch = fetch): Promise<LegislationResult> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await fetcher(`${LEXML_URN}${legislationUrn(input)}`, {
      headers: { 'user-agent': 'TensorJud' },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok || new URL(response.url || LEXML_URN).hostname !== 'www.lexml.gov.br') return empty('unavailable', 'O LexML não respondeu. Nada foi confirmado.');
    return parseLexmlPage(await response.text());
  } catch (error) {
    if (signal?.aborted) throw error;
    return empty('unavailable', 'O LexML não respondeu. Nada foi confirmado.');
  }
}

export function legislationTool() {
  return createTool({
    id: LEGISLATION_TOOL,
    description: 'Localiza uma norma federal brasileira no LexML por espécie, número e ano. Devolve o nome oficial, a ementa e os links oficiais, sem o texto dos artigos. Use para identificar a norma e citar o link; a falta de resultado não prova que a norma não existe.',
    inputSchema: legislationInput,
    outputSchema: legislationOutput,
    execute: async (input, context) => traceToolCall(LEGISLATION_TOOL, () => lookupLegislation(input, context?.abortSignal)),
  });
}
