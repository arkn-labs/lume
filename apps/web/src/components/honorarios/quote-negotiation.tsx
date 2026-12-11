'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { officeNegotiationDto, type OfficeNegotiation } from '@/lib/honorarios/negotiation-contracts';
import type { FeeQuote } from '@/lib/honorarios/pricing';
import { proposalDay } from '@/lib/honorarios/quote-document';
import { queryErrorMessage, WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { READ_REQUEST_HEADER } from '@/lib/query/write-requests';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { QUOTE_TONES } from '@/components/canvas/status';
import { CanvasSection } from '@/components/canvas/canvas-page';
import { RowsLoading } from '@/components/agenda-rows';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { money } from './editor';
import { Facts, Failure, Field } from './fields';

/*
 * A proposal between the office and its client: sending a version to the client's portal, the
 * conversation that follows (versions sent, messages of each side, the answer that closed it), the
 * record of the acceptance, and the office's reply. The server (lib/honorarios/quote-negotiation.ts)
 * decides every step again under the proposal's lock; `actions` only says what to offer here.
 */

const dateTime = (instant: string) => new Date(instant).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const shortDay = (instant: string) => new Date(instant).toLocaleDateString('pt-BR');
export const negotiationKey = (quoteId: string) => [...WORKSPACE_KEY, 'fee-quotes', 'negotiation', quoteId] as const;

async function negotiationCall(quoteId: string, init?: RequestInit) {
  const response = await fetch(`/api/honorarios/${encodeURIComponent(quoteId)}/negotiation`, { cache: 'no-store', ...init });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const failure = z.object({ error: z.string() }).safeParse(body);
    throw new Error(response.status === 401 ? 'Sua sessão expirou. Entre novamente para continuar.' : failure.success ? failure.data.error : 'Não foi possível concluir. Tente novamente.');
  }
  return officeNegotiationDto.parse(body);
}
const post = (quoteId: string, input: Record<string, unknown>) =>
  negotiationCall(quoteId, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });

export function useNegotiation(quoteId: string) {
  return useQuery({ queryKey: negotiationKey(quoteId), queryFn: ({ signal }) => negotiationCall(quoteId, { signal, headers: { [READ_REQUEST_HEADER]: '1' } }) });
}

/** Where a proposal stands, as the office reads it: one word for the lists, one sentence for the page. */
export function quoteStateWord(state: FeeQuote['state']) {
  return { draft: 'Rascunho', sent: 'Enviada', negotiating: 'Em negociação', accepted: 'Aceita', declined: 'Recusada', expired: 'Expirada', withdrawn: 'Retirada' }[state];
}
export function quoteStateLine(quote: Pick<FeeQuote, 'state' | 'sentVersion' | 'sentAt' | 'sentValidUntil' | 'acceptedVersion'>): { tone: StatusTone; text: string } {
  const tone = QUOTE_TONES[quote.state];
  const valid = quote.sentValidUntil ? ` Válida até ${proposalDay(quote.sentValidUntil)}.` : '';
  switch (quote.state) {
    case 'draft': return { tone, text: 'Rascunho. Ainda não foi enviada ao cliente.' };
    case 'sent': return { tone, text: `Enviada ao cliente${quote.sentAt ? ` em ${shortDay(quote.sentAt)}` : ''}, versão ${quote.sentVersion}. Aguardando o cliente.${valid}` };
    case 'negotiating': return { tone, text: 'O cliente respondeu. É a sua vez.' };
    case 'accepted': return { tone, text: `Aceita pelo cliente, versão ${quote.acceptedVersion ?? quote.sentVersion}.` };
    case 'declined': return { tone, text: 'Recusada pelo cliente.' };
    case 'expired': return { tone, text: `Venceu em ${proposalDay(quote.sentValidUntil!)}. Envie uma nova versão para o cliente poder aceitar.` };
    case 'withdrawn': return { tone, text: 'Retirada por você. O cliente não a vê mais.' };
  }
}

function eventLine(event: OfficeNegotiation['events'][number], clientName: string) {
  switch (event.kind) {
    case 'sent': return `${event.authorName} enviou a versão ${event.version}`;
    case 'office_message': return event.authorName;
    case 'withdrawn': return `${event.authorName} retirou a proposta`;
    case 'client_message': return `${clientName} respondeu sobre a versão ${event.version}`;
    case 'accepted': return `${clientName} aceitou a versão ${event.version}`;
    case 'declined': return `${clientName} recusou a proposta`;
  }
}

