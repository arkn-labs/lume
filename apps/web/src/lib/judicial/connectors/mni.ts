import { SaxesParser } from 'saxes';
import {
  CASE_NOT_AVAILABLE_MESSAGE,
  ConnectorError,
  emptyCoverage,
  type CaseLawyer,
  type ConnectorCapabilities,
  type ConnectorOperation,
  type ConnectorResult,
  type InstallationRef,
  type JudicialConnector,
  type LookupCaseRequest,
  type NormalizedCase,
  type NormalizedMovement,
} from '../contracts';
import type { PublicationParty } from '../oab-contracts';
import { parseCnjNumber } from '../normalization/cnj';
import { nowIso, parseSourceDate } from '../normalization/dates';
import type { Transport } from './transport';

/**
 * MNI — Modelo Nacional de Interoperabilidade, the SOAP contract courts expose for their case
 * management systems — as a source of a proceeding's *cover and movements*.
 *
 * Scope, stated plainly: this adapter only speaks `consultarProcesso`, without a credential. That
 * operation reads; nothing here can produce notice of a communication or file anything. What it
 * returns is what the court releases to an anonymous caller: movements yes, documents no, and a
 * proceeding under seal answers exactly like a number that does not exist.
 *
 * Request and response shapes were checked against the TJPE PJe endpoint on 2026-12-11 and against
 * the contract pinned in db/sources/contracts/tjpe-pje-mni-2.2.2. Parser versions and raw snapshots
 * let a changed response be corrected without querying it again.
 */

export const MNI_PARSER_VERSION = 'mni-2.2.2-2026-12';

const SOAP_NS = 'http://schemas.xmlsoap.org/soap/envelope/';
const SERVICE_NS = 'http://www.cnj.jus.br/servico-intercomunicacao-2.2.2/';
const TYPES_NS = 'http://www.cnj.jus.br/tipos-servico-intercomunicacao-2.2.2';
const INTERCHANGE_NS = 'http://www.cnj.jus.br/intercomunicacao-2.2.2';

const SOAP_ACTION = `"${SERVICE_NS}consultarProcesso"`;
const REQUEST_CONTENT_TYPE = 'text/xml; charset=UTF-8';
/** What a stored snapshot is labelled as: the envelope alone, whatever framing it arrived in. */
const ENVELOPE_CONTENT_TYPE = 'text/xml; charset=UTF-8';

/** A cover names a handful of people; a runaway list is cut rather than stored whole. */
const MAX_PEOPLE = 200;
const MAX_NAME_LENGTH = 300;
const MAX_SOURCE_MESSAGE_LENGTH = 300;
/** The contract nests about ten levels. Anything far deeper is not this contract. */
const MAX_DEPTH = 64;

type RawPayload = { contentType: string; body: string };

type XmlNode = {
  local: string;
  uri: string;
  /** Unqualified attributes only, by local name. Namespace declarations are not attributes here. */
  attributes: Map<string, string>;
  children: XmlNode[];
  text: string;
};

function collapse(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const collapsed = value.replace(/\s+/g, ' ').trim();
  return collapsed ? collapsed : null;
}

function headerParameter(header: string, name: string): string | null {
  const match = new RegExp(`(?:^|;)\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]*))`, 'i').exec(header);
  const value = match?.[1] ?? match?.[2];
  return value ? value : null;
}

/**
 * Pure. Takes the SOAP envelope out of a response body. CXF answers MTOM/XOP even when there is
 * no attachment, so the envelope arrives as the root part of a `multipart/related` package; other
 * installations may answer plain `text/xml`. Line endings may be CRLF or LF.
 *
 * Only the root part is read. Attachments are ignored: the anonymous query returns none, and
 * document content belongs to `fetchDocument`, which this adapter does not offer.
 */
