'use client';
import { z } from 'zod';
import type { StatusTone } from '@/components/canvas/canvas-controls';
import { ENVELOPE_TONES } from '@/components/canvas/status';
import type { SignFieldType } from './fields';

/*
 * The office's side of a signature envelope as the screens hold it: what the office routes return
 * (`src/app/api/sign/envelopes/**`, `src/lib/sign/envelopes.ts`), the words and colors of each
 * state, and the layout the editor sends back with PATCH (`editEnvelopeInput`, `contracts.ts`).
 */

const instant = z.string();
export const envelopeStatus = z.enum(['draft', 'sent', 'in_progress', 'finalizing', 'completed', 'declined', 'voided', 'expired']);
export type EnvelopeStatus = z.infer<typeof envelopeStatus>;
export const signerRole = z.enum(['client', 'spouse', 'witness', 'lawyer', 'other']);
export type SignerRole = z.infer<typeof signerRole>;

const envelopeView = {
  id: z.string(), clientId: z.string(), caseId: z.string().nullable(), portalAccessId: z.string().nullable(),
  title: z.string(), status: envelopeStatus, version: z.number().int(), createdAt: instant, updatedAt: instant,
  expiresAt: instant.nullable(), sentAt: instant.nullable(), completedAt: instant.nullable(), declinedAt: instant.nullable(),
  voidedAt: instant.nullable(), voidReason: z.string().nullable(), expiredAt: instant.nullable(),
  source: z.object({ filename: z.string(), sha256: z.string(), pages: z.number().int(), byteSize: z.number().int() }),
  thumbnailAvailable: z.boolean(),
};
const finalization = z.object({ status: z.string(), lastErrorCode: z.string().nullable() }).nullable();

export const envelopeSummaryDto = z.object({
  ...envelopeView,
  progress: z.object({ signers: z.number().int(), signed: z.number().int(), declined: z.number().int() }).optional(),
  finalization: finalization.optional(),
});
export type EnvelopeSummary = z.infer<typeof envelopeSummaryDto>;
export const envelopeListDto = z.object({ items: z.array(envelopeSummaryDto), next: z.string().nullable() });

const signerDto = z.object({
  id: z.string(), name: z.string(), email: z.string(), role: signerRole, order: z.number().int(),
  status: z.enum(['pending', 'notified', 'signed', 'declined']), portalAccessId: z.string().nullable(),
  signedAt: instant.nullable(), declinedAt: instant.nullable(), declineReason: z.string().nullable(),
});
const fieldDto = z.object({
  id: z.string(), signerId: z.string(), page: z.number().int(), type: z.string(),
  x: z.number(), y: z.number(), width: z.number(), height: z.number(), required: z.boolean(),
});
const auditDto = z.object({
  id: z.string(), sequence: z.number().int(), event: z.string(), actorType: z.string(), actorEmail: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable().catch(null), createdAt: instant,
});
/**
 * Where a completed envelope's signed PDF and certificate stand in the Cofre (`readSignVaultArchive`):
 * `queued` while the automatic copy runs, `pending` while no valid case of the client holds it, `archived`
 * when both copies are in. A document id is null when the person cannot open that copy.
 */
export const vaultArchiveDto = z.object({
  status: z.enum(['queued', 'pending', 'archived']), archivedAt: instant.nullable(),
  signedDocumentId: z.string().nullable(), certificateDocumentId: z.string().nullable(),
});
export type VaultArchive = z.infer<typeof vaultArchiveDto>;
export const envelopeDetailDto = z.object({
  ...envelopeView,
  signers: z.array(signerDto), fields: z.array(fieldDto),
  copyRecipients: z.array(z.object({ id: z.string(), name: z.string(), email: z.string() })),
  audit: z.array(auditDto),
  finalization: z.object({ status: z.string(), attempts: z.number().int(), lastErrorCode: z.string().nullable() }).nullable(),
  vaultArchive: vaultArchiveDto.nullable().optional(),
});
export type EnvelopeDetail = z.infer<typeof envelopeDetailDto>;
export type DetailSigner = EnvelopeDetail['signers'][number];
export type AuditEvent = EnvelopeDetail['audit'][number];

/** What PATCH writes: the editor's draft of signers, fields and copies. */
export type DraftSigner = { id: string; name: string; email: string; role: SignerRole; order: number; portalAccessId: string | null };
export type DraftField = { id: string; signerId: string; type: SignFieldType; page: number; x: number; y: number; width: number; height: number; required: boolean };
export type DraftCopy = { id: string; name: string; email: string };
export type DraftLayout = { signers: DraftSigner[]; fields: DraftField[]; copyRecipients: DraftCopy[] };

