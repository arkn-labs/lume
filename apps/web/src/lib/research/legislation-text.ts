import 'server-only';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { traceToolCall } from '../observability/report';

/** Reads the compiled text of federal norms published as JSON-LD by the National Congress. */
export const LEGISLATION_READ_TOOL = 'k5_legislation_read';
const NORMAS_API = 'https://normas.leg.br/api/public/normas';
const NORMAS_PAGE = 'https://normas.leg.br/?urn=';
const TIMEOUT_MS = 30_000;
const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_SIZE = 4;
const MAX_ARTICLE_CHARS = 6_000;

const KINDS = ['lei', 'lei.complementar', 'decreto', 'decreto.lei', 'medida.provisoria', 'emenda.constitucional', 'constituicao'] as const;

export const legislationReadInput = z.object({
  kind: z.enum(KINDS).describe('Espécie da norma federal; use constituicao para a Constituição Federal de 1988.'),
  number: z.number().int().positive().max(99_999_999).describe('Número da norma; ignorado para a Constituição.'),
  year: z.number().int().min(1800).max(2200).describe('Ano da norma; ignorado para a Constituição.'),
  articles: z.array(z.string().trim().min(1)).min(1).max(10).describe('Números dos artigos, como 5, 1.057 ou 980-A.'),
});
export type LegislationReadInput = z.infer<typeof legislationReadInput>;

const articleOutput = z.object({
  article: z.string(),
  label: z.string(),
  text: z.string(),
  revoked: z.boolean(),
  courtDecision: z.boolean(),
  url: z.string(),
});
const linksOutput = z.array(z.object({ source: z.string(), url: z.string() }));
export const legislationReadOutput = z.object({
  status: z.enum(['found', 'not_found', 'no_text', 'unavailable']),
  urn: z.string().nullable(),
  title: z.string().nullable(),
  popularName: z.string().nullable(),
  compiledAt: z.string().nullable(),
  articles: z.array(articleOutput),
  missing: z.array(z.string()),
  links: linksOutput,
  note: z.string(),
});
export type LegislationReadResult = z.infer<typeof legislationReadOutput>;
export type LegislationArticle = z.infer<typeof articleOutput>;
export type NormasDocument = {
  urn: string | null;
  title: string | null;
  popularName: string | null;
  compiledAt: string | null;
  articles: Record<string, LegislationArticle>;
};

type ObjectValue = Record<string, unknown>;
const object = (value: unknown): ObjectValue | null => value && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : null;
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const children = (value: unknown): ObjectValue[] => (Array.isArray(value) ? value : [value]).map(object).filter((item): item is ObjectValue => Boolean(item));

