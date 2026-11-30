'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from '@/components/lume/canvas-navigation';
import {
  financeEntriesListDto,
  financeRecurrenceDto,
  financeRecurrencesListDto,
  type FinanceEntry,
} from '@/lib/finance/contracts';
import { invalidateWorkspaceAreas, queryErrorMessage, WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { CanvasRow, CanvasSection } from '@/components/canvas/canvas-page';
import { Chip, ChoiceGroup, SegmentedBar, StatusText } from '@/components/canvas/canvas-controls';
import { EmptyRows, RowsLoading } from '@/components/agenda-rows';
import { Button } from '@/components/ui/button';
import { dateLabel, money } from '@/components/honorarios/editor';
import { controlClass, Failure } from '@/components/honorarios/fields';
import {
  entryStatusInfo,
  financeCall,
  frequencyLabels,
  reimbursementStatusLabels,
  useFinanceMutation,
} from './client';
import { BillReimbursementDialog, DetailEntryDialog, useFinanceOptions } from './entry-dialogs';

type EntryViewFilter = 'open' | 'overdue' | 'settled' | 'cancelled' | 'all';
const pageSize = 30;

export function FinanceEntriesView({ searchQuery }: { searchQuery: string }) {
  const params = useSearchParams();
  const debouncedSearch = useDebouncedValue(searchQuery);
  const initialStatus = params.get('status');
  const [view, setView] = useState<EntryViewFilter>(
    initialStatus === 'overdue' || initialStatus === 'settled' || initialStatus === 'cancelled' || initialStatus === 'all'
      ? initialStatus
      : 'open',
  );
  const [kind, setKind] = useState<'' | 'expense' | 'income'>('');
  const [reimbursableOnly, setReimbursableOnly] = useState(() => params.get('custas') === '1');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [offset, setOffset] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openEntryId, setOpenEntryId] = useState<string | null>(null);
  const [billingEntries, setBillingEntries] = useState<FinanceEntry[] | null>(null);
  const [showRecurrences, setShowRecurrences] = useState(false);
  const [notice, setNotice] = useState('');

  const options = useFinanceOptions(true);

  const listQuery = useQuery({
    queryKey: [
      ...WORKSPACE_KEY,
      'finance-entries',
      { view, kind, reimbursableOnly, categoryId, accountId, query: debouncedSearch, offset },
    ],
    queryFn: ({ signal }) =>
      financeCall(
        'list-entries',
        {
          view,
          kind: kind || undefined,
          reimbursableOnly,
          categoryId: categoryId || undefined,
          accountId: accountId || undefined,
          query: debouncedSearch || undefined,
          limit: pageSize,
          offset,
        },
        financeEntriesListDto,
        signal,
      ),
    placeholderData: keepPreviousData,
  });

  const recurrencesQuery = useQuery({
    queryKey: [...WORKSPACE_KEY, 'finance-recurrences'],
    queryFn: ({ signal }) => financeCall('list-recurrences', { includeInactive: false }, financeRecurrencesListDto, signal),
    enabled: showRecurrences,
  });

  const extendMutation = useFinanceMutation(financeRecurrenceDto, () => {
    setNotice('Próximas ocorrências geradas.');
    invalidateWorkspaceAreas(['finance']);
  });
  const cancelRecMutation = useFinanceMutation(financeRecurrenceDto, () => {
    setNotice('Recorrência encerrada.');
    invalidateWorkspaceAreas(['finance']);
  });

  const entries = listQuery.data?.entries ?? [];
  const summary = listQuery.data?.summary ?? null;
  const total = listQuery.data?.total ?? 0;

  const selectedEntries = entries.filter(e => selectedIds.includes(e.id) && e.reimbursable && e.reimbursementStatus === 'pending');

  function toggleSelect(entry: FinanceEntry) {
    setSelectedIds(current =>
      current.includes(entry.id) ? current.filter(id => id !== entry.id) : [...current, entry.id],
    );
  }

  function refresh() {
    invalidateWorkspaceAreas(['finance', 'honorarios']);
  }

  const hasFilters = Boolean(kind || reimbursableOnly || categoryId || accountId);

  return (
    <div className="flex flex-col gap-5">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <ChoiceGroup
          label="Situação dos lançamentos"
          value={view}
          onChange={next => {
            setView(next);
            setOffset(0);
          }}
          options={[
            { value: 'open', label: 'Em aberto' },
            { value: 'overdue', label: 'Vencidos' },
            { value: 'settled', label: 'Quitados' },
            { value: 'cancelled', label: 'Cancelados' },
            { value: 'all', label: 'Todos' },
          ]}
        />

        <Chip
          pressed={reimbursableOnly}
          onClick={() => {
            setReimbursableOnly(v => !v);
            setOffset(0);
            setSelectedIds([]);
          }}
        >
          Custas de casos
        </Chip>

        <Chip pressed={showRecurrences} onClick={() => setShowRecurrences(v => !v)}>
          Recorrências
        </Chip>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Filtrar por tipo"
          className={`${controlClass} w-auto min-w-36`}
          value={kind}
          onChange={event => {
            const val = event.target.value;
            setKind(val === 'expense' || val === 'income' ? val : '');
            setOffset(0);
          }}
        >
          <option value="">Despesas e receitas</option>
          <option value="expense">Somente despesas</option>
          <option value="income">Somente receitas</option>
        </select>

        <select
          aria-label="Filtrar por categoria"
          className={`${controlClass} w-auto min-w-44`}
          value={categoryId}
          onChange={event => {
            setCategoryId(event.target.value);
            setOffset(0);
          }}
        >
          <option value="">Todas as categorias</option>
          {(options.data?.categories ?? []).map(cat => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por conta"
          className={`${controlClass} w-auto min-w-40`}
          value={accountId}
          onChange={event => {
            setAccountId(event.target.value);
            setOffset(0);
          }}
        >
          <option value="">Todas as contas</option>
          {(options.data?.accounts ?? []).map(acc => (
            <option key={acc.id} value={acc.id}>
              {acc.name}
            </option>
          ))}
        </select>

        {hasFilters && (
          <Button
            type="button"
            variant="ghost"
            className="h-9 text-[12.5px] text-muted-foreground max-md:h-11"
            onClick={() => {
              setKind('');
              setReimbursableOnly(false);
              setCategoryId('');
              setAccountId('');
              setOffset(0);
              setSelectedIds([]);
            }}
          >
            Limpar filtros
          </Button>
        )}
      </div>

      {/* Summary bar */}
      {summary && summary.totalCents > 0 && (
        <section aria-label="Totais dos lançamentos" className="rounded-4xl bg-canvas px-[26px] pt-[22px] pb-5 max-md:rounded-[24px] max-md:px-5">
          <SegmentedBar
            className="h-2.5"
            label={`Vencidos ${money(summary.overdueCents)}, a vencer ${money(Math.max(0, summary.pendingCents - summary.overdueCents))}, quitados ${money(summary.settledCents)}`}
            parts={[
              { value: summary.overdueCents, tone: 'danger' },
              { value: Math.max(0, summary.pendingCents - summary.overdueCents), tone: 'muted' },
              { value: summary.settledCents, tone: 'success' },
            ]}
          />
          <dl className="mt-3 grid grid-cols-3 gap-2.5 max-sm:grid-cols-1">
            <div>
              <dd className="text-[22px] leading-[1.2] tracking-[-0.015em] tabular-nums max-md:text-lg">{money(summary.overdueCents)}</dd>
              <dt><StatusText tone="danger" className="text-[13px]">Vencidos</StatusText></dt>
            </div>
            <div className="sm:text-center">
              <dd className="text-[22px] leading-[1.2] tracking-[-0.015em] tabular-nums max-md:text-lg">
                {money(Math.max(0, summary.pendingCents - summary.overdueCents))}
              </dd>
              <dt><StatusText tone="muted" className="text-[13px]">A vencer</StatusText></dt>
            </div>
            <div className="sm:text-right">
              <dd className="text-[22px] leading-[1.2] tracking-[-0.015em] tabular-nums max-md:text-lg">{money(summary.settledCents)}</dd>
              <dt><StatusText tone="success" className="text-[13px]">Quitados</StatusText></dt>
            </div>
          </dl>
        </section>
      )}

      {/* Batch reimbursement bar */}
      {selectedEntries.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-canvas px-4 py-3 text-[13.5px]">
          <span className="tabular-nums">
            {selectedEntries.length} {selectedEntries.length === 1 ? 'custa selecionada' : 'custas selecionadas'} ·{' '}
            {money(selectedEntries.reduce((sum, e) => sum + e.amountCents, 0))}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setSelectedIds([])}>
              Limpar seleção
            </Button>
            <Button onClick={() => setBillingEntries(selectedEntries)}>
              Cobrar reembolso do cliente
            </Button>
          </div>
        </div>
      )}

      {notice && (
        <p role="status" className="text-[13px] text-muted-foreground">
          {notice}
        </p>
      )}

      {/* Recurrences panel */}
      {showRecurrences && (
        <CanvasSection title="Recorrências ativas">
          <Failure message={extendMutation.error || cancelRecMutation.error} />
          {recurrencesQuery.isLoading ? (
            <RowsLoading label="Carregando recorrências" rows={2} />
          ) : recurrencesQuery.error ? (
            <Failure message={queryErrorMessage(recurrencesQuery.error, 'Não foi possível carregar as recorrências.')} />
          ) : recurrencesQuery.data?.recurrences.length ? (
            <div className="flex flex-col gap-1">
              {recurrencesQuery.data.recurrences.map(rec => (
                <div key={rec.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md px-3 py-2.5 hover:bg-accent">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{rec.description}</p>
                    <p className="text-[12.5px] text-muted-foreground">
                      {frequencyLabels[rec.frequency]} (dia {rec.anchorDay}) · {rec.categoryName} · {rec.generatedCount} geradas
                      {rec.nextDueOn ? ` · próxima em ${dateLabel(rec.nextDueOn)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium tabular-nums">{money(rec.amountCents)}</span>
                    <Button
                      variant="outline"
                      className="h-9 text-[12.5px] max-md:h-11"
                      disabled={extendMutation.pending || !rec.nextDueOn}
                      onClick={() => void extendMutation.submit('extend-recurrence', { recurrenceId: rec.id, count: 12 })}
                    >
                      Gerar +12
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-9 text-[12.5px] text-destructive hover:text-destructive max-md:h-11"
                      disabled={cancelRecMutation.pending}
                      onClick={() =>
                        void cancelRecMutation.submit('cancel-recurrence', {
                          recurrenceId: rec.id,
                          cancelOpenFuture: true,
                          reason: 'Recorrência encerrada pelo escritório.',
                        })
                      }
                    >
                      Encerrar
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyRows>Nenhuma recorrência ativa cadastrada.</EmptyRows>
          )}
        </CanvasSection>
      )}

      {/* Entries list */}
      <section aria-label="Lançamentos financeiros" aria-busy={listQuery.isLoading} className="flex flex-col gap-3">
        {listQuery.isLoading ? (
          <RowsLoading label="Carregando lançamentos" />
        ) : listQuery.error ? (
          <div className="flex flex-wrap items-center gap-3">
            <Failure message={queryErrorMessage(listQuery.error, 'Não foi possível carregar os lançamentos.')} />
            <Button variant="outline" onClick={refresh}>
              Tentar novamente
            </Button>
          </div>
        ) : entries.length ? (
          <>
            <div className="flex flex-col gap-0.5">
              {entries.map(entry => {
                const status = entryStatusInfo(entry);
                const canSelectForBilling = reimbursableOnly && entry.reimbursable && entry.reimbursementStatus === 'pending' && entry.status !== 'cancelled';
                const detailParts = [
                  entry.categoryName,
                  entry.counterparty,
                  entry.clientName,
                  entry.caseName,
                  `vence em ${dateLabel(entry.dueOn)}`,
                  entry.reimbursable ? reimbursementStatusLabels[entry.reimbursementStatus] : '',
                ].filter(Boolean);
                const displayAmount =
                  entry.status === 'cancelled'
                    ? entry.amountCents
                    : entry.status === 'settled'
                      ? entry.settledCents
                      : entry.pendingCents;

                return (
                  <div key={entry.id} className="flex items-center gap-2">
                    {canSelectForBilling && (
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${entry.description} para reembolso`}
                        checked={selectedIds.includes(entry.id)}
                        onChange={() => toggleSelect(entry)}
                        className="ml-1 size-4 shrink-0 rounded border-input accent-primary"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <CanvasRow
                        stacked
                        title={entry.description}
                        detail={detailParts.join(' · ')}
                        meta={
                          <span className="text-sm font-medium tabular-nums">
                            {entry.kind === 'income' ? '+' : '−'}
                            {money(displayAmount)}
                          </span>
                        }
                        status={<StatusText tone={status.tone} className="text-[13px]">{status.text}</StatusText>}
                        onClick={() => setOpenEntryId(entry.id)}
                        label={`Abrir ${entry.description}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {total > pageSize && (
              <div className="flex items-center justify-between gap-3 pt-2">
                <span className="text-[12.5px] text-muted-foreground tabular-nums">
                  {offset + 1} a {Math.min(offset + pageSize, total)} de {total}
                </span>
                <div className="flex gap-1">
                  <Button variant="ghost" disabled={offset === 0} onClick={() => setOffset(v => Math.max(0, v - pageSize))}>
                    Anterior
                  </Button>
                  <Button variant="ghost" disabled={offset + pageSize >= total} onClick={() => setOffset(v => v + pageSize)}>
                    Próxima
                  </Button>
                </div>
              </div>
            )}
          </>
        ) : (
          <EmptyRows>
            {reimbursableOnly
              ? 'Nenhuma custa reembolsável encontrada para estes filtros.'
              : 'Nenhum lançamento encontrado para estes filtros.'}
          </EmptyRows>
        )}
      </section>

      {openEntryId && (
        <DetailEntryDialog
          entryId={openEntryId}
          close={() => setOpenEntryId(null)}
          changed={() => {
            setNotice('Lançamento atualizado.');
            refresh();
          }}
        />
      )}

      {billingEntries && (
        <BillReimbursementDialog
          entries={billingEntries}
          close={() => setBillingEntries(null)}
          saved={() => {
            setBillingEntries(null);
            setSelectedIds([]);
            setNotice('Cobrança de reembolso gerada em Honorários.');
            refresh();
          }}
        />
      )}
    </div>
  );
}