export function extractSoapEnvelope(body: string, contentType: string): string {
  const base = contentType.split(';')[0].trim().toLowerCase();
  if (base !== 'multipart/related') {
    const bare = body.replace(/^\uFEFF/, '').trim();
    if (!bare.startsWith('<')) {
      throw new ConnectorError('schema_changed', 'A resposta do tribunal não é um envelope SOAP.');
    }
    return bare;
  }

  const boundary = headerParameter(contentType, 'boundary');
  if (!boundary) {
    throw new ConnectorError('schema_changed', 'A resposta do tribunal veio em partes, sem delimitador declarado.');
  }
  const start = headerParameter(contentType, 'start');

  const parts: Array<{ contentId: string | null; content: string }> = [];
  // The first segment is the preamble and the last one follows the closing "--boundary--".
  for (const segment of body.split(`--${boundary}`).slice(1)) {
    if (segment.startsWith('--')) break;
    const normalized = segment.replace(/^\r?\n/, '');
    const blank = /\r?\n\r?\n/.exec(normalized);
    if (!blank) continue;
    const headers = normalized.slice(0, blank.index);
    const content = normalized.slice(blank.index + blank[0].length).replace(/\r?\n$/, '');
    const contentId = /^content-id\s*:\s*(.+)$/im.exec(headers)?.[1].trim() ?? null;
    parts.push({ contentId, content });
  }

  const root = (start ? parts.find((part) => part.contentId === start) : undefined) ?? parts[0];
  const envelope = root?.content.replace(/^\uFEFF/, '').trim();
  if (!envelope || !envelope.startsWith('<')) {
    throw new ConnectorError('schema_changed', 'A resposta do tribunal não trouxe o envelope SOAP.');
  }
  return envelope;
}

/**
 * Namespace-aware parse into a small tree. Elements are matched by namespace URI and local name
 * further down, never by prefix: `ns2:` is whatever the server's marshaller picked that day.
 */
function parseXml(payload: string): XmlNode {
  const parser = new SaxesParser({ xmlns: true, position: false });
  const stack: XmlNode[] = [];
  let root: XmlNode | null = null;

  parser.on('error', () => {
    // The parser's own message is dropped: it can quote the document, and the document has
    // personal data in it.
    throw new ConnectorError('schema_changed', 'A resposta do tribunal não é XML válido.');
  });
  parser.on('doctype', () => {
    // No SOAP message carries a DTD. Refusing it closes the door on entity tricks outright.
    throw new ConnectorError('schema_changed', 'A resposta do tribunal traz uma declaração de tipo inesperada.');
  });
  parser.on('opentag', (tag) => {
    if (stack.length >= MAX_DEPTH) {
      throw new ConnectorError('schema_changed', 'A resposta do tribunal tem aninhamento fora do contrato.');
    }
    const attributes = new Map<string, string>();
    for (const attribute of Object.values(tag.attributes)) {
      if (attribute.uri === '') attributes.set(attribute.local, attribute.value);
    }
    const node: XmlNode = { local: tag.local, uri: tag.uri, attributes, children: [], text: '' };
    const parent = stack.at(-1);
    if (parent) parent.children.push(node); else root ??= node;
    stack.push(node);
  });
  parser.on('text', (value) => {
    const current = stack.at(-1);
    if (current) current.text += value;
  });
  parser.on('cdata', (value) => {
    const current = stack.at(-1);
    if (current) current.text += value;
  });
  parser.on('closetag', () => { stack.pop(); });

  parser.write(payload).close();
  // `root` is assigned inside a handler, which control-flow narrowing cannot see.
  const parsed = root as XmlNode | null;
  if (!parsed) throw new ConnectorError('schema_changed', 'A resposta do tribunal veio vazia.');
  return parsed;
}

function childrenOf(node: XmlNode, uri: string, local: string): XmlNode[] {
  return node.children.filter((child) => child.uri === uri && child.local === local);
}

function childOf(node: XmlNode, uri: string, local: string): XmlNode | null {
  return node.children.find((child) => child.uri === uri && child.local === local) ?? null;
}

function attribute(node: XmlNode | null, name: string): string | null {
  return collapse(node?.attributes.get(name));
}

function level(value: string | null): number | null {
  return value !== null && /^\d{1,3}$/.test(value) ? Number(value) : null;
}

function code(value: string | null): string | null {
  return value !== null && /^\d{1,10}$/.test(value) ? value : null;
}

/**
 * MNI's `modalidadePoloProcessual`. Only the two sides of the dispute have a pole here; third
 * parties, the prosecutor as custos legis, victims and the like are kept by name with no side.
 */
function poleOf(value: string | null): PublicationParty['pole'] {
  if (value === 'AT') return 'active';
  if (value === 'PA') return 'passive';
  return null;
}

/**
 * The cover the court returns to an anonymous caller carries tax ids, the mother's name, birth
 * date, voter id and address of each party. None of that is read: only the attributes named
 * below ever leave this function, so a new personal field upstream cannot leak by default.
 */