const codePoint = (value: string, radix: number) => {
  const code = Number.parseInt(value, radix);
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
};
const decode = (value: string) => value
  .replace(/&#x([\da-f]+);/gi, (_, code: string) => codePoint(code, 16))
  .replace(/&#(\d+);/g, (_, code: string) => codePoint(code, 10))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const clean = (value: unknown) => typeof value === 'string'
  ? decode(value.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim()
  : '';

function articleLetter(value: string) {
  const code = Number(value);
  return Number.isInteger(code) && code >= 1 && code <= 26 ? String.fromCharCode(64 + code) : null;
}

/** Normalizes the ways an article number appears in a request or in a normas.leg.br fragment. */
export function normalizeArticleNumber(value: string): string | null {
  const match = /^\s*(\d[\d.]*)(?:\s*(?:[-–]\s*|\s+)([A-Za-z]))?\s*[ºª°]?\s*$/.exec(value);
  if (!match) return null;
  const digits = match[1]!.replace(/\./g, '').replace(/^0+(?=\d)/, '');
  if (!match[2]) return digits;
  const letter = match[2].toUpperCase().charCodeAt(0) - 64;
  return letter >= 1 && letter <= 26 ? `${digits}-${match[2].toUpperCase()}` : null;
}

function articleFragment(value: string) {
  const normalized = normalizeArticleNumber(value);
  const match = normalized ? /^(\d+)(?:-([A-Z]))?$/.exec(normalized) : null;
  if (!match) return null;
  const suffix = match[2] ? `-${match[2].charCodeAt(0) - 64}` : '';
  return `art${match[1]}${suffix}`;
}

function articleNumber(node: ObjectValue) {
  const identifier = text(node['@id']) || text(node.legislationIdentifier);
  const match = /!art(\d+(?:-\d+)?)(?:,|$)/.exec(identifier);
  if (!match) return null;
  const [digits, suffix] = match[1]!.split('-');
  if (!suffix) return digits!;
  const letter = articleLetter(suffix);
  return letter ? `${digits}-${letter}` : null;
}

function canonicalUrn(document: ObjectValue) {
  const identifier = text(document.legislationIdentifier);
  if (identifier.startsWith('urn:lex:')) return identifier;
  const match = /[?&]urn=([^&\s]+)/.exec(text(document['@id']));
  if (!match) return null;
  try { return decodeURIComponent(match[1]!); } catch { return match[1]!; }
}

type CurrentDevice = { version: ObjectValue; courtDecision: boolean } | null;
function currentDevice(node: ObjectValue): CurrentDevice {
  const versions = children(node.workExample);
  let latest: ObjectValue | undefined;
  let latestDate = '';
  let courtDecision = false;
  for (const version of versions) {
    const type = text(version.legislationType);
    if (type === 'Court_Decision_Version') { courtDecision = true; continue; }
    const date = text(version.legislationDate);
    if (!latest || date >= latestDate) { latest = version; latestDate = date; }
  }
  return latest ? { version: latest, courtDecision } : null;
}

/** Adds a device and its descendants in document order. A suppressed device takes its subtree out. */
function appendDevice(node: ObjectValue, lines: string[]): boolean {
  const current = currentDevice(node);
  if (!current) return false;
  const type = text(current.version.legislationType);
  if (type === 'Suppression_Version') return current.courtDecision;
  const label = clean(current.version.name);
  const body = type === 'Repeal_Version' ? '(Revogado)' : clean(current.version.text);
  const line = [label, body].filter(Boolean).join(' ');
  if (line) lines.push(line);
  let courtDecision = current.courtDecision;
  for (const child of children(node.hasPart)) courtDecision = appendDevice(child, lines) || courtDecision;
  return courtDecision;
}

/**
 * Converts the JSON-LD tree without trusting its shape. The latest dated non-court version is the
 * compiled text; a court version is only a warning, never a replacement for the statutory words.
 */
export function parseNormasDocument(json: unknown): NormasDocument {
  const root = object(json);
  if (!root) return { urn: null, title: null, popularName: null, compiledAt: null, articles: {} };
  const urn = canonicalUrn(root);
  // alternateName mixes catalogue codes ("LCP-182-2021-06-01", "CON-1988-10-05") with the popular name.
  const popularName = (Array.isArray(root.alternateName) ? root.alternateName : [root.alternateName])
    .map(text).find(name => name && !/^[A-Z]{2,5}-[\d.-]+$/.test(name)) ?? null;
  const articles: Record<string, LegislationArticle> = {};
  const visited = new WeakSet<object>();

  const visit = (node: ObjectValue) => {
    if (visited.has(node)) return;
    visited.add(node);
    const number = articleNumber(node);
    if (number) {
      const current = currentDevice(node);
      if (current && text(current.version.legislationType) !== 'Suppression_Version') {
        const lines: string[] = [];
        const descendantsCourtDecision = appendDevice(node, lines);
        const label = clean(current.version.name) || `Art. ${number}.`;
        // The article label and its caput form the first line; every following device gets its own.
        if (lines.length > 1 && lines[0] === label && !/^(?:§|Parágrafo único|[IVXLCDM]+\s*–)/.test(lines[1]!)) {
          lines.splice(0, 2, `${label} ${lines[1]}`);
        }
        articles[number] = {
          article: number,
          label,
          text: lines.length ? lines.join('\n') : label,
          revoked: text(current.version.legislationType) === 'Repeal_Version',
          courtDecision: descendantsCourtDecision,
          url: urn ? `${NORMAS_PAGE}${urn}!${articleFragment(number)}` : '',
        };
      }
      return;
    }
    for (const child of children(node.hasPart)) visit(child);
  };
  visit(root);
  return { urn, title: text(root.headline) || null, popularName, compiledAt: text(root.dateModified) || null, articles };
}

const memo = new Map<string, { document: NormasDocument; expiresAt: number }>();
const inFlight = new Map<string, Promise<NormasDocument>>();

async function fetchDocument(urn: string, signal: AbortSignal | undefined, fetcher: typeof fetch) {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const url = `${NORMAS_API}?urn=${encodeURIComponent(urn)}&tipo_documento=maior-detalhe`;
  const response = await fetcher(url, {
    headers: { 'user-agent': 'TensorJud' },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok || new URL(response.url || NORMAS_API).hostname !== 'normas.leg.br') throw new Error('Normas.leg.br indisponível');
  return parseNormasDocument(JSON.parse(await response.text()) as unknown);
}

async function loadDocument(urn: string, signal: AbortSignal | undefined, fetcher: typeof fetch) {
  const cached = memo.get(urn);
  if (cached && cached.expiresAt > Date.now()) {
    memo.delete(urn);
    memo.set(urn, cached);
    return cached.document;
  }
  memo.delete(urn);
  const pending = inFlight.get(urn);
  if (pending) return pending;
  const request = fetchDocument(urn, signal, fetcher);
  inFlight.set(urn, request);
  try {
    const document = await request;
    memo.set(urn, { document, expiresAt: Date.now() + CACHE_TTL_MS });
    while (memo.size > CACHE_SIZE) {
      const oldest = memo.keys().next().value;
      if (typeof oldest === 'string') memo.delete(oldest); else break;
    }
    return document;
  } finally {
    if (inFlight.get(urn) === request) inFlight.delete(urn);
  }
}

export const legislationTextUrn = ({ kind, number, year }: LegislationReadInput) => kind === 'constituicao'
  ? 'urn:lex:br:federal:constituicao:1988;1988'
  : `urn:lex:br:federal:${kind}:${year};${number}`;

const officialLinks = (urn: string) => [
  { source: 'Normas.leg.br', url: `${NORMAS_PAGE}${urn}` },
  { source: 'LexML', url: `https://www.lexml.gov.br/urn/${urn}` },
];
const unavailable = (): LegislationReadResult => ({
  status: 'unavailable', urn: null, title: null, popularName: null, compiledAt: null, articles: [], missing: [], links: [],
  note: 'Não foi possível ler o texto no Normas.leg.br. Nada foi confirmado.',
});
const limitText = (value: string) => value.length <= MAX_ARTICLE_CHARS ? value : `${value.slice(0, MAX_ARTICLE_CHARS - 1).trimEnd()}…`;

export async function readLegislation(input: LegislationReadInput, signal?: AbortSignal, fetcher: typeof fetch = fetch): Promise<LegislationReadResult> {
  signal?.throwIfAborted();
  const requestedUrn = legislationTextUrn(input);
  try {
    const document = await loadDocument(requestedUrn, signal, fetcher);
    if (!document.urn && !document.title) return {
      status: 'not_found', urn: null, title: null, popularName: null, compiledAt: null, articles: [], missing: input.articles, links: [],
      note: 'O Normas.leg.br não encontrou essa norma. Confira espécie, número e ano.',
    };
    const urn = document.urn ?? requestedUrn;
    const common = { urn, title: document.title, popularName: document.popularName, compiledAt: document.compiledAt, links: officialLinks(urn) };
    if (!Object.keys(document.articles).length) return {
      ...common, status: 'no_text', articles: [], missing: input.articles,
      note: 'A norma existe, mas o Normas.leg.br não disponibiliza seus artigos em texto estruturado. O texto não foi lido e os artigos não devem ser apresentados como conferidos.',
    };
    const articles: LegislationArticle[] = [];
    const missing: string[] = [];
    const seen = new Set<string>();
    for (const requested of input.articles) {
      const normalized = normalizeArticleNumber(requested);
      const key = normalized ?? `invalid:${requested}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const article = normalized ? document.articles[normalized] : undefined;
      if (!article) { missing.push(requested); continue; }
      articles.push({ ...article, text: limitText(article.text) });
    }
    if (!articles.length) return {
      ...common, status: 'not_found', articles: [], missing,
      note: 'Nenhum dos artigos pedidos foi encontrado no texto estruturado da norma. Nada foi confirmado sobre o texto deles.',
    };
    return {
      ...common, status: 'found', articles, missing,
      note: 'Texto compilado pelo Congresso Nacional. Observe a data da compilação e os avisos de revogação e de decisão judicial de cada artigo.',
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    return unavailable();
  }
}

function shortLawName(result: LegislationReadResult) {
  const match = /^(Lei\s+Complementar|Lei|Decreto-Lei|Decreto|Medida\s+Provisória|Emenda\s+Constitucional)\s+n[º°o.]*\s*([\d.]+(?:-\d+)?)/i.exec(result.title ?? '');
  if (!match) return result.title ?? 'Norma federal';
  const year = /:(\d{4})(?:-\d{2}-\d{2})?;/.exec(result.urn ?? '')?.[1];
  return `${match[1]!.replace(/\s+/g, ' ')} nº ${match[2]}${year ? `/${year}` : ''}`;
}

/** Every article actually read becomes the exact source later used by the citation check. */
export function legislationSources(result: unknown): Array<{ kind: 'web'; ref: string; url: string; title: string; text: string }> {
  const parsed = legislationReadOutput.safeParse(result);
  if (!parsed.success || parsed.data.status !== 'found') return [];
  const value = parsed.data;
  const lawName = shortLawName(value);
  const popularName = value.popularName?.replace(/\s*\(\d{4}\)(?:\s*\([^)]*\))?\s*$/, '') || null;
  return value.articles.filter(article => article.url).map(article => ({
    kind: 'web', ref: article.url, url: article.url,
    title: `${article.label} — ${popularName ?? lawName}${popularName ? ` (${lawName})` : ''}`,
    text: [value.title ?? lawName, article.text,
      article.revoked && !article.text.includes('(Revogado)') ? 'O artigo está revogado no texto compilado.' : '',
      article.courtDecision ? 'Há decisão judicial que pode afetar o dispositivo.' : ''].filter(Boolean).join('\n'),
  }));
}

export function legislationReadTool() {
  return createTool({
    id: LEGISLATION_READ_TOOL,
    description: 'Lê no Normas.leg.br (Congresso Nacional) o texto compilado atual de até 10 artigos de uma norma federal brasileira, incluindo revogações e alertas de decisão judicial. Use antes de citar um artigo como fundamento jurídico e baseie-se no texto devolvido. O status no_text significa que o texto não pôde ser lido; nesse caso, não apresente o artigo como conferido.',
    inputSchema: legislationReadInput,
    outputSchema: legislationReadOutput,
    execute: async (input, context) => traceToolCall(LEGISLATION_READ_TOOL, () => readLegislation(input, context?.abortSignal)),
  });
}