/** The section "Com o cliente" of a proposal: the conversation, the acceptance and the reply. */
export function NegotiationSection({ quote, changed }: { quote: FeeQuote; changed: (next: OfficeNegotiation) => void }) {
  const negotiation = useNegotiation(quote.id);
  if (negotiation.isPending) return <CanvasSection title="Com o cliente"><RowsLoading label="Carregando a negociação" rows={2} /></CanvasSection>;
  if (!negotiation.data) return <CanvasSection title="Com o cliente">
    <div className="flex flex-wrap items-center gap-3">
      <Failure message={queryErrorMessage(negotiation.error, 'Não foi possível carregar a negociação.')} />
      <Button variant="outline" onClick={() => void negotiation.refetch()}>Tentar novamente</Button>
    </div>
  </CanvasSection>;
  const data = negotiation.data;
  if (!data.events.length) return null;
  return <CanvasSection title="Com o cliente">
    <div className="flex min-w-0 flex-col gap-8">
      <ol className="flex min-w-0 flex-col gap-5" aria-label="Passos da negociação">
        {data.events.map(event => {
          const client = event.author === 'client';
          return <li key={event.id} className={cn('flex max-w-[64ch] min-w-0 flex-col gap-1.5', client || 'self-end items-end')}>
            <p className="text-[13px] text-muted-foreground">
              <StatusText tone={event.kind === 'accepted' ? 'success' : event.kind === 'declined' ? 'danger' : 'muted'} className="text-[13px]">{eventLine(event, data.clientName)}</StatusText>
              <span className="tabular-nums">, {dateTime(event.at)}</span>
            </p>
            {(event.body || event.proposedTotalCents || event.proposedPaymentTerms) && <div className={cn('flex min-w-0 flex-col gap-2 text-[14.5px] leading-relaxed', !client && 'rounded-[20px] bg-muted px-4 py-3')}>
              {event.body && <p className="break-words whitespace-pre-wrap">{event.body}</p>}
              {event.proposedTotalCents && <p><span className="text-muted-foreground">Total que o cliente propõe: </span><span className="tabular-nums">{money(event.proposedTotalCents)}</span></p>}
              {event.proposedPaymentTerms && <p className="break-words whitespace-pre-wrap"><span className="text-muted-foreground">Condições que o cliente propõe: </span>{event.proposedPaymentTerms}</p>}
            </div>}
          </li>;
        })}
      </ol>
      {data.acceptance && <section aria-label="Registro do aceite" className="flex flex-col gap-3">
        <h3 className="text-[15px] font-medium">Registro do aceite</h3>
        <Facts items={[
          ['Aceita por', <span key="who" className="font-sans">{data.acceptance.signerName}, {data.acceptance.signerEmail}</span>],
          ['Quando', dateTime(data.acceptance.acceptedAt)],
          ['Versão', String(data.acceptance.version)],
          ['IP', data.acceptance.signerIp ?? 'Não registrado'],
          ['Navegador', <span key="ua" className="block max-w-[40ch] truncate font-sans" title={data.acceptance.signerUserAgent ?? undefined}>{data.acceptance.signerUserAgent ?? 'Não registrado'}</span>],
          ['SHA-256 da versão', <span key="hash" className="break-all">{data.acceptance.contentSha256}</span>],
        ]} />
        <p className="max-w-[64ch] text-[13px] text-muted-foreground">Aceite eletrônico simples, sem certificado ICP-Brasil. Para gerar parcelas, use os componentes abaixo; para colher assinatura, envie a proposta num envelope.</p>
      </section>}
      {data.actions.reply && <ReplyForm quoteId={quote.id} changed={changed} />}
    </div>
  </CanvasSection>;
}

