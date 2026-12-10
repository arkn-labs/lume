'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import { ArrowLeftIcon } from '@/components/ui/icons';
import { viewTitle } from '@/components/canvas/canvas-page';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Failure, ReferenceSelect, controlClass } from '@/components/honorarios/fields';
import { ValidatedField as Field, CalcValidation } from './validated-field';
import { amountInput, parseAmount } from '@/components/honorarios/editor';
import { calculationInput, calculationResult, calculators, savedCalculation, type CalculationKind, type CalculationInput, type CalculationResult, type SavedCalculation } from '@/lib/calc/contracts';
import { CalcResult } from './result';
import { advanced, pensionGeneration, rentGeneration, revisionContract, laborExpansion } from '@/lib/calc/advanced-contracts';
import { generatedInstallments } from '@/lib/calc/contracts';
import { SchemaFields } from './schema-fields';
import { CalcJourneys } from './journeys';
import { applySuggestions, type CalcDraft } from '@/lib/calc/journey-contracts';
import { calcCall, CalcFieldError } from './client';
import { issueFields, issueSummary } from '@/lib/calc/issue-message';
import { useRevealInvalid } from './reveal-invalid';
export { calcCall } from './client';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const text = (data: FormData, name: string) => String(data.get(name) ?? '').trim();
const amount = (data: FormData, name: string) => {
  const value = text(data, name);
  if (/^0([,.]0{1,2})?$/.test(value)) return 0;
  const parsed = parseAmount(value);
  if (parsed === null) throw new CalcFieldError('Confira os campos indicados.', { [Object.entries(formNames).find(([, field]) => field === name)?.[0] ?? name]: 'Use um valor no formato 1.000,00.' });
  return parsed;
};
const percentage = (data: FormData, name: string) => text(data, name).replace(',', '.');
function ValueField({ label, name, initial = '', type = 'text' }: { label: string; name: string; initial?: string | number; type?: 'text' | 'date' | 'number' }) {
  return <Field label={label}>{id => <Input id={id} name={name} className="max-md:h-11" type={type} inputMode={type === 'text' ? 'decimal' : undefined} defaultValue={initial} required />}</Field>;
}
function BasisField({ label, name, initial = '' }: { label: string; name: string; initial?: string }) {
  return <Field label={label}>{id => <Textarea id={id} name={name} defaultValue={initial} minLength={5} maxLength={2000} required />}</Field>;
}