/** A refusal from the office routes, with the stable code (`signApiError`). */
export class EnvelopeRequestError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) { super(message); this.name = 'EnvelopeRequestError'; }
}

export async function envelopeCall<T>(url: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try { response = await fetch(url, { cache: 'no-store', ...init }); }
  catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new EnvelopeRequestError('NETWORK', 0, 'Sem conexão. Confira a internet e tente de novo.');
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const refusal = z.object({ code: z.string().optional(), error: z.string().optional() }).safeParse(body);
    const code = (refusal.success && refusal.data.code) || `HTTP_${response.status}`;
    throw new EnvelopeRequestError(code, response.status, (refusal.success && refusal.data.error) || 'Não foi possível concluir. Tente novamente.');
  }
  return schema.parse(body);
}

export const envelopeUrl = (id: string, rest = '') => `/api/sign/envelopes/${encodeURIComponent(id)}${rest}`;
export const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export function listEnvelopes(clientId: string, signal?: AbortSignal) {
  return envelopeCall(`/api/sign/envelopes?${new URLSearchParams({ clientId, limit: '100' })}`, envelopeListDto, { signal });
}
export function readEnvelope(id: string, signal?: AbortSignal) {
  return envelopeCall(envelopeUrl(id), envelopeDetailDto, { signal });
}

/** The state an envelope is in, as the office reads it. A finalization that gave up is its own state. */
export type EnvelopeState = EnvelopeStatus | 'failed';
export const envelopeState = (status: EnvelopeStatus, job: { status: string } | null | undefined): EnvelopeState =>
  status === 'finalizing' && job?.status === 'failed' ? 'failed' : status;

export const stateWords: Record<EnvelopeState, { text: string; tone: StatusTone }> = {
  draft: { text: 'Rascunho', tone: ENVELOPE_TONES.draft },
  sent: { text: 'Enviado', tone: ENVELOPE_TONES.sent },
  in_progress: { text: 'Em andamento', tone: ENVELOPE_TONES.in_progress },
  finalizing: { text: 'Selando', tone: ENVELOPE_TONES.finalizing },
  failed: { text: 'Falhou ao selar', tone: ENVELOPE_TONES.failed },
  completed: { text: 'Concluído', tone: ENVELOPE_TONES.completed },
  declined: { text: 'Recusado', tone: ENVELOPE_TONES.declined },
  voided: { text: 'Cancelado', tone: ENVELOPE_TONES.voided },
  expired: { text: 'Vencido', tone: ENVELOPE_TONES.expired },
};

export const roleLabel: Record<SignerRole, string> = { client: 'Cliente', spouse: 'Cônjuge', witness: 'Testemunha', lawyer: 'Advogado', other: 'Outro' };

/** The field types the editor offers; `dropdown` and `radio` have no options to set, so they stay out (B4a). */
export const placeableTypes: SignFieldType[] = ['signature', 'initials', 'name', 'date', 'cpf_cnpj', 'oab', 'text', 'number', 'checkbox'];
export const typeLabel: Record<SignFieldType, string> = {
  signature: 'Assinatura', initials: 'Rubrica', name: 'Nome', date: 'Data', cpf_cnpj: 'CPF ou CNPJ', oab: 'OAB',
  text: 'Texto', number: 'Número', checkbox: 'Caixa', dropdown: 'Resposta', radio: 'Opção',
};

/** A new field's size, as fractions of the page's width; the height follows the page's shape. */
const sizes: Partial<Record<SignFieldType, [number, number]>> = {
  signature: [0.28, 0.075], initials: [0.1, 0.06], checkbox: [0.032, 0.032], number: [0.15, 0.035], date: [0.16, 0.035],
};
export function defaultSize(type: SignFieldType, ratio: number) {
  const [width, height] = sizes[type] ?? [0.24, 0.035];
  return { width, height: Math.min(0.5, height / ratio) };
}
export const MIN_SIZE = 0.012;

/** Keeps a box on its page: positive size, never past an edge (`x + width <= 1`). */
export function clampBox<T extends { x: number; y: number; width: number; height: number }>(box: T): T {
  const width = Math.min(1, Math.max(MIN_SIZE, box.width)), height = Math.min(1, Math.max(MIN_SIZE, box.height));
  const round = (value: number) => Math.round(value * 10_000) / 10_000;
  const w = round(width), h = round(height);
  return { ...box, width: w, height: h, x: round(Math.min(1 - w, Math.max(0, box.x))), y: round(Math.min(1 - h, Math.max(0, box.y))) };
}