function ReplyForm({ quoteId, changed }: { quoteId: string; changed: (next: OfficeNegotiation) => void }) {
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  async function reply(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !body.trim()) return;
    if (attempt.current?.body !== body) attempt.current = { body, key: crypto.randomUUID() };
    setBusy(true); setError('');
    try { changed(await post(quoteId, { operation: 'reply', body, idempotencyKey: attempt.current.key })); setBody(''); attempt.current = null; }
    catch (cause) { setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Não foi possível enviar. Tente novamente.'); }
    finally { setBusy(false); }
  }
  return <form onSubmit={event => void reply(event)} className="flex max-w-2xl min-w-0 flex-col gap-3">
    <Field label="Responder ao cliente">{id => <Textarea id={id} className="min-h-24" maxLength={4000} value={body} disabled={busy} onChange={event => setBody(event.target.value)} />}</Field>
    <p className="text-[12.5px] text-muted-foreground">Para mudar valores ou condições, revise a proposta e envie a nova versão.</p>
    <Failure message={error} />
    <Button type="submit" variant="outline" className="self-start" disabled={busy || !body.trim()}>{busy ? 'Enviando…' : 'Enviar resposta'}</Button>
  </form>;
}

/**
 * "Enviar ao cliente": the version on screen goes to the client's portal. Without portal access the
 * dialog says so and leads to the client's page, where access is granted; it never grants it here.
 */
export function SendDialog({ quote, open, close, sent }: { quote: FeeQuote; open: boolean; close: () => void; sent: (next: OfficeNegotiation) => void }) {
  const negotiation = useNegotiation(quote.id);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useRef<string | null>(null);
  const data = negotiation.data;
  const portal = data?.portal.state;
  const reachable = portal === 'active' || portal === 'invited';
  const validUntil = quote.pricing.terms.validUntil ?? null;
  async function send() {
    if (busy) return;
    key.current ??= crypto.randomUUID();
    setBusy(true); setError('');
    try { sent(await post(quote.id, { operation: 'send', version: quote.version, ...(message.trim() ? { message: message.trim() } : {}), idempotencyKey: key.current })); key.current = null; setMessage(''); }
    catch (cause) { setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Não foi possível enviar. Tente novamente.'); }
    finally { setBusy(false); }
  }
  const resend = (data?.sentVersion ?? 0) > 0;
  return <Dialog open={open} onOpenChange={next => { if (!next && !busy) close(); }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{resend ? `Enviar a versão ${quote.version} ao cliente` : 'Enviar ao cliente'}</DialogTitle>
        <DialogDescription>{quote.clientName ?? 'O cliente'} lê a proposta no portal do cliente e pode aceitar, responder com os pontos dele ou recusar.</DialogDescription>
      </DialogHeader>
      {negotiation.isPending ? <RowsLoading label="Conferindo o portal do cliente" rows={1} />
        : !data ? <Failure message={queryErrorMessage(negotiation.error, 'Não foi possível conferir o portal do cliente.')} />
        : !reachable ? <div className="flex flex-col items-start gap-3">
          <p className="text-[14.5px] leading-relaxed">{portal === 'expired' ? `O convite de ${quote.clientName ?? 'cliente'} para o portal expirou.` : portal === 'revoked' ? `O acesso de ${quote.clientName ?? 'cliente'} ao portal está desativado.` : `${quote.clientName ?? 'Este cliente'} ainda não tem acesso ao portal.`} Libere o acesso na página do cliente e volte para enviar.</p>
          <Button asChild variant="outline"><Link href={data.portal.href}>Abrir o acesso ao portal</Link></Button>
        </div>
        : <div className="flex flex-col gap-4">
          <Facts items={[
            ['Versão', String(quote.version)],
            ['Total', <span key="total" className="font-sans tabular-nums">{money(quote.pricing.totalCents)}</span>],
            ['Válida até', validUntil ? proposalDay(validUntil) : 'Sem data'],
          ]} />
          {portal === 'invited' && <p className="text-[13.5px] text-warning-ink">O cliente ainda não aceitou o convite do portal. Ele vê a proposta quando entrar.</p>}
          <Field label="Mensagem para o cliente (opcional)">{id => <Textarea id={id} className="min-h-20" maxLength={4000} value={message} disabled={busy} onChange={event => setMessage(event.target.value)} />}</Field>
          <Failure message={error} />
        </div>}
      <DialogFooter>
        <Button variant="ghost" disabled={busy} onClick={close}>Cancelar</Button>
        {reachable && <Button disabled={busy} onClick={() => void send()}>{busy ? 'Enviando…' : 'Enviar ao cliente'}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

/** Withdrawal asks first: the client stops seeing the proposal and can no longer accept it. */
export async function withdrawQuote(quoteId: string) {
  return post(quoteId, { operation: 'withdraw', idempotencyKey: crypto.randomUUID() });
}
