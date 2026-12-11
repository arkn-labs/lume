'use client';

import { useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import { CanvasSection } from '@/components/canvas/canvas-page';
import { ChoiceGroup } from '@/components/canvas/canvas-controls';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PlusIcon } from '@/components/ui/icons';
import { feeTerms, feeQuoteDto, priceFees, type FeeQuote, type FeeTerms } from '@/lib/honorarios/pricing';
import { oabCatalog } from '@/lib/honorarios/catalog';
import type { SavedCalculation } from '@/lib/calc/contracts';
import { honorariosCall } from './client';
import { Failure, Field, ReferenceSelect, controlClass } from './fields';
import { amountInput, money, parseAmount } from './editor';

/*
 * The proposal form, in the order a lawyer thinks it through: who it is for (the client, and the
 * case when there is one), what is hired (the scope), how much (the OAB table it refers to and the
 * composition of the fees, with the totals live), how it is paid and until when it is valid, then
 * the notes: those for the client, printed and shown in the portal, and those that stay in the
 * office. Values are computed by `priceFees`, the same function the server uses to save.
 */

type Kind = 'fixed' | 'hours' | 'percentage' | 'monthly';
type Draft = { kind: Kind; label: string; due: 'contract' | 'success'; condition: string; amount: string; base: string; quantity: string; percent: string };
const emptyComponent = (): Draft => ({ kind: 'fixed', label: 'Contratação', due: 'contract', condition: '', amount: '', base: '', quantity: '1', percent: '20' });
function toDraft(terms: FeeTerms): Draft[] {
  return terms.components.map(item => ({ ...emptyComponent(), kind: item.kind, label: item.label, due: item.due, condition: item.condition, amount: amountInput(item.kind === 'hours' ? item.rateCents : item.kind === 'percentage' ? 0 : item.amountCents), base: item.kind === 'percentage' ? amountInput(item.baseCents) : '', quantity: item.kind === 'hours' ? item.quantity : item.kind === 'monthly' ? String(item.months) : '1', percent: item.kind === 'percentage' ? item.percent : '20' }));
}
function componentInput(item: Draft) {
  return { label: item.label, due: item.due, condition: item.condition, kind: item.kind,
    ...(item.kind === 'percentage' ? { baseCents: parseAmount(item.base), percent: item.percent.replace(',', '.') }
      : item.kind === 'hours' ? { rateCents: parseAmount(item.amount), quantity: item.quantity.replace(',', '.') }
      : item.kind === 'monthly' ? { amountCents: parseAmount(item.amount), months: Number(item.quantity) }
      : { amountCents: parseAmount(item.amount) }) };
}
const kinds: { value: Kind; label: string }[] = [
  { value: 'fixed', label: 'Valor fixo' }, { value: 'hours', label: 'Por hora' },
  { value: 'percentage', label: 'Percentual sobre um valor' }, { value: 'monthly', label: 'Mensalidades' },
];
const amountLabel: Record<Kind, string> = { fixed: 'Valor (R$)', hours: 'Valor da hora (R$)', monthly: 'Valor mensal (R$)', percentage: 'Base de cálculo (R$)' };
const saoPauloDay = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
/** New proposals are valid for 15 days unless the lawyer says otherwise. */
const DEFAULT_VALIDITY_DAYS = 15;
const subheading = 'text-[15px] font-medium';
const note = 'max-w-[62ch] text-[13.5px] leading-relaxed text-muted-foreground';

export type QuotePreset = { clientId: string; caseId: string };

