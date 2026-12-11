'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { PlusIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { CanvasRow, CanvasSection, CanvasSectionLink } from '@/components/canvas/canvas-page';
import { SegmentedBar, StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { INSTALLMENT_TONES, QUOTE_TONES, dueTone } from '@/components/canvas/status';
import { EmptyRows, RowsLoading } from '@/components/agenda-rows';
import { FINANCE_PATH, financeHref } from '@/lib/office-routes';
import { invalidateWorkspaceAreas, queryErrorMessage, useCapabilityQuery } from '@/lib/query/workspace-query';
import type { ClientAgreement, HonorarioInstallment } from '@/lib/honorarios/contracts';
import type { FeeQuote } from '@/lib/honorarios/pricing';
import { daysUntil } from '@/components/casos/case-page-model';
import { CreateHonorarioDialog } from './create-dialog';
import { DetailHonorarioDialog } from './detail-dialog';
import { money } from './editor';
import { Failure } from './fields';
import { installmentStatus } from './status';
import { quoteStateWord } from './quote-negotiation';

const UPCOMING = 5;
const shortDate = (day: string) => day.split('-').reverse().slice(0, 2).join('/');
/** "Nova proposta" opens the form with this client chosen; a row opens its proposal. */
const newProposalHref = (clientId: string) => `${FINANCE_PATH}/propostas?nova=1&clientId=${encodeURIComponent(clientId)}`;
const proposalHref = (quoteId: string) => `${FINANCE_PATH}/propostas?proposta=${encodeURIComponent(quoteId)}`;

type Dialog = { kind: 'closed' } | { kind: 'create' } | { kind: 'detail'; agreementId: string };

/** Where an agreement stands, in words and color: late in red, due soon in amber, paid in green. */
function agreementStatus(agreement: ClientAgreement, today: string): { tone: StatusTone; text: string } {
  if (agreement.status === 'cancelled') return { tone: INSTALLMENT_TONES.cancelled, text: 'Cancelado' };
  if (agreement.status === 'settled') return { tone: INSTALLMENT_TONES.received, text: 'Quitado' };
  if (agreement.overdueCents > 0) return { tone: INSTALLMENT_TONES.overdue, text: `${money(agreement.overdueCents)} em atraso` };
  if (!agreement.nextDueOn) return { tone: 'muted', text: 'A receber' };
  const days = daysUntil(agreement.nextDueOn, today);
  return { tone: dueTone(days), text: days === 0 ? 'Próxima parcela vence hoje' : days === 1 ? 'Próxima parcela vence amanhã' : `Próxima parcela em ${shortDate(agreement.nextDueOn)}` };
}

/** A proposal's state with the client, and whether it already became installments. */
function quoteStatus(quote: FeeQuote): { tone: StatusTone; text: string } {
  const billed = quote.billed.length;
  if (billed) return billed >= quote.pricing.components.length ? { tone: 'success', text: 'Parcelas geradas' } : { tone: 'muted', text: 'Parcelas geradas em parte' };
  return { tone: QUOTE_TONES[quote.state], text: quoteStateWord(quote.state) };
}

/**
 * A client's Honorários tab: how this client stands financially at a glance. The sums and the next
 * installments come from `k5_honorarios_list` filtered by the client, the agreements from
 * `k5_honorarios_client` and the proposals from `k5_honorarios_quote_list`.
 */
export function ClientHonorarios({ clientId }: { clientId: string }) {
  const agreements = useCapabilityQuery('k5_honorarios_client', { clientId });
  const upcoming = useCapabilityQuery('k5_honorarios_list', { view: 'pending', clientId, limit: UPCOMING });
  const quotes = useCapabilityQuery('k5_honorarios_quote_list', {});
  const [dialog, setDialog] = useState<Dialog>({ kind: 'closed' });
  const [notice, setNotice] = useState('');
  const opener = useRef<HTMLElement | null>(null);

  function open(agreementId: string) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDialog({ kind: 'detail', agreementId });
  }
  function close() {
    setDialog({ kind: 'closed' });
    requestAnimationFrame(() => { if (opener.current?.isConnected) opener.current.focus(); });
  }
  const refresh = () => invalidateWorkspaceAreas(['honorarios', 'finance']);

  const error = (!agreements.data && agreements.error) || (!upcoming.data && upcoming.error);
  if (error) return <div className="flex flex-wrap items-center gap-3">
    <Failure message={queryErrorMessage(error, 'Não foi possível carregar os honorários deste cliente.')} />
    <Button variant="outline" onClick={refresh}>Tentar novamente</Button>
  </div>;
  // With no agreement, the empty state waits for the proposals so it never flashes before them.
  if (!agreements.data || !upcoming.data || (!agreements.data.agreements.length && quotes.isPending)) return <RowsLoading label="Carregando honorários do cliente" rows={3} />;

  const { today } = agreements.data;
  const fees = agreements.data.agreements;
  const proposals = (quotes.data?.items ?? []).filter(quote => quote.clientId === clientId);
  const { summary } = upcoming.data;
  const financeLink = financeHref('honorarios', { clientId });

  const dialogs = <>
    {dialog.kind === 'create' && <CreateHonorarioDialog clientId={clientId} caseId="" close={close}
      saved={() => { close(); setNotice('Honorário cadastrado.'); refresh(); }} />}
    {dialog.kind === 'detail' && <DetailHonorarioDialog agreementId={dialog.agreementId} today={today} close={close}
      changed={() => { setNotice('Honorário atualizado.'); refresh(); }} />}
  </>;
  const create = <Button onClick={() => { opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setDialog({ kind: 'create' }); }}>
    <PlusIcon aria-hidden="true" />Novo honorário
  </Button>;
  const propose = <Button variant="outline" asChild><Link href={newProposalHref(clientId)}>Nova proposta</Link></Button>;

  if (!fees.length && !proposals.length) return <div className="flex flex-col items-start gap-4">
    <p className="text-[15px] text-muted-foreground">Nenhum honorário com este cliente.</p>
    <div className="flex flex-wrap gap-2">{create}{propose}</div>
    {notice && <p role="status" className="text-[13px] text-muted-foreground">{notice}</p>}
    {dialogs}
  </div>;

  const upcomingCents = Math.max(0, summary.pendingCents - summary.overdueCents);
  const facts: { label: string; cents: number; tone: StatusTone }[] = [
    { label: 'Contratado', cents: summary.totalCents, tone: 'muted' },
    { label: 'Recebido', cents: summary.receivedCents, tone: summary.receivedCents > 0 ? 'success' : 'muted' },
    { label: 'A receber', cents: upcomingCents, tone: 'muted' },
    { label: 'Em atraso', cents: summary.overdueCents, tone: summary.overdueCents > 0 ? 'danger' : 'muted' },
  ];

  return <div className="flex flex-col gap-8 md:gap-10">
    <div className="flex flex-wrap items-center gap-2">
      {create}{propose}
      <Button variant="outline" asChild><Link href={financeLink}>Abrir no Financeiro</Link></Button>
    </div>
    {notice && <p role="status" className="-mt-4 text-[13px] text-muted-foreground">{notice}</p>}

    {summary.totalCents > 0 && <section aria-label="Situação financeira do cliente" className="rounded-4xl bg-canvas px-[26px] pt-[22px] pb-5 max-md:rounded-[24px] max-md:px-5">
      <SegmentedBar className="h-2.5" label={`${money(summary.overdueCents)} em atraso, ${money(upcomingCents)} a receber, ${money(summary.receivedCents)} recebidos`}
        parts={[{ value: summary.overdueCents, tone: 'danger' }, { value: upcomingCents, tone: 'muted' }, { value: summary.receivedCents, tone: 'success' }]} />
      <dl className="mt-4 grid grid-cols-4 gap-3 max-md:grid-cols-2">
        {facts.map(fact => <div key={fact.label} className="flex flex-col-reverse">
          <dt><StatusText tone={fact.tone} className="text-[13px] font-medium">{fact.label}</StatusText></dt>
          <dd className="text-[22px] leading-[1.2] tracking-[-0.015em] tabular-nums max-md:text-lg">{money(fact.cents)}</dd>
        </div>)}
      </dl>
    </section>}

    <CanvasSection title="Próximas parcelas" action={upcoming.data.total > UPCOMING ? <CanvasSectionLink href={financeLink}>Ver todas as {upcoming.data.total}</CanvasSectionLink> : undefined}>
      {upcoming.data.installments.length ? <div className="flex flex-col gap-0.5">
        {upcoming.data.installments.map(row => <UpcomingRow key={row.id} row={row} today={upcoming.data.today} onOpen={() => open(row.agreementId)} />)}
      </div> : <EmptyRows>Nenhuma parcela a receber.</EmptyRows>}
    </CanvasSection>

    <CanvasSection title="Honorários contratados">
      {fees.length ? <div className="flex flex-col gap-0.5">
        {fees.map(fee => {
          const status = agreementStatus(fee, today);
          return <CanvasRow key={fee.id} stacked title={fee.title}
            detail={[fee.origin === 'reimbursement' ? 'Reembolso de custas' : '', fee.caseName, fee.installmentCount === 1 ? 'Parcela única' : `${fee.installmentCount} parcelas`].filter(Boolean).join(', ')}
            meta={<span className="text-sm font-medium text-foreground tabular-nums">{money(fee.totalCents)}</span>}
            status={<StatusText tone={status.tone} className="text-[13px]">{status.text}</StatusText>}
            onClick={() => open(fee.id)} label={`Abrir ${fee.title}`} />;
        })}
      </div> : <EmptyRows>Nenhum honorário contratado.</EmptyRows>}
    </CanvasSection>

    <CanvasSection title="Propostas">
      {quotes.isPending ? <RowsLoading label="Carregando propostas" rows={1} />
        : !quotes.data ? <div className="flex flex-wrap items-center gap-3"><Failure message="Não foi possível carregar as propostas." /><Button variant="outline" onClick={() => void quotes.refetch()}>Tentar novamente</Button></div>
        : proposals.length ? <div className="flex flex-col gap-0.5">
          {proposals.map(quote => {
            const status = quoteStatus(quote);
            return <CanvasRow key={quote.id} stacked href={proposalHref(quote.id)} title={quote.title}
              detail={[quote.caseName ? `Caso ${quote.caseName}` : '', `versão ${quote.version}`].filter(Boolean).join(', ')}
              meta={<span className="text-sm font-medium text-foreground tabular-nums">{money(quote.pricing.totalCents)}</span>}
              status={<StatusText tone={status.tone} className="text-[13px]">{status.text}</StatusText>}
              label={`Abrir a proposta ${quote.title}`} />;
          })}
        </div> : <EmptyRows>Nenhuma proposta para este cliente.</EmptyRows>}
    </CanvasSection>
    {dialogs}
  </div>;
}

function UpcomingRow({ row, today, onOpen }: { row: HonorarioInstallment; today: string; onOpen: () => void }) {
  const which = row.installmentCount === 1 ? 'Parcela única' : `Parcela ${row.number} de ${row.installmentCount}`;
  const status = installmentStatus(row, 'pending', today);
  return <CanvasRow stacked title={`${which}, ${row.title}`}
    detail={[row.caseName, row.receivedCents > 0 ? `recebido ${money(row.receivedCents)}` : ''].filter(Boolean).join(', ')}
    meta={<span className="text-sm font-medium text-foreground tabular-nums">{money(row.pendingCents)}</span>}
    status={<StatusText tone={status.tone} className="text-[13px]">{status.text}</StatusText>}
    onClick={onOpen} label={`Abrir ${row.title}, parcela ${row.number} de ${row.installmentCount}, para cobrar ou registrar o recebimento`} />;
}