function people(basics: XmlNode): { parties: PublicationParty[]; lawyers: CaseLawyer[] } {
  const parties: PublicationParty[] = [];
  const lawyers: CaseLawyer[] = [];
  const seenParties = new Set<string>();
  const seenLawyers = new Set<string>();

  for (const poleNode of childrenOf(basics, INTERCHANGE_NS, 'polo')) {
    const pole = poleOf(attribute(poleNode, 'polo'));
    for (const partyNode of childrenOf(poleNode, INTERCHANGE_NS, 'parte')) {
      const name = attribute(childOf(partyNode, INTERCHANGE_NS, 'pessoa'), 'nome')?.slice(0, MAX_NAME_LENGTH);
      const partyKey = `${pole}|${name?.toLocaleUpperCase('pt-BR')}`;
      if (name && !seenParties.has(partyKey) && parties.length < MAX_PEOPLE) {
        seenParties.add(partyKey);
        parties.push({ name, pole });
      }
      for (const lawyerNode of childrenOf(partyNode, INTERCHANGE_NS, 'advogado')) {
        const lawyerName = attribute(lawyerNode, 'nome')?.slice(0, MAX_NAME_LENGTH);
        // A public attorney's office is listed as a representative with no inscription.
        const oab = attribute(lawyerNode, 'inscricao')?.slice(0, 40) ?? null;
        const lawyerKey = `${oab}|${lawyerName?.toLocaleUpperCase('pt-BR')}`;
        if (!lawyerName || seenLawyers.has(lawyerKey) || lawyers.length >= MAX_PEOPLE) continue;
        seenLawyers.add(lawyerKey);
        lawyers.push({ name: lawyerName, oab });
      }
    }
  }
  return { parties, lawyers };
}

/** National subject codes, the one flagged as principal first, the rest in the source's order. */
function subjectCodes(basics: XmlNode): string[] {
  const principal: string[] = [];
  const others: string[] = [];
  for (const subject of childrenOf(basics, INTERCHANGE_NS, 'assunto')) {
    const national = code(collapse(childOf(subject, INTERCHANGE_NS, 'codigoNacional')?.text));
    if (!national) continue;
    (attribute(subject, 'principal') === 'true' ? principal : others).push(national);
  }
  return [...new Set([...principal, ...others])];
}

function complements(node: XmlNode | null): string[] {
  if (!node) return [];
  return childrenOf(node, INTERCHANGE_NS, 'complemento')
    .map((complement) => collapse(complement.text))
    .filter((value): value is string => value !== null);
}

function toMovement(node: XmlNode): NormalizedMovement | null {
  const when = parseSourceDate(attribute(node, 'dataHora'));
  if (!when || when.precision !== 'second') return null;

  const national = childOf(node, INTERCHANGE_NS, 'movimentoNacional');
  const local = childOf(node, INTERCHANGE_NS, 'movimentoLocal');

  // The XSD puts `complemento` under `movimento`; the TJPE server puts it inside
  // `movimentoNacional`. Both places are read, the schema's first.
  const texts = [...complements(node), ...complements(national), ...complements(local)];

  let sourceCode: string | null = null;
  let tpuCode: string | null = null;
  let label: string | null = null;
  if (national) {
    sourceCode = code(attribute(national, 'codigoNacional'));
    tpuCode = sourceCode;
    // The source sends the TPU code and no description. The label names the code and nothing
    // else: a description comes from the TPU catalogue, not from a guess made here.
    label = sourceCode ? `Movimento ${sourceCode}` : null;
  } else if (local) {
    sourceCode = code(attribute(local, 'codigoMovimento'));
    // `codigoPaiNacional` is the national movement the court says its local one descends from.
    // It is the source's own classification, so it is recorded as declared, with the local code
    // kept beside it in `sourceCode`.
    const parent = code(attribute(local, 'codigoPaiNacional'));
    tpuCode = parent && parent !== '0' ? parent : null;
    const description = attribute(local, 'descricao');
    if (description) texts.unshift(description);
    label = sourceCode ? `Movimento local ${sourceCode}` : null;
  }

  // One complement per line, in the source's order.
  const sourceText = texts.length ? texts.join('\n') : label;
  if (!sourceText) return null;

  const linkedDocumentIds = childrenOf(node, INTERCHANGE_NS, 'idDocumentoVinculado')
    .map((linked) => collapse(linked.text))
    .filter((value): value is string => value !== null);

  return {
    sourceMovementId: attribute(node, 'identificadorMovimento'),
    sourceCode,
    sourceText,
    tpuCode,
    tpuSource: tpuCode ? 'source_declared' : null,
    // Local time of the court, as the source wrote it. `null` zone means exactly that: MNI gives
    // no offset, and this adapter does not know which court it is talking to well enough to
    // assume one. It is not UTC.
    eventAt: when.value,
    eventPrecision: 'second',
    eventTimezone: when.timezone,
    linkedDocumentIds,
    secrecyLevel: level(attribute(node, 'nivelSigilo')),
  };
}