export function QuoteEditor({ seed, calculation, preset, saved, back }: {
  seed: FeeQuote | null; calculation: SavedCalculation | null; preset?: QuotePreset; saved: (quote: FeeQuote) => void; back: () => void;
}) {
  const terms0 = seed?.pricing.terms;
  const [uf, setUf] = useState<'PE' | 'RS'>(terms0?.uf ?? 'PE');
  const [referenceId, setReferenceId] = useState(terms0?.referenceId ?? '');
  const [serviceOn, setServiceOn] = useState(terms0?.serviceOn ?? saoPauloDay());
  const [clientId, setClientId] = useState(seed?.clientId ?? calculation?.clientId ?? preset?.clientId ?? '');
  const [caseId, setCaseId] = useState(seed?.caseId ?? calculation?.caseId ?? preset?.caseId ?? '');
  const [components, setComponents] = useState<Draft[]>(terms0 ? toDraft(terms0) : calculation && calculation.result.totalCents > 0 ? [{ ...emptyComponent(), kind: 'percentage', base: amountInput(calculation.result.totalCents) }] : [emptyComponent()]);
  const [allocations, setAllocations] = useState(terms0?.allocations ?? []);
  const [error, setError] = useState('');
  const [clientError, setClientError] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const running = useRef(false);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const reference = oabCatalog.find(item => item.id === referenceId);
  // Once a version went to the client, the proposal stays theirs: another client is another proposal.
  const clientLocked = Boolean(seed && seed.status !== 'draft');
  // Proposals saved before "Observações para o cliente" printed the justification; it starts there, so the client's copy keeps its text.
  const clientNotes0 = terms0 ? terms0.clientNotes ?? terms0.justification : '';
  const update = (i: number, patch: Partial<Draft>) => setComponents(current => current.map((item, index) => index === i ? { ...item, ...patch } : item));

  // The totals as the lawyer types, from the same pricing the server saves; the texts are stand-ins here.
  const preview = useMemo(() => {
    try {
      return priceFees(feeTerms.parse({ uf, referenceId: referenceId || null, serviceOn, scope: 'Prévia da composição', paymentTerms: 'Prévia da composição', justification: '', allocations: [], calculation: null,
        components: components.map(item => ({ ...componentInput(item), condition: item.due === 'success' && item.condition.trim().length < 5 ? 'Prévia do evento de êxito' : item.condition })) }));
    } catch { return null; }
  }, [uf, referenceId, serviceOn, components]);

  function terms(data: FormData) {
    return feeTerms.parse({ uf, referenceId: referenceId || null, serviceOn, scope: data.get('scope'), paymentTerms: data.get('paymentTerms'), justification: data.get('justification'),
      clientNotes: String(data.get('clientNotes') ?? ''), validUntil: String(data.get('validUntil') ?? '') || null,
      calculation: calculation ? { id: calculation.id, version: calculation.version } : terms0?.calculation ?? null, allocations, components: components.map(componentInput) });
  }
  async function submit() {
    if (running.current || !form.current) return;
    setError(''); setClientError('');
    if (!clientId) { setClientError('Escolha o cliente da proposta.'); return; }
    if (!form.current.reportValidity()) return;
    try {
      const data = new FormData(form.current);
      const payload = { id: seed?.id, expectedVersion: seed?.latestVersion ?? 0, title: String(data.get('title')), clientId, caseId: caseId || null, terms: terms(data) };
      running.current = true; setBusy(true);
      const fingerprint = JSON.stringify(payload);
      if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: crypto.randomUUID() };
      saved(await honorariosCall('quote-save', { ...payload, idempotencyKey: attempt.current.key }, feeQuoteDto));
    } catch (cause) { setError(cause instanceof z.ZodError ? cause.issues[0]?.message ?? 'Confira a proposta.' : cause instanceof Error ? cause.message : 'Não foi possível salvar.'); }
    finally { running.current = false; setBusy(false); }
  }

  return <form ref={form} onSubmit={event => { event.preventDefault(); void submit(); }} className="flex min-w-0 flex-col gap-8 md:gap-14">
    <fieldset disabled={busy} className="flex min-w-0 flex-col gap-8 md:gap-14">
      {seed && seed.sentVersion && <p className={note}>O cliente tem a versão {seed.sentVersion}. Salvar cria a versão {seed.latestVersion + 1}, que só chega a ele quando você enviar.</p>}

      <CanvasSection title="Para quem">
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          {clientLocked ? <div className="grid min-w-0 gap-1.5"><span className="text-xs text-muted-foreground">Cliente</span><p className="flex min-h-9 items-center text-[14px]">{seed?.clientName ?? 'Cliente da proposta'}</p></div>
            : <ReferenceSelect kind="clients" value={clientId} onChange={value => { setClientId(value); setClientError(''); }} error={clientError} />}
          <ReferenceSelect kind="cases" value={caseId} onChange={setCaseId} optional />
        </div>
        <p className={note}>{clientLocked ? 'A proposta já foi enviada a este cliente. Para outro cliente, crie uma nova proposta.' : 'A proposta fica ligada a este cliente, e é a ele que você a envia pelo portal.'}</p>
        <div className="max-w-xl"><Field label="Título da proposta">{id => <Input id={id} name="title" required minLength={3} maxLength={180} defaultValue={seed?.title ?? 'Proposta de honorários'} />}</Field></div>
      </CanvasSection>

      <CanvasSection title="O que será contratado">
        {calculation && <p className={note}>Base trazida do cálculo {calculation.title}, versão {calculation.version}: {money(calculation.result.totalCents)}.</p>}
        <Field label="Escopo: atos, fases e instâncias incluídos">{id => <Textarea id={id} name="scope" className="min-h-32" required minLength={5} maxLength={4000} defaultValue={terms0?.scope} />}</Field>
      </CanvasSection>

      <CanvasSection title="Quanto">
        <div className="flex min-w-0 flex-col gap-4">
          <h3 className={subheading}>Referência da tabela da OAB</h3>
          <div className="grid min-w-0 gap-4 sm:grid-cols-[11rem_10rem_minmax(0,1fr)]">
            <Field label="UF do serviço">{id => <select id={id} className={controlClass} value={uf} onChange={event => { const value = event.target.value; if (value === 'PE' || value === 'RS') { setUf(value); setReferenceId(''); } }}><option value="PE">Pernambuco</option><option value="RS">Rio Grande do Sul</option></select>}</Field>
            <Field label="Data de referência">{id => <Input id={id} type="date" required value={serviceOn} onChange={event => setServiceOn(event.target.value)} />}</Field>
            <Field label="Atividade na tabela OAB 2026">{id => <select id={id} className={controlClass} value={referenceId} onChange={event => setReferenceId(event.target.value)}><option value="">Outra atividade, consultar a tabela integral</option>{oabCatalog.filter(item => item.uf === uf).map(item => <option key={item.id} value={item.id}>{item.code}, {item.area}: {item.label}</option>)}</select>}</Field>
          </div>
          {reference && <div className="flex max-w-[66ch] flex-col gap-2 rounded-lg bg-muted px-4 py-3.5 text-[13.5px]">
            <p><span className="tabular-nums">{money(reference.fixedCents)}</span>{reference.percent ? `, e a tabela também publica ${reference.percent}` : ''}.</p>
            <p>{reference.rule}</p>
            <a className="self-start text-foreground underline decoration-control-edge underline-offset-4 hover:decoration-current" href={reference.source} target="_blank" rel="noreferrer">Abrir a tabela da OAB-{uf}, edição 2026, página {reference.page}</a>
            <p className="text-xs text-muted-foreground">Consultada em 04/10/2026. Confira vigência e enquadramento; as colunas da tabela não são somadas automaticamente.</p>
          </div>}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <h3 className={subheading}>Composição dos honorários</h3>
          {components.map((item, i) => <fieldset key={i} className="flex min-w-0 flex-col gap-4">
            <legend className="sr-only">Componente {i + 1}</legend>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p aria-hidden="true" className="text-[14px] text-muted-foreground">Componente {i + 1}{preview?.components[i] ? <span className="text-foreground tabular-nums">: {money(preview.components[i].totalCents)}</span> : ''}</p>
              <Button type="button" variant="outline" size="sm" disabled={components.length === 1} onClick={() => setComponents(current => current.filter((_, index) => index !== i))} aria-label={`Remover o componente ${i + 1}`}>Remover</Button>
            </div>
            <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
              <Field label="Descrição">{id => <Input id={id} required minLength={2} maxLength={180} value={item.label} onChange={event => update(i, { label: event.target.value })} />}</Field>
              <Field label="Forma de cobrança">{id => <select id={id} className={controlClass} value={item.kind} onChange={event => update(i, { kind: z.enum(['fixed', 'hours', 'percentage', 'monthly']).parse(event.target.value) })}>{kinds.map(kind => <option key={kind.value} value={kind.value}>{kind.label}</option>)}</select>}</Field>
            </div>
            <div className="flex min-w-0 flex-wrap items-end gap-4">
              <div className="w-44"><Field label={amountLabel[item.kind]}>{id => <Input id={id} required inputMode="decimal" className="tabular-nums" value={item.kind === 'percentage' ? item.base : item.amount} onChange={event => update(i, item.kind === 'percentage' ? { base: event.target.value } : { amount: event.target.value })} />}</Field></div>
              {item.kind === 'percentage' && <div className="w-28"><Field label="Percentual (%)">{id => <Input id={id} required inputMode="decimal" className="tabular-nums" value={item.percent} onChange={event => update(i, { percent: event.target.value })} />}</Field></div>}
              {(item.kind === 'hours' || item.kind === 'monthly') && <div className="w-28"><Field label={item.kind === 'hours' ? 'Horas' : 'Meses'}>{id => <Input id={id} required inputMode="decimal" className="tabular-nums" value={item.quantity} onChange={event => update(i, { quantity: event.target.value })} />}</Field></div>}
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-muted-foreground">Quando é devido</span>
                <ChoiceGroup label={`Componente ${i + 1}: quando é devido`} value={item.due} onChange={due => update(i, { due })}
                  options={[{ value: 'contract', label: 'Na contratação' }, { value: 'success', label: 'No êxito' }]} />
              </div>
            </div>
            {item.due === 'success'
              ? <Field label="Evento que torna o êxito devido">{id => <Textarea id={id} className="min-h-16" required minLength={5} maxLength={2000} value={item.condition} onChange={event => update(i, { condition: event.target.value })} />}</Field>
              : <Field label="Condição (opcional)">{id => <Input id={id} maxLength={2000} value={item.condition} onChange={event => update(i, { condition: event.target.value })} />}</Field>}
          </fieldset>)}
          <Button variant="outline" type="button" className="self-start" disabled={components.length >= 20} onClick={() => setComponents(current => [...current, emptyComponent()])}><PlusIcon aria-hidden="true" />Adicionar componente</Button>
        </div>

        <section aria-label="Totais da proposta" aria-live="polite" className="flex flex-col gap-3 rounded-[24px] bg-canvas px-5 py-4 md:rounded-4xl md:px-[26px] md:py-5">
          {preview ? <>
            <dl className="grid grid-cols-3 gap-3 max-sm:grid-cols-1">
              {([['Na contratação', preview.contractedCents], ['Êxito estimado', preview.contingentCents], ['Total estimado', preview.totalCents]] as const).map(([label, cents]) => <div key={label} className="flex flex-col-reverse">
                <dt className="text-[13px] text-muted-foreground">{label}</dt>
                <dd className="text-[22px] leading-[1.2] tracking-[-0.015em] tabular-nums max-md:text-lg">{money(cents)}</dd>
              </div>)}
            </dl>
            {preview.warnings.map((warning, index) => <p key={index} className="max-w-[72ch] text-[12.5px] leading-relaxed text-muted-foreground">{warning}</p>)}
          </> : <p className="text-[13.5px] text-muted-foreground">Preencha a descrição e os valores de cada componente para ver os totais.</p>}
        </section>
      </CanvasSection>

      <CanvasSection title="Como será pago">
        <Field label="Condições de pagamento, despesas e hipótese de acordo">{id => <Textarea id={id} name="paymentTerms" className="min-h-24" required minLength={5} maxLength={4000} defaultValue={terms0?.paymentTerms} />}</Field>
        <div className="w-48"><Field label="Válida até">{id => <Input id={id} name="validUntil" type="date" defaultValue={terms0 ? terms0.validUntil ?? '' : saoPauloDay(DEFAULT_VALIDITY_DAYS)} />}</Field></div>
        <p className={note}>Depois desta data o cliente não consegue mais aceitar a versão enviada. Deixe em branco para uma proposta sem prazo.</p>
      </CanvasSection>

      <CanvasSection title="Observações">
        <Field label="Observações para o cliente">{id => <Textarea id={id} name="clientNotes" className="min-h-20" maxLength={2000} defaultValue={clientNotes0} />}</Field>
        <p className={note}>Saem no PDF e no portal do cliente.</p>
        <div className="flex min-w-0 flex-col gap-4 pt-2">
          <h3 className={subheading}>Só para o escritório</h3>
          <Field label="Justificativa da precificação">{id => <Textarea id={id} name="justification" className="min-h-16" maxLength={2000} defaultValue={terms0?.justification} />}</Field>
          <div className="flex min-w-0 flex-col gap-3">
            <p className="text-xs text-muted-foreground">Rateio previsto entre profissionais. Não transfere valores nem dá acesso à proposta.</p>
            {allocations.map((row, i) => <fieldset key={i} className="flex min-w-0 flex-wrap items-end gap-3">
              <legend className="sr-only">Rateio {i + 1}</legend>
              <div className="min-w-48 flex-1"><Field label="Profissional">{id => <Input id={id} required minLength={2} maxLength={180} value={row.name} onChange={event => setAllocations(current => current.map((value, index) => index === i ? { ...value, name: event.target.value } : value))} />}</Field></div>
              <div className="w-28"><Field label="Percentual (%)">{id => <Input id={id} required inputMode="decimal" className="tabular-nums" value={row.percent} onChange={event => setAllocations(current => current.map((value, index) => index === i ? { ...value, percent: event.target.value.replace(',', '.') } : value))} />}</Field></div>
              <Button type="button" variant="outline" aria-label={`Remover o rateio ${i + 1}`} onClick={() => setAllocations(current => current.filter((_, index) => index !== i))}>Remover</Button>
            </fieldset>)}
            <Button className="self-start" type="button" variant="outline" disabled={allocations.length >= 20} onClick={() => setAllocations(current => [...current, { name: '', percent: '' }])}><PlusIcon aria-hidden="true" />Adicionar profissional</Button>
          </div>
        </div>
      </CanvasSection>
    </fieldset>

    <div className="flex flex-col gap-3 border-t border-border pt-5">
      <Failure message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>{busy ? 'Salvando…' : seed ? `Salvar versão ${seed.latestVersion + 1}` : 'Salvar proposta'}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={back}>Cancelar</Button>
      </div>
    </div>
  </form>;
}