/** The way back to the list above a calculation, the button form of the detail pages' back link. */
export function CalcBack({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return <button type="button" disabled={disabled} onClick={onClick}
    className="-ml-1.5 inline-flex h-11 items-center gap-1 self-start rounded-sm px-1.5 text-[13px] text-muted-foreground transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 md:h-[26px]">
    <ArrowLeftIcon aria-hidden="true" className="size-3.5" />Cálculos
  </button>;
}

type EntryDraft = { key?: string; description: string; dueOn: string; interestFrom: string; amount: string };
type PaymentDraft = { installment: number; paidOn: string; amount: string };
const classicSnapshot = z.object({ fields: z.record(z.string(), z.string()), entries: z.array(z.object({ key: z.string().optional(), description: z.string(), dueOn: z.string(), interestFrom: z.string(), amount: z.string() })), payments: z.array(z.object({ installment: z.number(), paidOn: z.string(), amount: z.string() })), extra: z.unknown(), clientId: z.string(), caseId: z.string(), reviewIds: z.array(z.uuid()).default([]) });
const formNames: Record<string, string> = { asOf: 'data-base', originOn: 'origem', moraStart: 'mora', principalCents: 'principal', legalBasis: 'fundamento', basis: 'fundamento', contractBasis: 'fundamento', rateSource: 'fundamento', operation: 'operação', contractualMonthlyPercent: 'taxa contratada', alternativeMonthlyPercent: 'taxa alternativa', installments: 'parcelas', paidInstallments: 'pagas', system: 'sistema', salaryCents: 'salário', salaryDays: 'dias', thirteenthMonths: 'avos13', vacationMonths: 'avosférias', vacationPeriods: 'períodos', noticeDays: 'aviso', fgtsBaseCents: 'FGTS', deductionsCents: 'deduções', termination: 'desligamento', index: 'índice', 'interest.kind': 'juros', 'interest.percent': 'taxa', penaltyPercent: 'multa', restitution: 'restituição', annualAdjustmentPercent: 'reajuste', anniversary: 'aniversário' };
export function CalcForm({ kind, seed, initialDraft, saved, back }: { kind: CalculationKind; seed?: SavedCalculation; initialDraft?: CalcDraft; saved: (value: SavedCalculation) => void; back: () => void }) {
  const initial = seed?.input;
  const title = calculators.find(item => item.kind === kind)?.name ?? 'Cálculo';
  const restored = useMemo(() => classicSnapshot.safeParse(initialDraft?.snapshot).data, [initialDraft]);
  const [clientId, setClientId] = useState(restored?.clientId ?? seed?.clientId ?? '');
  const [caseId, setCaseId] = useState(restored?.caseId ?? seed?.caseId ?? '');
  const [entries, setEntries] = useState<EntryDraft[]>(restored?.entries ?? (initial && 'entries' in initial ? initial.entries.map(item => ({ key: item.key, description: item.description, dueOn: item.dueOn, interestFrom: item.interestFrom ?? '', amount: amountInput(item.amountCents) })) : [{ description: 'Parcela 1', dueOn: '', interestFrom: '', amount: '' }]));
  const [payments, setPayments] = useState<PaymentDraft[]>(restored?.payments ?? (initial && 'payments' in initial ? initial.payments.map(item => ({ installment: item.installment, paidOn: item.paidOn, amount: amountInput(item.amountCents) })) : []));
  const [reviewIds, setReviewIds] = useState(restored?.reviewIds ?? seed?.provenance.map(item => item.reviewId) ?? []);
  const [result, setResult] = useState<CalculationResult | null>(initialDraft ? null : seed?.result ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const extraSchema = z.object({ ...(kind === 'correction' || kind === 'pension' || kind === 'rent' ? { advanced: advanced.optional() } : {}), ...(kind === 'pension' ? { generation: pensionGeneration.optional() } : kind === 'rent' ? { generation: rentGeneration.optional() } : kind === 'revision' ? { contract: revisionContract.optional() } : kind === 'labor' ? { expansion: laborExpansion.optional() } : {}) });
  const [extra, setExtra] = useState<unknown>(() => restored?.extra ?? extraSchema.parse(initial ?? {}));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const form = useRef<HTMLFormElement>(null);
  useRevealInvalid(form, fieldErrors);
  useEffect(() => { if (restored && form.current) for (const [name, value] of Object.entries(restored.fields)) { const element = form.current.elements.namedItem(name); if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement) element.value = value; } }, [restored]);
  const running = useRef(false);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const monetary = !['tax', 'labor', 'revision'].includes(kind);
  function build(data: FormData): CalculationInput {
    const parse = (raw: Record<string, unknown>) => calculationInput.parse({ ...raw, ...extraSchema.parse(extra) });
    const asOf = text(data, 'data-base');
    if (kind === 'tax') return parse({ kind, operation: text(data, 'operação'), asOf, originOn: text(data, 'origem'), moraStart: text(data, 'mora'), principalCents: amount(data, 'principal'), legalBasis: text(data, 'fundamento') });
    if (kind === 'revision') return parse({ kind, principalCents: amount(data, 'principal'), contractualMonthlyPercent: percentage(data, 'taxa contratada'), alternativeMonthlyPercent: percentage(data, 'taxa alternativa'), installments: Number(text(data, 'parcelas')), paidInstallments: Number(text(data, 'pagas')), system: text(data, 'sistema'), rateSource: text(data, 'fundamento') });
    if (kind === 'labor') return parse({ kind, salaryCents: amount(data, 'salário'), salaryDays: Number(text(data, 'dias')), thirteenthMonths: Number(text(data, 'avos13')), vacationMonths: Number(text(data, 'avosférias')), vacationPeriods: Number(text(data, 'períodos')), noticeDays: Number(text(data, 'aviso')), fgtsBaseCents: amount(data, 'FGTS'), deductionsCents: amount(data, 'deduções'), termination: text(data, 'desligamento'), basis: text(data, 'fundamento') });
    const interestKind = text(data, 'juros');
    const common = { kind, asOf, entries: entries.map(item => ({ key: item.key, description: item.description, dueOn: item.dueOn, interestFrom: item.interestFrom || undefined, amountCents: parseAmount(item.amount) })), payments: payments.map(item => ({ installment: item.installment, paidOn: item.paidOn, amountCents: parseAmount(item.amount) })), index: text(data, 'índice'), interest: interestKind === 'monthly' ? { kind: interestKind, percent: percentage(data, 'taxa') } : { kind: interestKind }, penaltyPercent: kind === 'consumer' ? '0' : percentage(data, 'multa') };
    return parse({ ...common, ...(kind === 'pension' ? { basis: text(data, 'fundamento') } : kind === 'consumer' ? { restitution: text(data, 'restituição'), legalBasis: text(data, 'fundamento') } : kind === 'rent' ? { contractBasis: text(data, 'fundamento'), anniversary: text(data, 'aniversário'), annualAdjustmentPercent: percentage(data, 'reajuste') } : {}) });
  }
  async function submit(save: boolean) {
    if (running.current || !form.current?.reportValidity()) return;
    running.current = true; setBusy(true); setError(''); setFieldErrors({});
    try {
      const data = new FormData(form.current);
      const input = build(data);
      if (save) {
        const payload = { id: seed?.id || undefined, expectedVersion: seed?.id ? seed.version : 0, title: text(data, 'título'), clientId: clientId || null, caseId: caseId || null, notes: text(data, 'notas'), input, importReviewIds: reviewIds };
        const fingerprint = JSON.stringify(payload);
        if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: crypto.randomUUID() };
        saved(await calcCall('save', { ...payload, idempotencyKey: attempt.current.key }, savedCalculation));
      } else { setResult(await calcCall('preview', { input }, calculationResult)); setDirty(true); }
    } catch (cause) { if (cause instanceof CalcFieldError) setFieldErrors(cause.fields); const refused = cause instanceof z.ZodError ? issueFields(cause.issues) : null; if (refused) setFieldErrors(refused.fields); setError(refused ? issueSummary(refused.general, refused.fields) : cause instanceof Error ? cause.message : 'Não foi possível calcular.'); }
    finally { setBusy(false); running.current = false; }
  }
  async function regenerate() {
    setBusy(true); setError(''); setFieldErrors({});
    try {
      const options = extraSchema.parse(extra);
      if (!('generation' in options) || !options.generation) throw new Error('Informe os parâmetros de geração.');
      const incomplete = entries.findIndex(entry => !entry.dueOn || parseAmount(entry.amount) === null);
      if (incomplete >= 0 && (payments.length > 0 || entries[incomplete].interestFrom)) throw new CalcFieldError('Confira as parcelas antes de regenerar; pagamentos e juros precisam manter sua posição.', { [`entries.${incomplete}.amountCents`]: 'Complete valor e vencimento antes de regenerar parcelas com pagamentos ou marco de juros.' });
      const value = await calcCall('generate', { kind, generation: options.generation, entries: entries.filter(entry => parseAmount(entry.amount) !== null && entry.dueOn).map(entry => ({ key: entry.key, description: entry.description, dueOn: entry.dueOn, interestFrom: entry.interestFrom || undefined, amountCents: parseAmount(entry.amount) })), payments: payments.map(payment => ({ installment: payment.installment, paidOn: payment.paidOn, amountCents: parseAmount(payment.amount) })) }, generatedInstallments);
      setEntries(value.entries.map(entry => ({ key: entry.key, description: entry.description, dueOn: entry.dueOn, interestFrom: entry.interestFrom ?? '', amount: amountInput(entry.amountCents) })));
      setPayments(value.payments.map(payment => ({ installment: payment.installment, paidOn: payment.paidOn, amount: amountInput(payment.amountCents) })));
      setDirty(true); setResult(null);
    } catch (cause) { if (cause instanceof CalcFieldError) setFieldErrors(cause.fields); const refused = cause instanceof z.ZodError ? issueFields(cause.issues) : null; if (refused) setFieldErrors(refused.fields); setError(refused ? issueSummary(refused.general, refused.fields) : cause instanceof Error ? cause.message : 'Não foi possível gerar parcelas.'); }
    finally { setBusy(false); }
  }
  const base = initial && 'entries' in initial ? initial : null;
  const tax = initial?.kind === 'tax' ? initial : null;
  const labor = initial?.kind === 'labor' ? initial : null;
  const revision = initial?.kind === 'revision' ? initial : null;
  return <div className="flex min-w-0 flex-col gap-8">
    <div className="flex flex-col gap-3">
      <CalcBack onClick={back} disabled={busy} />
      <header className="flex flex-col gap-1.5">
        <h1 className={cn(viewTitle, 'min-w-0 break-words')}>{title}</h1>
        {seed?.id && <p className="text-[13px] text-muted-foreground">Versão {seed.version} de {seed.latestVersion} · {new Date(seed.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>}
      </header>
    </div>
    <CalcJourneys kind={kind} initialDraft={initialDraft} capture={() => { const data = new FormData(form.current!); return { title: text(data, 'título'), snapshot: { fields: Object.fromEntries([...data.entries()].filter((entry): entry is [string, string] => typeof entry[1] === 'string')), entries, payments, extra, clientId, caseId, reviewIds, seed: seed?.id ? { id: seed.id, version: seed.version } : null } }; }} apply={(fields, reviewId) => {
      const current = { entries: entries.map(item => ({ key: item.key, description: item.description, dueOn: item.dueOn, interestFrom: item.interestFrom, amountCents: parseAmount(item.amount) ?? item.amount })), payments: payments.map(item => ({ installment: item.installment, paidOn: item.paidOn, amountCents: parseAmount(item.amount) ?? item.amount })) };
      const parameters = z.record(z.string(), z.unknown()).parse(applySuggestions(current, fields));
      const valueDraft = z.union([z.number().int(), z.string()]);
      const nextEntries = z.array(z.object({ key: z.string().optional(), description: z.string().default(''), dueOn: z.string().default(''), interestFrom: z.string().optional(), amountCents: valueDraft.optional() })).max(240).parse(parameters.entries).map(item => ({ key: item.key, description: item.description, dueOn: item.dueOn, interestFrom: item.interestFrom ?? '', amount: typeof item.amountCents === 'number' ? amountInput(item.amountCents) : item.amountCents ?? '' }));
      const nextPayments = z.array(z.object({ installment: z.number().int().min(1).max(240), paidOn: z.string().default(''), amountCents: valueDraft.optional() })).max(480).parse(parameters.payments).map(item => ({ installment: item.installment, paidOn: item.paidOn, amount: typeof item.amountCents === 'number' ? amountInput(item.amountCents) : item.amountCents ?? '' }));
      const assignments: { element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement; value: string }[] = [];
      for (const [path, name] of Object.entries(formNames)) { let value: unknown = parameters; for (const part of path.split('.')) value = value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined; const element = form.current?.elements.namedItem(name); if ((typeof value === 'string' || typeof value === 'number') && (element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement)) assignments.push({ element, value: typeof value === 'number' && path.endsWith('Cents') ? amountInput(value) : String(value).replace('.', path.endsWith('Percent') ? ',' : '.') }); }
      const extraFields = fields.filter(item => ['advanced', 'generation', 'contract', 'expansion'].includes(item.path.split('.')[0]));
      const nextExtra = extraFields.length ? applySuggestions(extra, extraFields) : extra;
      assignments.forEach(item => { item.element.value = item.value; });
      setEntries(nextEntries); setPayments(nextPayments); setExtra(nextExtra);
      setReviewIds(current => [...current, reviewId]); setDirty(true); setResult(null);
    }} />
    <CalcValidation errors={{ ...fieldErrors, ...Object.fromEntries(Object.entries(fieldErrors).map(([path, message]) => [formNames[path] ?? (path === 'title' ? 'título' : path === 'notes' ? 'notas' : path), message])) }}><form ref={form} onSubmit={event => { event.preventDefault(); void submit(false); }} onChange={() => { setDirty(true); setResult(null); }} className="grid gap-6">
      <fieldset disabled={busy} className="grid min-w-0 gap-6">
        <Field label="Título do cálculo">{id => <Input id={id} name="título" defaultValue={seed?.title ?? title} minLength={3} maxLength={180} required className="max-md:h-11" />}</Field>
        <div className="grid gap-4 sm:grid-cols-2"><ReferenceSelect kind="clients" optional value={clientId} onChange={value => { setClientId(value); setDirty(true); }} /><ReferenceSelect kind="cases" optional value={caseId} onChange={value => { setCaseId(value); setDirty(true); }} /></div>
        <p className="text-xs text-muted-foreground">Cálculo privado. Vínculos com cliente ou caso autorizado preservam a memória no escritório pessoal. Compartilhar exige uma ação específica depois de salvar.</p>
        {(monetary || kind === 'tax') && <ValueField label="Data-base" name="data-base" type="date" initial={initial && 'asOf' in initial ? initial.asOf : today()} />}
        {monetary && <>
          {kind === 'consumer' && <><Field label="Forma de restituição">{id => <select id={id} name="restituição" className={controlClass} defaultValue={initial?.kind === 'consumer' ? initial.restitution : 'simple'}><option value="simple">Simples</option><option value="double">Em dobro</option></select>}</Field><BasisField label="Fundamento da restituição e da hipótese escolhida" name="fundamento" initial={initial?.kind === 'consumer' ? initial.legalBasis : ''} /><p className="text-sm text-muted-foreground">Informe somente o excesso efetivamente pago. A devolução em dobro depende da hipótese jurídica; não é aplicada automaticamente.</p></>}
          {kind === 'pension' && <BasisField label="Título, base da pensão e alterações por competência" name="fundamento" initial={initial?.kind === 'pension' ? initial.basis : ''} />}
          {kind === 'rent' && <><BasisField label="Cláusula de reajuste e encargos do contrato" name="fundamento" initial={initial?.kind === 'rent' ? initial.contractBasis : ''} /><div className="grid gap-4 sm:grid-cols-2"><ValueField label="Primeiro aniversário de reajuste" name="aniversário" type="date" initial={initial?.kind === 'rent' ? initial.anniversary : ''} /><ValueField label="Reajuste anual contratado (%)" name="reajuste" initial={initial?.kind === 'rent' ? initial.annualAdjustmentPercent : '0'} /></div><p className="text-sm text-muted-foreground">Informe o aluguel-base anterior ao primeiro reajuste. A taxa fixa será aplicada a cada aniversário. Para contratos com índice variável, informe parcelas já reajustadas e taxa zero.</p></>}
          <section className="flex min-w-0 flex-col gap-3"><h3 className="text-[17px] tracking-[-0.01em]">{kind === 'consumer' ? 'Valores pagos indevidamente' : 'Parcelas'}</h3>
            <div>{entries.map((entry, i) => <div className="grid gap-3 py-4 sm:grid-cols-2 xl:grid-cols-[1fr_10rem_10rem_10rem_auto]" key={i}>
              <Field path={`entries.${i}.description`} label={`Parcela ${i + 1}: descrição`}>{id => <Input id={id} required maxLength={120} value={entry.description} onChange={event => setEntries(current => current.map((item, index) => index === i ? { ...item, description: event.target.value } : item))} />}</Field>
              <Field path={`entries.${i}.dueOn`} label={kind === 'consumer' ? `Parcela ${i + 1}: data do pagamento indevido` : `Parcela ${i + 1}: vencimento`}>{id => <Input id={id} type="date" required value={entry.dueOn} onChange={event => setEntries(current => current.map((item, index) => index === i ? { ...item, dueOn: event.target.value } : item))} />}</Field>
              <Field path={`entries.${i}.amountCents`} label={`Parcela ${i + 1}: valor (R$)`}>{id => <Input id={id} inputMode="decimal" required value={entry.amount} onChange={event => setEntries(current => current.map((item, index) => index === i ? { ...item, amount: event.target.value } : item))} />}</Field>
              <Field path={`entries.${i}.interestFrom`} label={`Parcela ${i + 1}: início dos juros (opcional)`}>{id => <Input id={id} type="date" value={entry.interestFrom} onChange={event => setEntries(current => current.map((item, index) => index === i ? { ...item, interestFrom: event.target.value } : item))} />}</Field>
              <Button type="button" variant="ghost" className="self-end" aria-label={`Remover parcela ${i + 1}`} disabled={entries.length === 1} onClick={() => { setEntries(current => current.filter((_, index) => index !== i)); setPayments(current => current.filter(item => item.installment !== i + 1).map(item => ({ ...item, installment: item.installment > i + 1 ? item.installment - 1 : item.installment }))); setResult(null); setDirty(true); }}>Remover</Button>
            </div>)}</div><Button type="button" variant="outline" className="self-start" disabled={entries.length >= 240} onClick={() => { setEntries(current => [...current, { description: `Parcela ${current.length + 1}`, dueOn: '', interestFrom: '', amount: '' }]); setResult(null); setDirty(true); }}>Adicionar parcela</Button><p className="text-xs text-muted-foreground">Se o início dos juros ficar em branco, será usada a origem da parcela. Informe outro marco, como a citação, quando aplicável.</p>
          </section>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Correção monetária">{id => <select id={id} name="índice" className={controlClass} defaultValue={base?.index ?? 'none'}><option value="none">Sem correção</option><option value="ipca">IPCA · BCB</option><option value="inpc">INPC · BCB</option></select>}</Field>
            <Field label="Regra de juros">{id => <select id={id} name="juros" className={controlClass} defaultValue={base?.interest.kind ?? 'none'}><option value="none">Sem juros</option><option value="monthly">Taxa mensal simples</option><option value="legal">Taxa Legal · BCB</option></select>}</Field>
            <ValueField label="Taxa mensal informada (%)" name="taxa" initial={base?.interest.kind === 'monthly' ? base.interest.percent : '0'} />
            {kind !== 'consumer' && <ValueField label="Multa única (%)" name="multa" initial={base?.penaltyPercent ?? '0'} />}
          </div>
          <p className="text-xs text-muted-foreground">A taxa informada só é usada com “Taxa mensal simples”. Correção por meses completos após o vencimento, até o mês anterior à data-base. Juros proporcionais aos dias de cada mês, sem capitalização. Confira a convenção do título antes de usar.</p>
          <section className="flex min-w-0 flex-col gap-3"><h3 className="text-[17px] tracking-[-0.01em]">{kind === 'consumer' ? 'Restituições já recebidas' : 'Pagamentos e abatimentos'}</h3>{payments.length === 0 && <p className="py-3 text-sm text-muted-foreground">Nenhum pagamento informado.</p>}
            {payments.map((payment, i) => <div className="grid gap-3 py-4 sm:grid-cols-4" key={i}><Field path={`payments.${i}.installment`} label={`Pagamento ${i + 1}: parcela`}>{id => <select id={id} className={controlClass} value={payment.installment} onChange={event => setPayments(current => current.map((item, index) => index === i ? { ...item, installment: Number(event.target.value) } : item))}>{entries.map((entry, index) => <option key={index} value={index + 1}>{index + 1}. {entry.description}</option>)}</select>}</Field><Field path={`payments.${i}.paidOn`} label={`Pagamento ${i + 1}: data`}>{id => <Input id={id} type="date" required value={payment.paidOn} onChange={event => setPayments(current => current.map((item, index) => index === i ? { ...item, paidOn: event.target.value } : item))} />}</Field><Field path={`payments.${i}.amountCents`} label={`Pagamento ${i + 1}: valor (R$)`}>{id => <Input id={id} required inputMode="decimal" value={payment.amount} onChange={event => setPayments(current => current.map((item, index) => index === i ? { ...item, amount: event.target.value } : item))} />}</Field><Button type="button" variant="ghost" className="self-end" aria-label={`Remover pagamento ${i + 1}`} onClick={() => { setPayments(current => current.filter((_, index) => index !== i)); setResult(null); setDirty(true); }}>Remover</Button></div>)}
            <Button type="button" variant="outline" className="self-start" disabled={payments.length >= 480} onClick={() => { setPayments(current => [...current, { installment: 1, paidOn: '', amount: '' }]); setResult(null); setDirty(true); }}>Adicionar pagamento</Button>
          </section>
        </>}
        {kind === 'tax' && <>
          <Field label="Operação tributária">{id => <select id={id} className={controlClass} name="operação" defaultValue={tax?.operation ?? 'debt'}><option value="debt">Débito federal em atraso</option><option value="credit">Pagamento federal indevido ou a maior</option></select>}</Field>
          <div className="grid gap-4 sm:grid-cols-3"><ValueField label="Principal (R$)" name="principal" initial={tax ? amountInput(tax.principalCents) : ''} /><ValueField label="Vencimento legal ou recolhimento indevido" name="origem" type="date" initial={tax?.originOn} /><ValueField label="Primeiro dia útil da mora (débito)" name="mora" type="date" initial={tax?.moraStart} /></div>
          <BasisField label="Tributo, período e fundamento do débito ou crédito" name="fundamento" initial={tax?.legalBasis} />
          <p className="text-sm text-muted-foreground">Débito: multa de 0,33% por dia, limitada a 20%, e SELIC somada. Crédito: pagamento indevido comum desde 1998, sem multa. No crédito, repita a data do recolhimento no campo da mora. Não apura o tributo, emite DARF ou declara elegibilidade para compensação. ICMS, ISS, IPTU, IRPF de ajuste, saldo negativo, créditos previdenciários e regimes especiais precisam de cálculo próprio.</p>
        </>}
        {kind === 'labor' && <>
          <Field label="Motivo do desligamento">{id => <select id={id} className={controlClass} name="desligamento" defaultValue={labor?.termination ?? 'dismissal'}><option value="dismissal">Dispensa sem justa causa</option><option value="resignation">Pedido de demissão</option><option value="agreement">Acordo do art. 484-A</option></select>}</Field>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><ValueField label="Remuneração-base mensal (R$)" name="salário" initial={labor ? amountInput(labor.salaryCents) : ''} /><ValueField label="Dias de saldo salarial (0 a 30)" name="dias" type="number" initial={labor?.salaryDays ?? 0} /><ValueField label="Avos de 13º (0 a 12)" name="avos13" type="number" initial={labor?.thirteenthMonths ?? 0} /><ValueField label="Avos de férias proporcionais (0 a 12)" name="avosférias" type="number" initial={labor?.vacationMonths ?? 0} /><ValueField label="Períodos integrais de férias simples" name="períodos" type="number" initial={labor?.vacationPeriods ?? 0} /><ValueField label="Dias de aviso indenizado (0 a 90)" name="aviso" type="number" initial={labor?.noticeDays ?? 0} /><ValueField label="Base rescisória do FGTS (R$)" name="FGTS" initial={labor ? amountInput(labor.fgtsBaseCents) : '0,00'} /><ValueField label="Deduções conferidas (R$)" name="deduções" initial={labor ? amountInput(labor.deductionsCents) : '0,00'} /></div>
          <BasisField label="Admissão, desligamento, projeção do aviso e bases conferidas" name="fundamento" initial={labor?.basis} />
          <p className="text-sm text-muted-foreground">Rescisão assistida de mensalista. Informe os avos após conferir a projeção do aviso. O acordo reduz o aviso indenizado pela metade. Verbas adicionais, férias em dobro e reflexos podem ser discriminados nos parâmetros avançados. Confira bases, incidências e períodos. Tributos exigem apuração própria.</p>
        </>}
        {kind === 'revision' && <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><ValueField label="Capital financiado (R$)" name="principal" initial={revision ? amountInput(revision.principalCents) : ''} /><ValueField label="Taxa contratada mensal (%)" name="taxa contratada" initial={revision?.contractualMonthlyPercent ?? ''} /><ValueField label="Taxa alternativa mensal (%)" name="taxa alternativa" initial={revision?.alternativeMonthlyPercent ?? ''} /><ValueField label="Quantidade de parcelas" name="parcelas" type="number" initial={revision?.installments ?? 12} /><ValueField label="Parcelas pagas" name="pagas" type="number" initial={revision?.paidInstallments ?? 0} /><Field label="Sistema de amortização">{id => <select id={id} name="sistema" className={controlClass} defaultValue={revision?.system ?? 'price'}><option value="price">Price</option><option value="sac">SAC</option></select>}</Field></div>
          <BasisField label="Contrato, modalidade, data e fonte da taxa alternativa" name="fundamento" initial={revision?.rateSource} /><p className="text-sm text-muted-foreground">Compara prestações mensais regulares. Encargos e carência podem ser discriminados nos parâmetros avançados. A mora exige outra apuração. A diferença para uma taxa de referência não determina abusividade.</p>
        </>}
        <Field label="Observações do cálculo">{id => <Textarea id={id} name="notas" maxLength={4000} defaultValue={seed?.notes ?? ''} />}</Field>
        {!['consumer', 'tax'].includes(kind) && <details open={Object.keys(extraSchema.parse(initial ?? {})).length > 0} className="grid min-w-0 gap-4"><summary className="min-h-11 cursor-pointer py-2 text-[15px] font-medium">Parâmetros avançados</summary><div className="mt-4 grid min-w-0 gap-5"><SchemaFields schema={z.toJSONSchema(extraSchema, { io: 'input' })} value={extra} path="" errors={fieldErrors} onChange={value => { setExtra(value); setDirty(true); setResult(null); }} />{(kind === 'pension' || kind === 'rent') && <Button type="button" variant="outline" className="justify-self-start" onClick={() => void regenerate()}>Regenerar parcelas preservando pagamentos</Button>}</div></details>}
      </fieldset>
      <Failure message={error} />
      <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? 'Calculando…' : 'Conferir cálculo'}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => void submit(true)}>{seed ? 'Salvar nova versão' : 'Salvar cálculo'}</Button></div>
    </form></CalcValidation>
    {result && <CalcResult result={result} saved={!dirty ? seed : undefined} />}
    {!result && dirty && <p className="text-[13.5px] text-muted-foreground">Confira o cálculo para ver o resultado destas alterações.</p>}
  </div>;
}