/** One hue per signer, by their place in the list; the classes are spelled out for Tailwind. */
const palette = [
  { dot: 'bg-signer-1', text: 'text-signer-1', border: 'border-signer-1', fill: 'bg-signer-1/10', ring: 'ring-signer-1' },
  { dot: 'bg-signer-2', text: 'text-signer-2', border: 'border-signer-2', fill: 'bg-signer-2/10', ring: 'ring-signer-2' },
  { dot: 'bg-signer-3', text: 'text-signer-3', border: 'border-signer-3', fill: 'bg-signer-3/10', ring: 'ring-signer-3' },
  { dot: 'bg-signer-4', text: 'text-signer-4', border: 'border-signer-4', fill: 'bg-signer-4/10', ring: 'ring-signer-4' },
  { dot: 'bg-signer-5', text: 'text-signer-5', border: 'border-signer-5', fill: 'bg-signer-5/10', ring: 'ring-signer-5' },
  { dot: 'bg-signer-6', text: 'text-signer-6', border: 'border-signer-6', fill: 'bg-signer-6/10', ring: 'ring-signer-6' },
] as const;
export type SignerHue = (typeof palette)[number];
export const signerHue = (index: number): SignerHue => palette[((index % palette.length) + palette.length) % palette.length];

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const validEmail = (value: string) => emailPattern.test(value.trim()) && value.trim().length <= 320;
export const signerReady = (signer: DraftSigner) => signer.name.trim().length > 0 && validEmail(signer.email);

/**
 * What PATCH can take now: complete signers with distinct e-mails and their fields, and complete copies.
 * A row still being typed stays on screen and goes up once it is whole.
 */
export function savableLayout(layout: DraftLayout) {
  const emails = new Set<string>();
  const signers = layout.signers.filter(signer => {
    const email = signer.email.trim().toLowerCase();
    if (!signerReady(signer) || emails.has(email)) return false;
    emails.add(email); return true;
  }).map(signer => ({ ...signer, name: signer.name.trim(), email: signer.email.trim().toLowerCase() }));
  const kept = new Set(signers.map(signer => signer.id));
  const copyEmails = new Set<string>();
  const copyRecipients = layout.copyRecipients.filter(copy => {
    const email = copy.email.trim().toLowerCase();
    if (!copy.name.trim() || !validEmail(email) || copyEmails.has(email)) return false;
    copyEmails.add(email); return true;
  }).map(copy => ({ ...copy, name: copy.name.trim(), email: copy.email.trim().toLowerCase() }));
  const fields = layout.fields.filter(field => kept.has(field.signerId)).map(field => clampBox(field));
  const left = layout.signers.length - signers.length + layout.copyRecipients.length - copyRecipients.length;
  return { layout: { signers, fields, copyRecipients }, left };
}

/** The send rule (`sendSignEnvelope`): someone signs, and every signer has a signature field. */
export function sendProblems(layout: DraftLayout, title: string, expiresAt: string | null) {
  const problems: string[] = [];
  if (!title.trim()) problems.push('Dê um título ao envelope.');
  if (!layout.signers.length) problems.push('Inclua quem vai assinar.');
  const incomplete = layout.signers.filter(signer => !signerReady(signer)).length;
  if (incomplete) problems.push(incomplete === 1 ? 'Complete o nome e o e-mail de um signatário.' : `Complete o nome e o e-mail de ${incomplete} signatários.`);
  const emails = layout.signers.map(signer => signer.email.trim().toLowerCase()).filter(Boolean);
  if (new Set(emails).size !== emails.length) problems.push('Dois signatários têm o mesmo e-mail.');
  const holders = new Set(layout.fields.filter(field => field.type === 'signature').map(field => field.signerId));
  const without = layout.signers.filter(signer => !holders.has(signer.id));
  if (without.length) problems.push(without.length === 1
    ? `Falta um campo de assinatura para ${without[0].name.trim() || 'um signatário'}.`
    : `Faltam campos de assinatura para ${without.length} signatários.`);
  if (layout.copyRecipients.some(copy => !copy.name.trim() || !validEmail(copy.email))) problems.push('Complete ou retire a cópia sem nome ou e-mail.');
  if (expiresAt && Date.parse(expiresAt) <= Date.now()) problems.push('O prazo precisa estar no futuro.');
  return problems;
}

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
export const dateTime = (value: string) => dateTimeFormat.format(new Date(value));