function compareMovements(a: NormalizedMovement, b: NormalizedMovement): number {
  if (a.eventAt !== b.eventAt) return a.eventAt < b.eventAt ? -1 : 1;
  if (a.sourceMovementId === b.sourceMovementId) return 0;
  if (a.sourceMovementId === null) return 1;
  if (b.sourceMovementId === null) return -1;
  return a.sourceMovementId.localeCompare(b.sourceMovementId, 'en', { numeric: true });
}

/** The reply element of `consultarProcesso`, or the structured error that explains its absence. */
function replyOf(payload: string): XmlNode {
  const envelope = parseXml(payload);
  const body = envelope.uri === SOAP_NS && envelope.local === 'Envelope' ? childOf(envelope, SOAP_NS, 'Body') : null;
  if (!body) throw new ConnectorError('schema_changed', 'A resposta do tribunal não é um envelope SOAP.');
  if (childOf(body, SOAP_NS, 'Fault')) {
    throw new ConnectorError('source_unavailable', 'O serviço do tribunal respondeu com falha.');
  }
  const reply = childOf(body, SERVICE_NS, 'consultarProcessoResposta');
  if (!reply) {
    throw new ConnectorError('schema_changed', 'A resposta do tribunal não é uma resposta de consulta de processo.');
  }
  return reply;
}

type ParsedCase = { item: NormalizedCase; rejected: number };

/**
 * Pure. Same bytes in, same record out, no network. `payload` is the SOAP envelope alone (see
 * `extractSoapEnvelope`). Unknown elements are ignored; a reply that is not the one this contract
 * describes raises `schema_changed` instead of yielding an empty proceeding.
 */
export function normalizeConsultarProcesso(payload: string): ParsedCase {
  const reply = replyOf(payload);

  const success = collapse(childOf(reply, TYPES_NS, 'sucesso')?.text)?.toLowerCase();
  if (success !== 'true' && success !== 'false' && success !== '1' && success !== '0') {
    throw new ConnectorError('schema_changed', 'A resposta do tribunal não informa se a consulta teve sucesso.');
  }
  if (success === 'false' || success === '0') {
    const message = collapse(childOf(reply, TYPES_NS, 'mensagem')?.text) ?? '';
    // The court gives this same answer for a number that does not exist and for a proceeding
    // under seal. Saying "não existe" would be a claim the source never made.
    if (/n[ãa]o\s+encontrado/i.test(message)) {
      throw new ConnectorError('not_found_in_source', CASE_NOT_AVAILABLE_MESSAGE);
    }
    throw new ConnectorError(
      'schema_changed',
      `O tribunal recusou a consulta: ${message.slice(0, MAX_SOURCE_MESSAGE_LENGTH) || 'sem mensagem'}`,
    );
  }

  const proceeding = childOf(reply, TYPES_NS, 'processo');
  const basics = proceeding ? childOf(proceeding, INTERCHANGE_NS, 'dadosBasicos') : null;
  const rawNumber = attribute(basics, 'numero');
  if (!proceeding || !basics || !rawNumber) {
    throw new ConnectorError('schema_changed', 'A resposta do tribunal não trouxe os dados do processo.');
  }

  const parsedNumber = parseCnjNumber(rawNumber);
  const cnjNumber = parsedNumber.ok ? parsedNumber.normalized : null;

  const movements: NormalizedMovement[] = [];
  let rejected = 0;
  for (const node of childrenOf(proceeding, INTERCHANGE_NS, 'movimento')) {
    const movement = toMovement(node);
    if (movement) movements.push(movement); else rejected += 1;
  }
  movements.sort(compareMovements);

  const { parties, lawyers } = people(basics);
  const active = parties.find((party) => party.pole === 'active');
  const passive = parties.find((party) => party.pole === 'passive');
  const claim = collapse(childOf(basics, INTERCHANGE_NS, 'valorCausa')?.text);
  const claimValue = claim !== null && /^\d+(\.\d+)?$/.test(claim) ? Number(claim) : null;

  return {
    item: {
      sourceRecordId: cnjNumber ?? rawNumber,
      // The degree belongs to the installation, not to the payload; `lookupCase` fills it in.
      identity: { cnjNumber, nativeNumber: cnjNumber ? null : rawNumber, degree: 'not_applicable' },
      title: active && passive ? `${active.name} × ${passive.name}` : null,
      classCode: code(attribute(basics, 'classeProcessual')),
      subjectCodes: subjectCodes(basics),
      // The cover has no "last changed" field, and the newest movement is not one.
      sourceUpdatedAt: null,
      movements,
      parties,
      lawyers,
      organName: attribute(childOf(basics, INTERCHANGE_NS, 'orgaoJulgador'), 'nomeOrgao'),
      filedAt: parseSourceDate(attribute(basics, 'dataAjuizamento'))?.value ?? null,
      secrecyLevel: level(attribute(basics, 'nivelSigilo')),
      claimValue,
      // `prioridade` is deliberately not read: its labels ("DOENÇA GRAVE", "PESSOA IDOSA") state a
      // party's health and age.
    },
    rejected,
  };
}

