'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from '@/components/lume/canvas-navigation';
import { ArrowLeftIcon, DownloadSimpleIcon, FileTextIcon, PaperPlaneTiltIcon, PlusIcon, WalletIcon } from '@/components/ui/icons';
import { CanvasHeader, CanvasPage, CanvasRow, CanvasSection } from '@/components/canvas/canvas-page';
import { CanvasTrail, StatusText } from '@/components/canvas/canvas-controls';
import { QUOTE_TONES } from '@/components/canvas/status';
import { SearchField } from '@/components/agenda-filters';
import { EmptyRows, RowsLoading } from '@/components/agenda-rows';
import { financeHref } from '@/lib/office-routes';
import { VersionTabs } from '@/components/version-tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { MoreButton } from '@/components/ui/more-button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { feeQuoteDto, feeQuoteListDto, type FeeQuote, type FeePricing } from '@/lib/honorarios/pricing';
import { proposalDay } from '@/lib/honorarios/quote-document';
import { savedCalculation, type SavedCalculation } from '@/lib/calc/contracts';
import { calcCall } from '@/components/calc/form';
import { honorariosCall } from './client';
import { useQuery } from '@tanstack/react-query';
import { invalidateWorkspaceAreas, queryErrorMessage, WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { Facts, Field, Failure } from './fields';
import { money, parseAmount } from './editor';
import { QuoteEditor, type QuotePreset } from './quote-editor';
import { NegotiationSection, SendDialog, quoteStateLine, quoteStateWord, useNegotiation, withdrawQuote } from './quote-negotiation';

/*
 * Propostas, under Financeiro. The list shows each proposal's client, its total, its validity and
 * where it stands with the client, in the status colors (DESIGN.md, Meaningful color). A proposal
 * opens with what the client gets ("Enviar ao cliente" leads while there is a version to send), the
 * conversation with the client, the composition and the installments it may generate.
 *
 * The address carries what to open: `?proposta=<id>` a proposal (from the client's page and the
 * notifications), `?nova=1` the form, with `clientId` and `caseId` already chosen, and
 * `calculationId` and `version` a calculation's total as the base.
 */
export function FeeQuotePanel() {
  const params = useSearchParams();
  const [active, setActive] = useState<FeeQuote | null>(null);
  const [editing, setEditing] = useState(() => params.get('nova') === '1' && !params.get('proposta'));
  const [preset, setPreset] = useState<QuotePreset>(() => ({ clientId: params.get('clientId') ?? '', caseId: params.get('caseId') ?? '' }));
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [calculation, setCalculation] = useState<SavedCalculation | null>(null);
  const [loadingVersion, setLoadingVersion] = useState(false);
  const calculationId = params.get('calculationId');
  const calculationVersion = params.get('version');
  const linked = params.get('proposta');
  // The address can change while the page stays open (a notification, the client's page): follow it.
  const address = params.toString();
  const [read, setRead] = useState(address);
  if (address !== read) {
    setRead(address);
    if (params.get('nova') === '1' && !linked) { setActive(null); setCalculation(null); setPreset({ clientId: params.get('clientId') ?? '', caseId: params.get('caseId') ?? '' }); setEditing(true); }
  }
  const quotesQuery = useQuery({ queryKey: [...WORKSPACE_KEY, 'fee-quotes'], queryFn: ({ signal }) => honorariosCall('quote-list', {}, feeQuoteListDto, signal) });
  const quotes: FeeQuote[] | null = quotesQuery.data?.items ?? null;
  const listError = !quotes && quotesQuery.error ? queryErrorMessage(quotesQuery.error, 'Não foi possível carregar.') : '';
  useEffect(() => {
    if (!calculationId) return;
    const controller = new AbortController();
    void calcCall('get', { id: calculationId, version: calculationVersion ? Number(calculationVersion) : undefined }, savedCalculation, controller.signal).then(value => { setCalculation(value); setEditing(true); }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Não foi possível importar a base.'); });
    return () => controller.abort();
  }, [calculationId, calculationVersion]);
  useEffect(() => {
    if (!linked) return;
    const controller = new AbortController();
    void honorariosCall('quote-get', { id: linked }, feeQuoteDto, controller.signal).then(quote => openingVersion(quote, controller.signal))
      .then(quote => { setEditing(false); setError(''); setActive(quote); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Não foi possível abrir a proposta.'); });
    return () => controller.abort();
  }, [linked]);

  const open = async (quote: FeeQuote) => setActive(await openingVersion(quote));
  const refresh = () => invalidateWorkspaceAreas(['honorarios']);
  const save = (quote: FeeQuote) => { setActive(quote); setCalculation(null); setEditing(false); refresh(); };
  async function openVersion(id: string, version: number) {
    setLoadingVersion(true); setError('');
    try { setActive(await honorariosCall('quote-get', { id, version }, feeQuoteDto)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível abrir a versão.'); }
    finally { setLoadingVersion(false); }
  }
  const toList = () => { setActive(null); setEditing(false); setError(''); };

  if (editing) return <CanvasPage className="gap-6 md:gap-8">
    <div className="flex flex-col gap-3">
      <QuoteBack onClick={() => (active ? setEditing(false) : toList())} />
      <CanvasHeader eyebrow={active ? `Revisão da versão ${active.version}` : calculation ? `Base trazida do cálculo ${calculation.title}` : undefined} title={active ? <span className="break-words">{active.title}</span> : 'Nova proposta'} />
    </div>
    <Failure message={error} />
    <QuoteEditor key={active?.id ?? calculation?.id ?? `new:${preset.clientId}:${preset.caseId}`} seed={active} calculation={calculation} preset={preset} saved={save} back={() => (active ? setEditing(false) : toList())} />
  </CanvasPage>;
  if (active) return <QuoteDetail quote={active} error={error} loadingVersion={loadingVersion} back={toList} edit={() => setEditing(true)}
    openVersion={version => void openVersion(active.id, version)}
    reload={async () => { try { await open(await honorariosCall('quote-get', { id: active.id }, feeQuoteDto)); refresh(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a proposta.'); } }} />;

  const needle = fold(query.trim());
  const shown = quotes && needle ? quotes.filter(quote => fold(`${quote.title} ${quote.clientName ?? ''}`).includes(needle)) : quotes;
  return <>
    <CanvasTrail back={{ label: 'Financeiro', href: financeHref('honorarios') }} icon={<WalletIcon aria-hidden="true" />} current="Propostas" />
    <CanvasPage width="wide" className="md:gap-5 md:pt-8">
      <CanvasHeader title="Propostas" actions={<div className="flex items-center gap-2"><SearchField label="Procurar propostas" value={query} onChange={setQuery} className="max-sm:hidden md:w-52" /><Button onClick={() => { setActive(null); setCalculation(null); setPreset({ clientId: '', caseId: '' }); setEditing(true); }}><PlusIcon aria-hidden="true" className="size-3.5" />Nova proposta</Button></div>} />
      <div className="sm:hidden"><SearchField label="Procurar propostas" value={query} onChange={setQuery} className="w-full" /></div>
      {(error || listError) && <div className="flex flex-wrap items-center gap-3"><Failure message={error || listError} /><Button variant="outline" onClick={() => { setError(''); void quotesQuery.refetch(); }}>Tentar novamente</Button></div>}
      {shown === null ? !error && !listError && <RowsLoading label="Carregando propostas" rows={3} />
        : quotes?.length === 0 ? <EmptyRows>Nenhuma proposta ainda. Crie a primeira em Nova proposta.</EmptyRows>
        : shown.length === 0 ? <EmptyRows>Nenhuma proposta com esse título ou cliente.</EmptyRows>
        : <div className="flex flex-col gap-0.5">{shown.map(quote => <QuoteRow key={quote.id} quote={quote} onOpen={() => void open(quote).catch(cause => setError(cause instanceof Error ? cause.message : 'Não foi possível abrir a proposta.'))} />)}</div>}
      {/* Who can see the amounts is not a footnote to drop: say it once, quietly. */}
      <p className="text-[12.5px] text-muted-foreground">Propostas são só suas até você enviar uma ao cliente. Gerar parcelas num caso deixa os valores visíveis para quem participa dele.</p>
    </CanvasPage>
  </>;
}

/** A proposal the client accepted opens on the version they accepted: that is the one that becomes installments. */
async function openingVersion(quote: FeeQuote, signal?: AbortSignal) {
  return quote.acceptedVersion && quote.acceptedVersion !== quote.version
    ? honorariosCall('quote-get', { id: quote.id, version: quote.acceptedVersion }, feeQuoteDto, signal) : quote;
}

/** One proposal in the list: its client, its validity, the total and where it stands, in color. */
function QuoteRow({ quote, onOpen }: { quote: FeeQuote; onOpen: () => void }) {
  const validity = quote.sentValidUntil ?? quote.pricing.terms.validUntil ?? null;
  const detail = [quote.clientName, quote.caseName ? `caso ${quote.caseName}` : '', validity && quote.state !== 'accepted' && quote.state !== 'declined' && quote.state !== 'withdrawn' ? `válida até ${proposalDay(validity)}` : ''].filter(Boolean).join(', ');
  return <CanvasRow stacked icon={<FileTextIcon />} title={quote.title} detail={detail || `Versão ${quote.version}`}
    meta={<span className="text-sm font-medium text-foreground tabular-nums">{money(quote.pricing.totalCents)}</span>}
    status={<StatusText tone={QUOTE_TONES[quote.state]} className="text-[13px]">{quoteStateWord(quote.state)}</StatusText>}
    onClick={onOpen} label={`Abrir ${quote.title}, ${quoteStateWord(quote.state)}`} />;
}

/** Case- and accent-insensitive text for the search. */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');

function QuoteBack({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick}
    className="-ml-1.5 inline-flex h-11 items-center gap-1 self-start rounded-sm px-1.5 text-[13px] text-muted-foreground transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring md:h-[26px]">
    <ArrowLeftIcon aria-hidden="true" className="size-3.5" />Propostas
  </button>;
}

/**
 * One proposal: where it stands with the client, "Enviar ao cliente" while there is a version to
 * send, the conversation with the client, the composition and the installments of each component.
 */
function QuoteDetail({ quote, error, loadingVersion, back, edit, openVersion, reload }: {
  quote: FeeQuote; error: string; loadingVersion: boolean; back: () => void; edit: () => void;
  openVersion: (version: number) => void; reload: () => Promise<void>;
}) {
  const negotiation = useNegotiation(quote.id);
  const [sending, setSending] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const latest = quote.version === quote.latestVersion;
  const billable = quote.acceptedVersion ?? quote.latestVersion;
  const actions = negotiation.data?.actions;
  const line = quoteStateLine(quote);
  const eyebrow = [quote.clientName, quote.caseName ? `caso ${quote.caseName}` : ''].filter(Boolean).join(', ');
  const canSend = latest && Boolean(actions?.send);
  const afterNegotiation = async (message: string) => { setNotice(message); await reload(); };

  return <CanvasPage className="gap-6 md:gap-8">
    <div className="flex flex-col gap-3">
      <QuoteBack onClick={back} />
      <CanvasHeader eyebrow={eyebrow || undefined} title={<span className="break-words">{quote.title}</span>}
        actions={<>
          {canSend && <Button onClick={() => setSending(true)}><PaperPlaneTiltIcon aria-hidden="true" />Enviar ao cliente</Button>}
          <Button variant="outline" disabled={loadingVersion || quote.billed.length > 0 || !latest || actions?.edit === false} onClick={edit}>Revisar proposta</Button>
          <Button asChild variant="outline"><a href={`/api/honorarios/${quote.id}/proposal?format=pdf&version=${quote.version}`}><DownloadSimpleIcon aria-hidden="true" />Baixar PDF</a></Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><MoreButton label="Mais ações da proposta" /></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild><a href={`/api/honorarios/${quote.id}/proposal?format=json&version=${quote.version}`}><DownloadSimpleIcon aria-hidden="true" />Baixar dados da proposta</a></DropdownMenuItem>
              {actions?.withdraw && <DropdownMenuItem onSelect={() => setWithdrawing(true)}>Retirar a proposta do portal</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </>} />
      <StatusText tone={line.tone} className="text-[13.5px]">{line.text}</StatusText>
    </div>
    <Failure message={error || actionError} />
    {notice && <p role="status" className="-mt-3 text-[13.5px] text-muted-foreground">{notice}</p>}
    {quote.latestVersion > 1 && <VersionTabs label="Versões da proposta" latest={quote.latestVersion} current={quote.version} onSelect={openVersion} />}
    {!latest && <p className="text-[13.5px] text-muted-foreground">{quote.version === quote.acceptedVersion ? `Esta é a versão que o cliente aceitou. A versão ${quote.latestVersion} foi salva depois e não foi enviada.` : quote.version === quote.sentVersion ? 'Esta é a versão que está com o cliente.' : 'Versão anterior, guardada como histórico.'}</p>}

    <NegotiationSection quote={quote} changed={() => void afterNegotiation('Resposta enviada ao cliente.')} />

    <CanvasSection title="Composição">
      <PricingSummary pricing={quote.pricing} />
    </CanvasSection>

    <CanvasSection title="Parcelas">
      <p className="-mt-2 max-w-[62ch] text-[13.5px] text-muted-foreground">{quote.acceptedVersion ? 'O aceite do cliente não cria parcelas. Gere as de cada componente quando for cobrar.' : 'Registre a contratação ou o êxito de cada componente para gerar as parcelas a receber.'}</p>
      <div className="flex flex-col gap-6">{quote.pricing.components.map((component, index) => {
        const billed = quote.billed.find(item => item.component === index);
        return <section key={index} aria-label={component.label} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-3"><h3 className="text-sm font-medium">{component.label}</h3><span className="text-[13.5px] tabular-nums">{money(component.totalCents)}{component.due === 'success' ? <span className="ml-1 text-xs text-muted-foreground">estimados</span> : ''}</span></div>
          {billed ? <p className="text-[13.5px] text-muted-foreground">Parcelas geradas: <span className="text-foreground tabular-nums">{money(billed.amountCents)}</span>. <Link className="text-foreground underline decoration-control-edge underline-offset-4 hover:decoration-current" href={financeHref('honorarios', { agreementId: billed.agreementId })}>Abrir recebimentos</Link></p>
            : quote.version === billable && <BillComponent quote={quote} index={index} saved={() => void reload()} />}
        </section>;
      })}</div>
    </CanvasSection>

    <SendDialog quote={quote} open={sending} close={() => setSending(false)} sent={() => { setSending(false); void afterNegotiation(`Versão ${quote.version} enviada ao cliente.`); }} />
    <AlertDialog open={withdrawing} onOpenChange={setWithdrawing}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Retirar a proposta do portal?</AlertDialogTitle>
          <AlertDialogDescription>O cliente deixa de ver o conteúdo e o PDF e não pode mais aceitar. A conversa fica guardada. Para negociar de novo, crie outra proposta.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={() => {
            setActionError('');
            void withdrawQuote(quote.id).then(() => afterNegotiation('Proposta retirada do portal.'))
              .catch(cause => setActionError(cause instanceof Error ? cause.message : 'Não foi possível retirar a proposta.'));
          }}>Retirar a proposta</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </CanvasPage>;
}

/** How the fees were formed, for the office: totals, each component's method, the texts, the OAB reference and the warnings. */
export function PricingSummary({ pricing }: { pricing: FeePricing }) {
  const terms = pricing.terms;
  return <section aria-label="Formação dos honorários" className="flex min-w-0 flex-col gap-4">
    <Facts items={[['Contratação', money(pricing.contractedCents)], ['Êxito estimado', money(pricing.contingentCents)], ['Total estimado', money(pricing.totalCents)], ...(terms.validUntil ? [['Válida até', proposalDay(terms.validUntil)] as const] : [])]} />
    <div className="flex flex-col gap-2 text-[13.5px]">
      {pricing.components.map((item, index) => <p key={index}>{item.label}: <span className="text-muted-foreground">{item.formula}</span> = <span className="tabular-nums">{money(item.totalCents)}</span>.</p>)}
      <p className="whitespace-pre-wrap text-muted-foreground">{terms.scope}</p>
      <p className="whitespace-pre-wrap text-muted-foreground">{terms.paymentTerms}</p>
      {terms.clientNotes && <p className="whitespace-pre-wrap">Para o cliente: {terms.clientNotes}</p>}
      {pricing.reference && <a className="self-start text-foreground underline decoration-control-edge underline-offset-4 hover:decoration-current" target="_blank" rel="noreferrer" href={pricing.reference.source}>OAB-{pricing.reference.uf} 2026, item {pricing.reference.code}, {pricing.reference.label}: {money(pricing.reference.fixedCents)}{pricing.reference.percent ? `; ${pricing.reference.percent}` : ''}</a>}
      {pricing.warnings.map((warning, i) => <p key={i} className="text-xs text-muted-foreground">{warning}</p>)}
      {terms.allocations.map((allocation, i) => <p key={i}>Rateio previsto: {allocation.name}, {allocation.percent}%.</p>)}
      {terms.justification && <p>Justificativa interna: {terms.justification}</p>}
    </div>
  </section>;
}

function BillComponent({ quote, index, saved }: { quote: FeeQuote; index: number; saved: (value: FeeQuote) => void }) {
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const running = useRef(false);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const component = quote.pricing.terms.components[index];
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (running.current) return;
    const data = new FormData(event.currentTarget);
    const payload = { id: quote.id, version: quote.version, component: index, firstDueOn: data.get('date'), count: Number(data.get('count')), evidence: String(data.get('evidence')), ...(component.kind === 'percentage' && component.due === 'success' ? { realizedBaseCents: parseAmount(String(data.get('base'))) } : {}) };
    const fingerprint = JSON.stringify(payload); if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: crypto.randomUUID() };
    running.current = true; setBusy(true); setError('');
    try { saved(await honorariosCall('quote-bill', { ...payload, idempotencyKey: attempt.current.key }, feeQuoteDto)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível gerar as parcelas.'); }
    finally { setBusy(false); running.current = false; }
  }
  return <details><summary className="flex min-h-11 cursor-pointer items-center text-[13.5px] font-medium text-foreground underline decoration-control-edge underline-offset-4 hover:decoration-current md:min-h-8">{component.due === 'success' ? 'Confirmar êxito e gerar parcelas' : 'Registrar contratação e gerar parcelas'}</summary><form onSubmit={event => void submit(event)} className="grid gap-4 py-4"><fieldset disabled={busy} className="grid gap-4"><p className="text-sm">{component.condition || 'Registre a contratação aprovada antes de gerar valores a receber.'}</p><div className="grid gap-4 sm:grid-cols-[12rem_8rem]"><Field label={`Componente ${index + 1}: primeiro vencimento`}>{id => <Input id={id} name="date" type="date" required />}</Field><Field label={`Componente ${index + 1}: parcelas`}>{id => <Input id={id} name="count" type="number" min={1} max={120} defaultValue={component.kind === 'monthly' ? component.months : 1} required />}</Field></div>{component.kind === 'percentage' && component.due === 'success' && <div className="w-56"><Field label={`Componente ${index + 1}: benefício efetivamente obtido (R$)`}>{id => <Input id={id} name="base" inputMode="decimal" required />}</Field></div>}<Field label={`Componente ${index + 1}: evidência da contratação ou êxito`}>{id => <Textarea id={id} name="evidence" minLength={5} maxLength={2000} required />}</Field><Button className="justify-self-start" disabled={busy}>{busy ? 'Gerando…' : 'Gerar parcelas deste componente'}</Button></fieldset><Failure message={error} /></form></details>;
}
