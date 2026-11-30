'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  billReimbursementDto,
  financeEntryDetailDto,
  financeOptionsDto,
  financeTransferDto,
  recurrenceFrequency,
  settlementMethod,
  type FinanceEntry,
  type FinanceEntryDetail,
  type FinanceRecurrence,
  type FinanceSettlement,
} from '@/lib/finance/contracts';
import { clientHref, financeHref } from '@/lib/office-routes';
import { WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ChoiceGroup, StatusText } from '@/components/canvas/canvas-controls';
import { amountInput, dateLabel, money, parseAmount } from '@/components/honorarios/editor';
import { controlClass, dialogClass, Facts, Failure, Field } from '@/components/honorarios/fields';
import {
  entryStatusInfo,
  financeCall,
  frequencyLabels,
  reimbursementStatusLabels,
  saoPauloToday,
  settlementMethodLabels,
  useFinanceMutation,
} from './client';

export function useFinanceOptions(enabled = true) {
  return useQuery({
    queryKey: [...WORKSPACE_KEY, 'finance-options'],
    queryFn: ({ signal }) => financeCall('options', { limit: 100 }, financeOptionsDto, signal),
    enabled,
  });
}

export function CreateEntryDialog({
  initialKind = 'expense',
  close,
  saved,
}: {
  initialKind?: 'expense' | 'income';
  close: () => void;
  saved: (detail: FinanceEntryDetail) => void;
}) {
  const today = saoPauloToday();
  const options = useFinanceOptions(true);
  const [kind, setKind] = useState<'expense' | 'income'>(initialKind);
  const [description, setDescription] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [clientId, setClientId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [receiptDocumentId, setReceiptDocumentId] = useState('');
  const [dueOn, setDueOn] = useState(today);
  const [competenceOn, setCompetenceOn] = useState('');
  const [amount, setAmount] = useState('');
  const [reimbursable, setReimbursable] = useState(false);
  const [settledNow, setSettledNow] = useState(false);
  const [settledOn, setSettledOn] = useState(today);
  const [method, setMethod] = useState<FinanceSettlement['method']>('pix');
  const [recurring, setRecurring] = useState(false);
  const [frequency, setFrequency] = useState<FinanceRecurrence['frequency']>('monthly');
  const [totalOccurrences, setTotalOccurrences] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [notes, setNotes] = useState('');

  const mutation = useFinanceMutation(financeEntryDetailDto, saved);

  const categories = (options.data?.categories ?? []).filter(c => c.kind === kind && !c.archivedAt);
  const accounts = options.data?.accounts ?? [];
  const defaultAccount = accounts.find(a => a.isDefault)?.id ?? accounts[0]?.id ?? '';
  const effectiveCategoryId = categories.some(c => c.id === categoryId) ? categoryId : (categories[0]?.id ?? '');
  const effectiveAccountId = accountId || defaultAccount;
  const documents = (options.data?.documents ?? []).filter(doc => !caseId || doc.caseId === caseId || doc.caseId === null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const amountCents = parseAmount(amount);
    if (!amountCents || amountCents <= 0) {
      mutation.setError('Informe um valor maior que zero.');
      return;
    }
    if (!effectiveCategoryId) {
      mutation.setError('Selecione uma categoria.');
      return;
    }
    if (kind === 'expense' && reimbursable && !clientId && !caseId) {
      mutation.setError('Custas reembolsáveis precisam estar vinculadas a um cliente ou caso.');
      return;
    }
    if (settledNow && !effectiveAccountId) {
      mutation.setError('Selecione a conta para registrar a baixa imediata.');
      return;
    }
    const payload: Record<string, unknown> = {
      kind,
      description: description.trim(),
      counterparty: counterparty.trim(),
      categoryId: effectiveCategoryId,
      accountId: effectiveAccountId || null,
      clientId: clientId || null,
      caseId: caseId || null,
      dueOn,
      competenceOn: competenceOn || undefined,
      amountCents,
      reimbursable: kind === 'expense' ? reimbursable : false,
      receiptDocumentId: receiptDocumentId || null,
      notes: notes.trim(),
      settledNow: recurring ? false : settledNow,
      ...(settledNow && !recurring ? { settledOn: settledOn || today, settlementMethod: method } : {}),
      ...(recurring
        ? {
            recurrence: {
              frequency,
              totalOccurrences: totalOccurrences ? Number(totalOccurrences) : null,
              endsOn: endsOn || null,
            },
          }
        : {}),
    };
    await mutation.submit('create-entry', payload);
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !mutation.pending) close(); }}>
      <DialogContent className={dialogClass} showCloseButton={!mutation.pending}>
        <DialogHeader>
          <DialogTitle>{kind === 'expense' ? 'Nova despesa ou custa' : 'Nova receita'}</DialogTitle>
          <DialogDescription>
            Registre contas a pagar, custas de casos ou outras receitas do escritório. Honorários continuam em Novo honorário.
          </DialogDescription>
        </DialogHeader>

        <form className="grid gap-4" onSubmit={event => void submit(event)}>
          <ChoiceGroup
            label="Tipo do lançamento"
            value={kind}
            onChange={next => {
              setKind(next);
              if (next === 'income') setReimbursable(false);
            }}
            options={[
              { value: 'expense', label: 'Despesa / custa' },
              { value: 'income', label: 'Outra receita' },
            ]}
          />

          <fieldset disabled={mutation.pending || options.isLoading} className="grid min-w-0 gap-4">
            <Field label="Descrição">
              {id => (
                <Input
                  id={id}
                  required
                  minLength={2}
                  maxLength={180}
                  placeholder={kind === 'expense' ? 'Ex.: Aluguel do escritório, custas iniciais…' : 'Ex.: Reembolso administrativo, rendimento…'}
                  value={description}
                  onChange={event => setDescription(event.target.value)}
                />
              )}
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Valor (R$)">
                {id => (
                  <Input
                    id={id}
                    required
                    inputMode="decimal"
                    placeholder="0,00"
                    value={amount}
                    onChange={event => setAmount(event.target.value)}
                  />
                )}
              </Field>
              <Field label="Vencimento">
                {id => <Input id={id} type="date" required value={dueOn} onChange={event => setDueOn(event.target.value)} />}
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Categoria">
                {id => (
                  <select id={id} className={controlClass} value={effectiveCategoryId} onChange={event => setCategoryId(event.target.value)}>
                    {categories.map(cat => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Conta">
                {id => (
                  <select id={id} className={controlClass} value={effectiveAccountId} onChange={event => setAccountId(event.target.value)}>
                    <option value="">Sem conta definida</option>
                    {accounts.map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={kind === 'expense' ? 'Fornecedor / favorecido (opcional)' : 'Pagador (opcional)'}>
                {id => <Input id={id} maxLength={160} value={counterparty} onChange={event => setCounterparty(event.target.value)} />}
              </Field>
              <Field label="Competência (opcional)">
                {id => <Input id={id} type="date" value={competenceOn} onChange={event => setCompetenceOn(event.target.value)} />}
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Cliente (opcional)">
                {id => (
                  <select id={id} className={controlClass} value={clientId} onChange={event => setClientId(event.target.value)}>
                    <option value="">Nenhum cliente</option>
                    {(options.data?.clients ?? []).map(client => (
                      <option key={client.id} value={client.id}>
                        {client.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Caso (opcional)">
                {id => (
                  <select id={id} className={controlClass} value={caseId} onChange={event => setCaseId(event.target.value)}>
                    <option value="">Nenhum caso</option>
                    {(options.data?.cases ?? []).map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>

            {kind === 'expense' && (
              <label className="flex min-h-11 items-center gap-2.5 text-sm md:min-h-8">
                <input
                  type="checkbox"
                  checked={reimbursable}
                  onChange={event => setReimbursable(event.target.checked)}
                  className="size-4 rounded border-input accent-primary"
                />
                <span>Custa reembolsável pelo cliente (adiantamento fora da DRE)</span>
              </label>
            )}

            <div className="flex flex-wrap gap-4">
              <label className="flex min-h-11 items-center gap-2.5 text-sm md:min-h-8">
                <input
                  type="checkbox"
                  checked={settledNow}
                  onChange={event => {
                    setSettledNow(event.target.checked);
                    if (event.target.checked) setRecurring(false);
                  }}
                  className="size-4 rounded border-input accent-primary"
                />
                <span>{kind === 'expense' ? 'Já pago' : 'Já recebido'}</span>
              </label>

              <label className="flex min-h-11 items-center gap-2.5 text-sm md:min-h-8">
                <input
                  type="checkbox"
                  checked={recurring}
                  onChange={event => {
                    setRecurring(event.target.checked);
                    if (event.target.checked) setSettledNow(false);
                  }}
                  className="size-4 rounded border-input accent-primary"
                />
                <span>Repetir periodicamente</span>
              </label>
            </div>

            {settledNow && !recurring && (
              <div className="grid gap-4 rounded-lg bg-canvas p-3.5 sm:grid-cols-2">
                <Field label={kind === 'expense' ? 'Data do pagamento' : 'Data do recebimento'}>
                  {id => <Input id={id} type="date" max={today} required value={settledOn} onChange={event => setSettledOn(event.target.value)} />}
                </Field>
                <Field label="Meio">
                  {id => (
                    <select
                      id={id}
                      className={controlClass}
                      value={method}
                      onChange={event => {
                        const parsed = settlementMethod.safeParse(event.target.value);
                        if (parsed.success) setMethod(parsed.data);
                      }}
                    >
                      {settlementMethod.options.map(value => (
                        <option key={value} value={value}>
                          {settlementMethodLabels[value]}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              </div>
            )}

            {recurring && (
              <div className="grid gap-4 rounded-lg bg-canvas p-3.5 sm:grid-cols-3">
                <Field label="Frequência">
                  {id => (
                    <select
                      id={id}
                      className={controlClass}
                      value={frequency}
                      onChange={event => {
                        const parsed = recurrenceFrequency.safeParse(event.target.value);
                        if (parsed.success) setFrequency(parsed.data);
                      }}
                    >
                      {recurrenceFrequency.options.map(value => (
                        <option key={value} value={value}>
                          {frequencyLabels[value]}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Total de ocorrências (opcional)">
                  {id => <Input id={id} type="number" min={2} max={600} placeholder="Sem limite" value={totalOccurrences} onChange={event => setTotalOccurrences(event.target.value)} />}
                </Field>
                <Field label="Termina em (opcional)">
                  {id => <Input id={id} type="date" value={endsOn} onChange={event => setEndsOn(event.target.value)} />}
                </Field>
              </div>
            )}

            {documents.length > 0 && (
              <Field label="Comprovante no Cofre (opcional)">
                {id => (
                  <select id={id} className={controlClass} value={receiptDocumentId} onChange={event => setReceiptDocumentId(event.target.value)}>
                    <option value="">Nenhum comprovante</option>
                    {documents.map(doc => (
                      <option key={doc.id} value={doc.id}>
                        {doc.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}

            <Field label="Observações (opcional)">
              {id => <Textarea id={id} maxLength={4000} rows={2} value={notes} onChange={event => setNotes(event.target.value)} />}
            </Field>
          </fieldset>

          <Failure message={mutation.error} />

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={mutation.pending} onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.pending || options.isLoading}>
              {mutation.pending ? 'Salvando…' : 'Salvar lançamento'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type DetailAction =
  | { kind: 'settle' }
  | { kind: 'reverse'; settlement: FinanceSettlement }
  | { kind: 'cancel' }
  | { kind: 'bill' }
  | { kind: 'write-off' };

export function DetailEntryDialog({
  entryId,
  close,
  changed,
}: {
  entryId: string;
  close: () => void;
  changed: () => void;
}) {
  const queryClient = useQueryClient();
  const key = [...WORKSPACE_KEY, 'finance-entry', entryId];
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => financeCall('get-entry', { entryId }, financeEntryDetailDto, signal),
  });
  const detail = query.data ?? null;
  const entry = detail?.entry ?? null;
  const error = !detail && query.error ? (query.error instanceof Error ? query.error.message : 'Não foi possível carregar o lançamento.') : '';
  const [action, setAction] = useState<DetailAction | null>(null);
  const [busy, setBusy] = useState(false);

  function updateDetail(next: FinanceEntryDetail) {
    queryClient.setQueryData(key, next);
    setAction(null);
    changed();
  }

  const status = entry ? entryStatusInfo(entry) : null;

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
      <DialogContent className={dialogClass} showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle className="break-words">{entry?.description ?? 'Lançamento'}</DialogTitle>
          <DialogDescription>
            {entry
              ? `${entry.kind === 'expense' ? 'Despesa' : 'Receita'} · ${entry.categoryName}${entry.counterparty ? ` · ${entry.counterparty}` : ''}`
              : 'Carregando detalhes…'}
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <div className="flex flex-wrap items-center gap-3">
            <Failure message={error} />
            <Button variant="outline" onClick={() => void query.refetch()}>
              Tentar novamente
            </Button>
          </div>
        ) : !detail || !entry ? (
          <p role="status" className="text-[13.5px] text-muted-foreground">
            Carregando lançamento…
          </p>
        ) : action?.kind === 'settle' ? (
          <SettleForm entry={entry} back={() => setAction(null)} busy={setBusy} saved={updateDetail} />
        ) : action?.kind === 'reverse' ? (
          <ReasonForm
            title="Estornar baixa"
            description={`Estornar ${money(action.settlement.amountCents)} registrado em ${dateLabel(action.settlement.settledOn)}. O histórico permanece registrado.`}
            label="Motivo do estorno"
            submitLabel="Confirmar estorno"
            operation="reverse-settlement"
            payload={{ settlementId: action.settlement.id }}
            back={() => setAction(null)}
            busy={setBusy}
            saved={updateDetail}
          />
        ) : action?.kind === 'cancel' ? (
          <ReasonForm
            title="Cancelar lançamento"
            description="O lançamento sai das previsões e mantém seu registro no histórico."
            label="Motivo do cancelamento"
            submitLabel="Confirmar cancelamento"
            destructive
            operation="cancel-entry"
            payload={{ entryId: entry.id }}
            back={() => setAction(null)}
            busy={setBusy}
            saved={updateDetail}
          />
        ) : action?.kind === 'write-off' ? (
          <ReasonForm
            title="Absorver custa pelo escritório"
            description="A custa deixa de aguardar reembolso do cliente e passa a compor os custos de casos na DRE."
            label="Motivo da absorção"
            submitLabel="Confirmar absorção"
            operation="write-off-reimbursement"
            payload={{ entryId: entry.id }}
            back={() => setAction(null)}
            busy={setBusy}
            saved={updateDetail}
          />
        ) : action?.kind === 'bill' ? (
          <BillReimbursementForm
            entries={[entry]}
            back={() => setAction(null)}
            busy={setBusy}
            saved={() => {
              setAction(null);
              void query.refetch();
              changed();
            }}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px]">
              {status && <StatusText tone={status.tone}>{status.text}</StatusText>}
              {entry.clientId && entry.clientName && (
                <>
                  <span aria-hidden="true" className="text-muted-foreground">·</span>
                  <Link className={linkClass} href={clientHref(entry.clientId)}>
                    {entry.clientName}
                  </Link>
                </>
              )}
              {entry.caseId && entry.caseName && (
                <>
                  <span aria-hidden="true" className="text-muted-foreground">·</span>
                  <Link className={linkClass} href={`/app/vault/cases/${encodeURIComponent(entry.caseId)}`}>
                    {entry.caseName}
                  </Link>
                </>
              )}
            </div>

            {entry.notes && <p className="whitespace-pre-wrap break-words text-[13.5px] text-muted-foreground">{entry.notes}</p>}

            <Facts
              items={[
                ['Valor', money(entry.amountCents)],
                [entry.kind === 'income' ? 'Recebido' : 'Pago', money(entry.settledCents)],
                ['Saldo', money(entry.pendingCents)],
                ['Vencimento', dateLabel(entry.dueOn)],
                ['Competência', dateLabel(entry.competenceOn)],
                ...(entry.accountName ? [['Conta prevista', entry.accountName] as const] : []),
                ...(entry.receiptDocumentName ? [['Comprovante', entry.receiptDocumentName] as const] : []),
              ]}
            />

            {entry.reimbursable && (
              <section className="flex flex-col gap-2 rounded-lg bg-canvas p-4 text-[13.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">Custa reembolsável</span>
                  <StatusText
                    tone={
                      entry.reimbursementStatus === 'reimbursed'
                        ? 'success'
                        : entry.reimbursementStatus === 'pending'
                          ? 'warning'
                          : 'muted'
                    }
                  >
                    {reimbursementStatusLabels[entry.reimbursementStatus]}
                  </StatusText>
                </div>
                {entry.reimbursementAgreementId && (
                  <p className="text-muted-foreground">
                    {entry.reimbursementTotalCents
                      ? `Recebido ${money(entry.reimbursementReceivedCents ?? 0)} de ${money(entry.reimbursementTotalCents)}. `
                      : ''}
                    <Link
                      className={linkClass}
                      href={financeHref('honorarios', { agreementId: entry.reimbursementAgreementId })}
                    >
                      Abrir cobrança de reembolso
                    </Link>
                  </p>
                )}
                {entry.writeOffReason && (
                  <p className="text-muted-foreground">Motivo da absorção: {entry.writeOffReason}</p>
                )}
                {entry.reimbursementStatus === 'pending' && entry.status !== 'cancelled' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button variant="default" className={rowAction} onClick={() => setAction({ kind: 'bill' })}>
                      Cobrar do cliente
                    </Button>
                    <Button variant="outline" className={rowAction} onClick={() => setAction({ kind: 'write-off' })}>
                      Absorver custa
                    </Button>
                  </div>
                )}
              </section>
            )}

            {entry.pendingCents > 0 && entry.status !== 'cancelled' && (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setAction({ kind: 'settle' })}>
                  {entry.kind === 'income' ? 'Registrar recebimento' : 'Registrar pagamento'}
                </Button>
              </div>
            )}

            <section className="flex flex-col gap-1">
              <h3 className="text-[17px] tracking-[-0.01em]">Histórico de baixas</h3>
              {detail.settlements.length ? (
                <div className="flex flex-col">
                  {detail.settlements.map(settlement => (
                    <div key={settlement.id} className="border-b border-border py-2.5 last:border-none">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-sm tabular-nums">
                            {money(settlement.amountCents)} · {settlementMethodLabels[settlement.method]} · {settlement.accountName}
                          </p>
                          <p className="text-[12.5px] text-muted-foreground">
                            {dateLabel(settlement.settledOn)} · {settlement.createdByName}
                          </p>
                        </div>
                        {!settlement.reversal && entry.status !== 'cancelled' && (
                          <Button variant="ghost" className={rowAction} onClick={() => setAction({ kind: 'reverse', settlement })}>
                            Estornar baixa
                          </Button>
                        )}
                      </div>
                      {settlement.notes && <p className="mt-1 text-[13px] text-muted-foreground">{settlement.notes}</p>}
                      {settlement.reversal && (
                        <p className="mt-1 text-[13px] text-destructive">
                          Estornada por {settlement.reversal.createdByName}. Motivo: {settlement.reversal.reason}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-1 text-[13.5px] text-muted-foreground">Nenhuma baixa registrada.</p>
              )}
            </section>

            {entry.status === 'cancelled' ? (
              <p className="border-t border-border pt-4 text-[13.5px] text-muted-foreground">
                Cancelado. Motivo: {entry.cancelReason}
              </p>
            ) : (
              <div className="flex flex-col items-start gap-1 border-t border-border pt-4">
                <Button
                  variant="ghost"
                  className={`-ml-2 text-destructive hover:text-destructive ${rowAction}`}
                  disabled={entry.settledCents > 0}
                  onClick={() => setAction({ kind: 'cancel' })}
                >
                  Cancelar lançamento
                </Button>
                <p className="text-xs text-muted-foreground">
                  {entry.settledCents > 0
                    ? 'Estorne as baixas ativas antes de cancelar este lançamento.'
                    : 'O cancelamento retira o lançamento das previsões e preserva o histórico.'}
                </p>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SettleForm({
  entry,
  back,
  busy,
  saved,
}: {
  entry: FinanceEntry;
  back: () => void;
  busy: (v: boolean) => void;
  saved: (detail: FinanceEntryDetail) => void;
}) {
  const today = saoPauloToday();
  const options = useFinanceOptions(true);
  const accounts = options.data?.accounts ?? [];
  const defaultAccount = entry.accountId || accounts.find(a => a.isDefault)?.id || accounts[0]?.id || '';
  const [accountId, setAccountId] = useState(defaultAccount);
  const [amount, setAmount] = useState(amountInput(entry.pendingCents));
  const [settledOn, setSettledOn] = useState(today);
  const [method, setMethod] = useState<FinanceSettlement['method']>('pix');
  const [notes, setNotes] = useState('');
  const mutation = useFinanceMutation(financeEntryDetailDto, saved);

  useEffect(() => {
    busy(mutation.pending);
    return () => busy(false);
  }, [busy, mutation.pending]);

  const effectiveAccountId = accountId || defaultAccount;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const amountCents = parseAmount(amount);
    if (!amountCents || amountCents > entry.pendingCents || settledOn > today || !effectiveAccountId) {
      mutation.setError('Informe conta, valor dentro do saldo e data válida até hoje.');
      return;
    }
    await mutation.submit('settle-entry', {
      entryId: entry.id,
      accountId: effectiveAccountId,
      amountCents,
      settledOn,
      method,
      notes: notes.trim(),
    });
  }

  return (
    <form className="grid gap-4" onSubmit={event => void submit(event)}>
      <div className="grid gap-1">
        <h3 className="text-[17px] tracking-[-0.01em]">{entry.kind === 'income' ? 'Registrar recebimento' : 'Registrar pagamento'}</h3>
        <p className="text-[13.5px] text-muted-foreground">Saldo atual: {money(entry.pendingCents)}.</p>
      </div>
      <fieldset disabled={mutation.pending} className="grid gap-4">
        <Field label="Conta">
          {id => (
            <select id={id} className={controlClass} value={effectiveAccountId} onChange={event => setAccountId(event.target.value)}>
              {accounts.map(acc => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Valor (R$)">
            {id => <Input id={id} required inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} />}
          </Field>
          <Field label="Data">
            {id => <Input id={id} required type="date" max={today} value={settledOn} onChange={event => setSettledOn(event.target.value)} />}
          </Field>
        </div>
        <Field label="Meio">
          {id => (
            <select
              id={id}
              className={controlClass}
              value={method}
              onChange={event => {
                const parsed = settlementMethod.safeParse(event.target.value);
                if (parsed.success) setMethod(parsed.data);
              }}
            >
              {settlementMethod.options.map(value => (
                <option key={value} value={value}>
                  {settlementMethodLabels[value]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Observação (opcional)">
          {id => <Textarea id={id} maxLength={2000} rows={2} value={notes} onChange={event => setNotes(event.target.value)} />}
        </Field>
      </fieldset>
      <Failure message={mutation.error} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={mutation.pending} onClick={back}>
          Voltar
        </Button>
        <Button type="submit" disabled={mutation.pending}>
          {mutation.pending ? 'Salvando…' : 'Salvar baixa'}
        </Button>
      </div>
    </form>
  );
}

function ReasonForm({
  title,
  description,
  label,
  submitLabel,
  destructive = false,
  operation,
  payload,
  back,
  busy,
  saved,
}: {
  title: string;
  description: string;
  label: string;
  submitLabel: string;
  destructive?: boolean;
  operation: 'reverse-settlement' | 'cancel-entry' | 'write-off-reimbursement';
  payload: Record<string, unknown>;
  back: () => void;
  busy: (v: boolean) => void;
  saved: (detail: FinanceEntryDetail) => void;
}) {
  const [reason, setReason] = useState('');
  const mutation = useFinanceMutation(financeEntryDetailDto, saved);

  useEffect(() => {
    busy(mutation.pending);
    return () => busy(false);
  }, [busy, mutation.pending]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (reason.trim().length < 3) {
      mutation.setError('Informe o motivo com pelo menos 3 caracteres.');
      return;
    }
    await mutation.submit(operation, { ...payload, reason: reason.trim() });
  }

  return (
    <form className="grid gap-4" onSubmit={event => void submit(event)}>
      <div className="grid gap-1">
        <h3 className="text-[17px] tracking-[-0.01em]">{title}</h3>
        <p className="text-[13.5px] text-muted-foreground">{description}</p>
      </div>
      <Field label={label}>
        {id => <Textarea id={id} required minLength={3} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} />}
      </Field>
      <Failure message={mutation.error} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={mutation.pending} onClick={back}>
          Voltar
        </Button>
        <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={mutation.pending}>
          {mutation.pending ? 'Salvando…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function BillReimbursementDialog({
  entries,
  close,
  saved,
}: {
  entries: FinanceEntry[];
  close: () => void;
  saved: (agreementId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
      <DialogContent className={dialogClass} showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>Cobrar reembolso de custas</DialogTitle>
          <DialogDescription>
            Gera uma cobrança de reembolso em Honorários (rotulada como Reembolso de custas, fora da receita da DRE).
          </DialogDescription>
        </DialogHeader>
        <BillReimbursementForm entries={entries} back={close} busy={setBusy} saved={saved} />
      </DialogContent>
    </Dialog>
  );
}

function BillReimbursementForm({
  entries,
  back,
  busy,
  saved,
}: {
  entries: FinanceEntry[];
  back: () => void;
  busy: (v: boolean) => void;
  saved: (agreementId: string) => void;
}) {
  const today = saoPauloToday();
  const options = useFinanceOptions(true);
  const initialClient = entries.find(e => e.clientId)?.clientId ?? '';
  const [clientId, setClientId] = useState(initialClient);
  const [title, setTitle] = useState(entries.length === 1 ? `Reembolso: ${entries[0]!.description}` : 'Reembolso de custas');
  const [dueOn, setDueOn] = useState(today);
  const [installmentCount, setInstallmentCount] = useState('1');
  const [notes, setNotes] = useState('');
  const mutation = useFinanceMutation(billReimbursementDto, result => saved(result.agreementId));

  useEffect(() => {
    busy(mutation.pending);
    return () => busy(false);
  }, [busy, mutation.pending]);

  const totalCents = entries.reduce((sum, item) => sum + item.amountCents, 0);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!clientId) {
      mutation.setError('Selecione o cliente para emitir o reembolso.');
      return;
    }
    await mutation.submit('bill-reimbursement', {
      entryIds: entries.map(e => e.id),
      clientId,
      title: title.trim() || undefined,
      dueOn,
      installmentCount: Math.max(1, Math.min(24, Number(installmentCount) || 1)),
      notes: notes.trim(),
    });
  }

  return (
    <form className="grid gap-4" onSubmit={event => void submit(event)}>
      <div className="rounded-lg bg-canvas p-3.5 text-[13.5px]">
        <p className="font-medium tabular-nums">
          {entries.length === 1 ? '1 custa selecionada' : `${entries.length} custas selecionadas`} · Total {money(totalCents)}
        </p>
        <ul className="mt-1.5 flex flex-col gap-0.5 text-muted-foreground">
          {entries.map(item => (
            <li key={item.id} className="flex justify-between gap-2">
              <span className="truncate">{item.description}</span>
              <span className="shrink-0 tabular-nums">{money(item.amountCents)}</span>
            </li>
          ))}
        </ul>
      </div>

      <fieldset disabled={mutation.pending} className="grid gap-4">
        <Field label="Cliente">
          {id => (
            <select id={id} className={controlClass} required value={clientId} onChange={event => setClientId(event.target.value)}>
              <option value="">Selecione um cliente</option>
              {(options.data?.clients ?? []).map(client => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Título da cobrança">
          {id => <Input id={id} required minLength={2} maxLength={180} value={title} onChange={event => setTitle(event.target.value)} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Primeiro vencimento">
            {id => <Input id={id} type="date" required value={dueOn} onChange={event => setDueOn(event.target.value)} />}
          </Field>
          <Field label="Parcelas">
            {id => <Input id={id} type="number" min={1} max={24} required value={installmentCount} onChange={event => setInstallmentCount(event.target.value)} />}
          </Field>
        </div>
        <Field label="Observações (opcional)">
          {id => <Textarea id={id} maxLength={4000} rows={2} value={notes} onChange={event => setNotes(event.target.value)} />}
        </Field>
      </fieldset>

      <Failure message={mutation.error} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={mutation.pending} onClick={back}>
          Voltar
        </Button>
        <Button type="submit" disabled={mutation.pending}>
          {mutation.pending ? 'Gerando…' : 'Gerar cobrança de reembolso'}
        </Button>
      </div>
    </form>
  );
}

export function TransferDialog({
  close,
  saved,
}: {
  close: () => void;
  saved: () => void;
}) {
  const today = saoPauloToday();
  const options = useFinanceOptions(true);
  const accounts = options.data?.accounts ?? [];
  const [fromAccountId, setFromAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [transferredOn, setTransferredOn] = useState(today);
  const [notes, setNotes] = useState('');
  const mutation = useFinanceMutation(financeTransferDto, () => saved());

  const effectiveFrom = fromAccountId || accounts[0]?.id || '';
  const effectiveTo = toAccountId || accounts.find(a => a.id !== effectiveFrom)?.id || '';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const amountCents = parseAmount(amount);
    if (!amountCents || amountCents <= 0) {
      mutation.setError('Informe um valor maior que zero.');
      return;
    }
    if (!effectiveFrom || !effectiveTo || effectiveFrom === effectiveTo) {
      mutation.setError('Escolha duas contas diferentes para a transferência.');
      return;
    }
    await mutation.submit('create-transfer', {
      fromAccountId: effectiveFrom,
      toAccountId: effectiveTo,
      amountCents,
      transferredOn,
      notes: notes.trim(),
    });
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !mutation.pending) close(); }}>
      <DialogContent className={dialogClass} showCloseButton={!mutation.pending}>
        <DialogHeader>
          <DialogTitle>Transferência entre contas</DialogTitle>
          <DialogDescription>
            Movimenta saldo entre contas do próprio escritório (ex.: saque da Conta Asaas para a Conta principal) sem afetar a DRE.
          </DialogDescription>
        </DialogHeader>

        {accounts.length < 2 && !options.isLoading ? (
          <div className="flex flex-col gap-4">
            <p className="text-[13.5px] text-muted-foreground">
              Cadastre ao menos duas contas ativas para registrar transferências.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={close}>
                Fechar
              </Button>
              <Button asChild>
                <Link href="/app/finance/contas">Abrir contas</Link>
              </Button>
            </div>
          </div>
        ) : (
          <form className="grid gap-4" onSubmit={event => void submit(event)}>
            <fieldset disabled={mutation.pending || options.isLoading} className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Conta de origem">
                  {id => (
                    <select id={id} className={controlClass} value={effectiveFrom} onChange={event => setFromAccountId(event.target.value)}>
                      {accounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Conta de destino">
                  {id => (
                    <select id={id} className={controlClass} value={effectiveTo} onChange={event => setToAccountId(event.target.value)}>
                      {accounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Valor (R$)">
                  {id => <Input id={id} required inputMode="decimal" placeholder="0,00" value={amount} onChange={event => setAmount(event.target.value)} />}
                </Field>
                <Field label="Data">
                  {id => <Input id={id} type="date" max={today} required value={transferredOn} onChange={event => setTransferredOn(event.target.value)} />}
                </Field>
              </div>
              <Field label="Observação (opcional)">
                {id => <Textarea id={id} maxLength={1000} rows={2} value={notes} onChange={event => setNotes(event.target.value)} />}
              </Field>
            </fieldset>
            <Failure message={mutation.error} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" disabled={mutation.pending} onClick={close}>
                Cancelar
              </Button>
              <Button type="submit" disabled={mutation.pending || options.isLoading}>
                {mutation.pending ? 'Salvando…' : 'Registrar transferência'}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

const linkClass = 'underline decoration-border-strong underline-offset-4 hover:decoration-current';
const rowAction = 'h-11 text-[13px] md:h-[30px]';