/** What survives of each element that describes a person. Everything else on it is dropped. */
const KEPT_PERSON_ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  parte: ['assistenciaJudiciaria', 'intimacaoPendente', 'relacionamentoProcessual'],
  pessoa: ['nome', 'tipoPessoa'],
  advogado: ['nome', 'inscricao', 'tipoRepresentante', 'intimacao'],
};

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');
}

function escapeAttribute(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;').replace(/\t/g, '&#9;').replace(/\n/g, '&#10;');
}

/**
 * Pure. The envelope as it may be stored: the same document with the parties' personal data
 * taken out. The anonymous cover carries tax ids, the mother's name, birth date, voter id and
 * address of each party, and priority labels that state health and age; none of it is kept.
 *
 * - `pessoa` keeps `nome` and `tipoPessoa` and loses every child (`documento`, `endereco`,
 *   related people and whatever a later version adds).
 * - `advogado` keeps `nome`, `inscricao`, `tipoRepresentante` and `intimacao` and loses every child.
 * - Inside a `polo` only `parte`, `pessoa` and `advogado` survive, so a personal element this
 *   code has never seen is dropped by default instead of stored by default.
 * - `prioridade` is dropped wherever it appears.
 *
 * Elements are matched by local name in any namespace: a reply in a contract version this
 * adapter cannot normalize is still minimised before it is kept for diagnosis. The document is
 * parsed and written again, never edited as text; prefixes and namespace declarations are kept as
 * they came, so `normalizeConsultarProcesso` reads the result exactly as it reads the original.
 * The XML declaration, comments and processing instructions are not carried over.
 */