/** A deadline as a word in color: red once past, amber in the last two days. */
export function deadlineWords(expiresAt: string | null, closed = false): { text: string; tone: StatusTone } | null {
  if (!expiresAt) return null;
  const end = new Date(expiresAt), hours = (end.getTime() - Date.now()) / 3_600_000;
  const day = end.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', ...(end.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  if (closed) return { text: `Prazo ${day}`, tone: 'muted' };
  if (hours <= 0) return { text: `Prazo terminou em ${day}`, tone: 'danger' };
  if (hours <= 48) return { text: `Vence ${day} às ${end.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`, tone: 'warning' };
  return { text: `Prazo ${day}`, tone: 'muted' };
}

/** A local `datetime-local` value and the instant the server takes, both ways. */
export function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export const fromLocalInput = (value: string) => value ? new Date(value).toISOString() : null;

/** Why a seal failed, in plain words, from the job's code (`SignProcessorCode`). */
export const failureWords: Record<string, string> = {
  SIGN_INPUT_INVALID: 'O PDF ou os dados do envelope não passaram na conferência do selo.',
  SIGN_INPUT_TOO_LARGE: 'O documento passa do tamanho que o selo aceita.',
  SIGN_OBJECT_NOT_FOUND: 'Um arquivo do envelope não foi encontrado no armazenamento.',
  SIGN_OUTPUT_CONFLICT: 'O PDF assinado não pôde ser gravado sem sobrescrever outro arquivo.',
  SIGN_BUSY: 'O serviço que sela os PDFs estava ocupado.',
  SIGN_SEAL_UNAVAILABLE: 'O certificado do selo da Justisia estava indisponível.',
  SIGN_STORAGE_UNAVAILABLE: 'O armazenamento de arquivos não respondeu.',
  SIGN_PROCESSOR_UNAVAILABLE: 'O serviço que sela os PDFs estava fora do ar.',
  SIGN_TIMEOUT: 'O selo demorou mais que o tempo limite.',
  SIGN_PROCESSING_FAILED: 'O selo falhou por um erro inesperado.',
};

type Names = { byId: Map<string, string>; byEmail: Map<string, string> };
export function signerNames(signers: { id: string; name: string; email: string }[]): Names {
  return { byId: new Map(signers.map(signer => [signer.id, signer.name])), byEmail: new Map(signers.map(signer => [signer.email.toLowerCase(), signer.name])) };
}

/** One line of the trail in pt-BR, with no event code, and the color of its mark. */
export function auditLine(event: AuditEvent, names: Names): { text: string; tone: StatusTone } {
  const meta = event.metadata ?? {};
  const signerId = typeof meta.signerId === 'string' ? meta.signerId : null;
  const who = (signerId && names.byId.get(signerId)) || (event.actorEmail && names.byEmail.get(event.actorEmail.toLowerCase())) || event.actorEmail || 'Um signatário';
  const reason = typeof meta.reason === 'string' && meta.reason ? `: ${meta.reason}` : '';
  switch (event.event) {
    case 'created': return { text: 'Rascunho criado', tone: 'muted' };
    case 'sent': return { text: 'Enviado para assinatura', tone: 'muted' };
    case 'code_sent': return { text: `Código de acesso enviado a ${who}`, tone: 'muted' };
    case 'code_verified': return { text: `${who} confirmou o código`, tone: 'muted' };
    case 'code_failed': return { text: `${who} digitou um código errado`, tone: 'warning' };
    case 'consented': return { text: `${who} aceitou assinar eletronicamente`, tone: 'muted' };
    case 'signed': return { text: `${who} assinou`, tone: 'success' };
    case 'declined': return { text: `${who} recusou${reason}`, tone: 'danger' };
    case 'voided': return { text: `Cancelado pelo escritório${reason}`, tone: 'danger' };
    case 'expired': return { text: 'O prazo terminou', tone: 'danger' };
    case 'finalization_failed': {
      const code = typeof meta.code === 'string' ? meta.code : '';
      return { text: `O selo do PDF falhou. ${failureWords[code] ?? ''}`.trim(), tone: 'danger' };
    }
    case 'finalization_retried': return { text: 'Selo pedido de novo pelo escritório', tone: 'muted' };
    case 'completed': return { text: 'PDF assinado e selado', tone: 'success' };
    case 'deleted': return { text: 'Rascunho excluído', tone: 'muted' };
    case 'archived_to_vault': return { text: 'PDF assinado e certificado salvos no Cofre', tone: 'success' };
    default: return { text: 'Registro na trilha de auditoria', tone: 'muted' };
  }
}
