/*
 * Where a fee proposal stands between the office and its client, as pure rules the server applies
 * under the proposal's row lock (`quote-negotiation.ts`) and the screens read to know what to offer.
 *
 * draft ─ send ─▶ sent ─ client answers ─▶ negotiating ─ office sends a new version or replies ─▶ sent …
 *                  │                          │
 *                  ├─ client accepts ─▶ accepted (locked)
 *                  ├─ client declines ─▶ declined
 *                  └─ office withdraws ─▶ withdrawn
 *
 * "Expired" is never stored: it is a proposal with the client (sent or negotiating) whose sent
 * version's validity has passed. It cannot be accepted; the office sends a new version to revive it.
 * Accepted, declined and withdrawn end the negotiation.
 */

export const quoteStatuses = ['draft', 'sent', 'negotiating', 'accepted', 'declined', 'withdrawn'] as const;
export type QuoteStatus = typeof quoteStatuses[number];
export const quoteStates = [...quoteStatuses, 'expired'] as const;
export type QuoteState = typeof quoteStates[number];

export type QuoteAction = 'edit' | 'send' | 'office_message' | 'withdraw' | 'client_message' | 'accept' | 'decline';

/** What the rules know of a proposal: its stored status, the version with the client and the latest saved one. */
export type QuotePosition = {
  status: QuoteStatus;
  /** The version the client has; null while a draft. */
  sentVersion: number | null;
  /** The validity of the version the client has (YYYY-MM-DD), or null when it has none. */
  sentValidUntil: string | null;
  latestVersion: number;
};

export type Refusal = { ok: false; code: 'CONFLICT' | 'INVALID'; message: string };
export type Outcome = { ok: true; status: QuoteStatus } | Refusal;

const withClient = (status: QuoteStatus) => status === 'sent' || status === 'negotiating';
const day = (iso: string) => iso.split('-').reverse().join('/');

/** The state a person reads: the stored status, or "expired" for one with the client past its validity. */
export function quoteState(status: QuoteStatus, sentValidUntil: string | null, today: string): QuoteState {
  return withClient(status) && sentValidUntil !== null && sentValidUntil < today ? 'expired' : status;
}

/** Whose move it is, for the lists: the client's while sent, the office's once the client answered. */
export function waitingOn(state: QuoteState): 'client' | 'office' | null {
  return state === 'sent' ? 'client' : state === 'negotiating' || state === 'expired' ? 'office' : null;
}

const refuse = (message: string, code: Refusal['code'] = 'CONFLICT'): Refusal => ({ ok: false, code, message });

/** The terminal states, in the words of the side that reads them. */
function ended(status: QuoteStatus, side: 'office' | 'client'): Refusal | null {
  if (status === 'accepted') return refuse(side === 'office' ? 'O cliente aceitou esta proposta. Ela não muda mais.' : 'Você já aceitou esta proposta.');
  if (status === 'declined') return refuse(side === 'office' ? 'O cliente recusou esta proposta. Para negociar de novo, crie uma nova proposta.' : 'Você recusou esta proposta.');
  if (status === 'withdrawn') return refuse(side === 'office' ? 'Você retirou esta proposta. Para negociar de novo, crie uma nova proposta.' : 'O escritório retirou esta proposta.');
  return null;
}

/**
 * The next status after `action`, or why it is refused. `version` is the version the action names
 * (the one to send, or the one the client accepts); `validUntil` the validity of the version to send.
 */
export function nextStatus(position: QuotePosition, action: QuoteAction, today: string, target: { version?: number; validUntil?: string | null } = {}): Outcome {
  const { status } = position;
  switch (action) {
    case 'edit':
      return status === 'accepted' ? refuse('O cliente aceitou esta proposta. Ela não muda mais; para outro acordo, crie uma nova proposta.') : { ok: true, status };
    case 'send': {
      const stop = ended(status, 'office'); if (stop) return stop;
      if (target.version !== position.latestVersion) return refuse('A proposta mudou. Abra a versão atual antes de enviar.');
      if (target.validUntil && target.validUntil < today) return refuse(`A validade desta versão terminou em ${day(target.validUntil)}. Revise a proposta com uma nova data em "Válida até".`, 'INVALID');
      if (withClient(status) && position.sentVersion === target.version) return refuse('O cliente já tem esta versão. Para mudar a proposta, revise e envie a nova versão.');
      return { ok: true, status: 'sent' };
    }
    case 'office_message': {
      const stop = ended(status, 'office'); if (stop) return stop;
      if (status === 'draft') return refuse('Envie a proposta ao cliente antes de escrever para ele sobre ela.');
      return { ok: true, status: 'sent' };
    }
    case 'withdraw': {
      const stop = ended(status, 'office'); if (stop) return stop;
      if (status === 'draft') return refuse('A proposta ainda não foi enviada ao cliente.');
      return { ok: true, status: 'withdrawn' };
    }
    case 'client_message': {
      const stop = ended(status, 'client'); if (stop) return stop;
      if (status === 'draft') return refuse('Proposta não encontrada.');
      return { ok: true, status: 'negotiating' };
    }
    case 'accept': {
      const stop = ended(status, 'client'); if (stop) return stop;
      if (status === 'draft') return refuse('Proposta não encontrada.');
      if (target.version !== position.sentVersion) return refuse('O escritório enviou uma versão mais nova desta proposta. Leia a versão atual antes de aceitar.');
      if (quoteState(status, position.sentValidUntil, today) === 'expired') return refuse(`Esta proposta valia até ${day(position.sentValidUntil!)}. Peça ao escritório uma nova versão.`);
      return { ok: true, status: 'accepted' };
    }
    case 'decline': {
      const stop = ended(status, 'client'); if (stop) return stop;
      if (status === 'draft') return refuse('Proposta não encontrada.');
      return { ok: true, status: 'declined' };
    }
  }
}

/** The actions the office has on a proposal now, for the screen; the server decides again. */
export function officeActions(position: QuotePosition, today: string, latestValidUntil: string | null) {
  const can = (action: QuoteAction, target?: { version?: number; validUntil?: string | null }) => nextStatus(position, action, today, target).ok;
  return {
    send: can('send', { version: position.latestVersion, validUntil: latestValidUntil }),
    reply: can('office_message'),
    withdraw: can('withdraw'),
    edit: can('edit'),
  };
}

/** JSON with its object keys sorted, so the same content always hashes the same. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter(key => (value as Record<string, unknown>)[key] !== undefined).sort()
      .map(key => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/** The words of the client's acceptance, stored with it word for word. */
export const PROPOSAL_ACCEPTANCE_TEXT = 'Li a proposta de honorários e concordo com o escopo, os valores e as condições de pagamento desta versão. Declaro que este nome digitado me identifica e que este aceite eletrônico vale como minha concordância com a proposta.';