export function minimizeConsultarProcessoEnvelope(payload: string): string {
  const parser = new SaxesParser({ xmlns: true, position: false });
  const output: string[] = [];
  /** One entry per open element: its local name, and whether it was written. */
  const stack: Array<{ local: string; kept: boolean; selfClosing: boolean; name: string }> = [];
  let poleDepth = 0;

  parser.on('error', () => {
    throw new ConnectorError('schema_changed', 'A resposta do tribunal não é XML válido.');
  });
  parser.on('doctype', () => {
    throw new ConnectorError('schema_changed', 'A resposta do tribunal traz uma declaração de tipo inesperada.');
  });
  parser.on('opentag', (tag) => {
    if (stack.length >= MAX_DEPTH) {
      throw new ConnectorError('schema_changed', 'A resposta do tribunal tem aninhamento fora do contrato.');
    }
    const parent = stack.at(-1);
    const personal = Object.hasOwn(KEPT_PERSON_ATTRIBUTES, tag.local);
    const kept = (parent ? parent.kept : true)
      && tag.local !== 'prioridade'
      // A person's element has no child worth keeping.
      && !(parent && (parent.local === 'pessoa' || parent.local === 'advogado'))
      && !(poleDepth > 0 && !personal);
    stack.push({ local: tag.local, kept, selfClosing: tag.isSelfClosing, name: tag.name });
    if (!kept) return;
    if (tag.local === 'polo') poleDepth += 1;

    const allowed = personal ? KEPT_PERSON_ATTRIBUTES[tag.local] : null;
    let written = `<${tag.name}`;
    for (const attribute of Object.values(tag.attributes)) {
      const declaration = attribute.name === 'xmlns' || attribute.prefix === 'xmlns';
      if (!declaration && allowed && !(attribute.uri === '' && allowed.includes(attribute.local))) continue;
      written += ` ${attribute.name}="${escapeAttribute(attribute.value)}"`;
    }
    output.push(tag.isSelfClosing ? `${written}/>` : `${written}>`);
  });
  const text = (value: string) => {
    const current = stack.at(-1);
    // Inside a pole the content is attributes only; stray text there is not carried over.
    if (current?.kept && poleDepth === 0) output.push(escapeText(value));
  };
  parser.on('text', text);
  parser.on('cdata', text);
  parser.on('closetag', () => {
    const closed = stack.pop();
    if (!closed?.kept) return;
    if (closed.local === 'polo') poleDepth -= 1;
    if (!closed.selfClosing) output.push(`</${closed.name}>`);
  });

  parser.write(payload).close();
  if (!output.length) throw new ConnectorError('schema_changed', 'A resposta do tribunal veio vazia.');
  return output.join('');
}

/**
 * The payload a failed call may attach for diagnosis: minimised when it is XML, and nothing at
 * all when it is not. A body that cannot be parsed cannot be shown to be free of personal data.
 */
function minimizedPayload(body: string, contentType: string): RawPayload | null {
  try {
    return { contentType, body: minimizeConsultarProcessoEnvelope(body.replace(/^\uFEFF/, '').trim()) };
  } catch {
    return null;
  }
}

/** `tipoDataHora` (AAAAMMDDHHMMSS) from a court-local instant, or null when it is not one. */
function referenceInstant(since: string): string | null {
  const parsed = parseSourceDate(since);
  // An instant with an offset would have to be moved to the court's zone, which is not known here.
  if (!parsed || parsed.timezone !== null) return null;
  const digits = parsed.value.replace(/\D/g, '');
  return digits.padEnd(14, '0');
}

/**
 * The request the TJPE endpoint answered on 2026-12-11. Both interpolated values are digits
 * only, checked by the caller, so nothing here needs XML escaping. The contract has no credential
 * element: `idConsultante` and `senhaConsultante` are commented out in the served XSD.
 */
function consultarProcessoEnvelope(cnjNumber: string, reference: string | null): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<soapenv:Envelope xmlns:soapenv="${SOAP_NS}" xmlns:ser="${SERVICE_NS}" xmlns:tip="${TYPES_NS}">`,
    '<soapenv:Header/>',
    '<soapenv:Body>',
    '<ser:consultarProcesso>',
    `<tip:numeroProcesso>${cnjNumber}</tip:numeroProcesso>`,
    ...(reference ? [`<tip:dataReferencia>${reference}</tip:dataReferencia>`] : []),
    '<tip:movimentos>true</tip:movimentos>',
    '<tip:incluirCabecalho>true</tip:incluirCabecalho>',
    '</ser:consultarProcesso>',
    '</soapenv:Body>',
    '</soapenv:Envelope>',
  ].join('\n');
}

/** Rethrows a parser failure with the bytes that caused it, so the snapshot can be kept. */
function withRawPayload(error: unknown, rawEntry: RawPayload | null): unknown {
  if (!(error instanceof ConnectorError) || !rawEntry) return error;
  return new ConnectorError(error.code, error.message, error.retryAfterSeconds, rawEntry, [rawEntry]);
}

export function createMniConnector(transport: Transport): JudicialConnector {
  return {
    kind: 'mni',
    parserVersion: MNI_PARSER_VERSION,

    describeCapabilities(installation: InstallationRef): ConnectorCapabilities {
      return {
        installationId: installation.id,
        parserVersion: MNI_PARSER_VERSION,
        operations: [
          {
            operation: 'describeCapabilities',
            supported: true,
            effect: 'neutral_query',
            filters: [],
            maxPageSize: null,
          },
          {
            operation: 'lookupCase',
            supported: true,
            // `consultarProcesso` reads the cover and the movements. It is not the operation that
            // opens a communication, so it cannot perfect service of process.
            effect: 'neutral_query',
            filters: ['cnjNumber', 'since'],
            maxPageSize: null,
            notes: 'Capa e andamentos por número CNJ, sem credencial. Processo em segredo de justiça responde como não encontrado.',
          },
          {
            operation: 'listChanges',
            supported: false,
            effect: 'unknown',
            filters: [],
            maxPageSize: null,
            notes: 'O serviço só consulta um processo por número. Não lista novidades nem busca por OAB.',
          },
          {
            operation: 'fetchPublication',
            supported: false,
            effect: 'unknown',
            filters: [],
            maxPageSize: null,
            notes: 'O serviço não entrega publicações. Elas vêm do DJEN.',
          },
          {
            operation: 'fetchDocument',
            supported: false,
            effect: 'unknown',
            filters: [],
            maxPageSize: null,
            notes: 'A consulta pública não devolve documentos dos autos. O acesso autenticado está pendente.',
          },
          {
            operation: 'health',
            supported: false,
            effect: 'unknown',
            filters: [],
            maxPageSize: null,
            notes: 'Não há verificação que não consulte um processo real.',
          },
        ],
        maxWindowDays: null,
        requiresConnection: installation.authKind !== 'none',
      } satisfies ConnectorCapabilities;
    },

    async lookupCase(installation, request: LookupCaseRequest): Promise<ConnectorResult<NormalizedCase>> {
      const cnjNumber = request.identity.cnjNumber;
      if (!cnjNumber || !/^\d{20}$/.test(cnjNumber)) {
        throw new ConnectorError('unsupported', 'Esta fonte só consulta processos pelo número CNJ de 20 dígitos.');
      }
      const reference = request.since === undefined ? null : referenceInstant(request.since);
      if (request.since !== undefined && !reference) {
        throw new ConnectorError('unsupported', 'Data de referência inválida para esta fonte.');
      }

      const collectedAt = nowIso();
      // The service address is the installation's base address itself, hence the empty path.
      const response = await transport.request(installation, '', {
        method: 'POST',
        body: consultarProcessoEnvelope(cnjNumber, reference),
        contentType: REQUEST_CONTENT_TYPE,
        headers: { SOAPAction: SOAP_ACTION, accept: 'multipart/related, application/xop+xml, text/xml' },
        operationKey: `consultarProcesso:${cnjNumber}${reference ? `@${reference}` : ''}`,
      });

      let envelope: string;
      try {
        envelope = extractSoapEnvelope(response.body, response.contentType);
      } catch (error) {
        throw withRawPayload(error, minimizedPayload(response.body, response.contentType));
      }

      // The snapshot is the envelope with the parties' personal data removed (tax ids, mother's
      // name, birth date, voter id, addresses, priority labels): what the court sent in full is
      // never handed to the persistence layer, on the success path or attached to an error. The
      // record is normalized from that same minimised envelope, so what is stored is exactly what
      // `normalize` read and can read again. An envelope that cannot be minimised is not kept.
      const rawEntry: RawPayload = { contentType: ENVELOPE_CONTENT_TYPE, body: minimizeConsultarProcessoEnvelope(envelope) };

      let parsed: ParsedCase;
      try {
        parsed = normalizeConsultarProcesso(rawEntry.body);
        if (parsed.item.identity.cnjNumber !== cnjNumber) {
          throw new ConnectorError('schema_changed', 'O tribunal devolveu um processo diferente do consultado.');
        }
      } catch (error) {
        throw withRawPayload(error, rawEntry);
      }

      const item: NormalizedCase = {
        ...parsed.item,
        identity: { ...parsed.item.identity, degree: installation.degree },
      };
      return {
        items: [item],
        cursor: null,
        coverage: { ...emptyCoverage(), pagesFetched: 1, rejected: parsed.rejected, totalReported: 1 },
        source: { installationId: installation.id, operation: 'lookupCase', parserVersion: MNI_PARSER_VERSION, collectedAt },
        rawPayloads: [rawEntry],
      };
    },

    normalize(operation: ConnectorOperation, payload: string) {
      if (operation === 'lookupCase') return normalizeConsultarProcesso(payload);
      throw new ConnectorError('unsupported', `Operação sem parser no conector MNI: ${operation}`);
    },
  };
}
