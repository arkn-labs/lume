'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from '@/components/lume/canvas-navigation';
import { ArrowsClockwiseIcon, CreditCardIcon, PlusIcon, WalletIcon } from '@/components/ui/icons';
import {
  accountKind,
  dreGroup,
  financeAccountDto,
  financeAccountsListDto,
  financeCategoriesListDto,
  financeCategoryDto,
  financeTransferDto,
  financeTransfersListDto,
  type FinanceAccount,
  type FinanceCategory,
} from '@/lib/finance/contracts';
import { FINANCE_PATH } from '@/lib/office-routes';
import { invalidateWorkspaceAreas, queryErrorMessage, WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { CanvasHeader, CanvasPage, CanvasSection } from '@/components/canvas/canvas-page';
import { CanvasTrail, ChoiceGroup, StatusText } from '@/components/canvas/canvas-controls';
import { EmptyRows, RowsLoading } from '@/components/agenda-rows';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { amountInput, dateLabel, money, parseAmount } from '@/components/honorarios/editor';
import { controlClass, dialogClass, Failure, Field } from '@/components/honorarios/fields';
import {
  accountKindLabels,
  dreGroupLabels,
  financeCall,
  saoPauloToday,
  signedMoney,
  useFinanceMutation,
} from './client';
import { TransferDialog } from './entry-dialogs';

type SubTab = 'accounts' | 'categories' | 'transfers';

export function FinanceAccountsView() {
  const params = useSearchParams();
  const initialTab = params.get('tab');
  const [tab, setTab] = useState<SubTab>(
    initialTab === 'categories' || initialTab === 'transfers' ? initialTab : 'accounts',
  );
  const [accountDialog, setAccountDialog] = useState<'closed' | 'create' | FinanceAccount>('closed');
  const [categoryDialog, setCategoryDialog] = useState<'closed' | 'create' | FinanceCategory>('closed');
  const [transferOpen, setTransferOpen] = useState(() => params.get('nova') === '1');
  const [notice, setNotice] = useState('');

  const accountsQuery = useQuery({
    queryKey: [...WORKSPACE_KEY, 'finance-accounts'],
    queryFn: ({ signal }) => financeCall('list-accounts', { includeArchived: false }, financeAccountsListDto, signal),
  });

  const categoriesQuery = useQuery({
    queryKey: [...WORKSPACE_KEY, 'finance-categories'],
    queryFn: ({ signal }) => financeCall('list-categories', { includeArchived: false }, financeCategoriesListDto, signal),
    enabled: tab === 'categories',
  });

  const transfersQuery = useQuery({
    queryKey: [...WORKSPACE_KEY, 'finance-transfers'],
    queryFn: ({ signal }) => financeCall('list-transfers', { includeCancelled: false, limit: 50 }, financeTransfersListDto, signal),
    enabled: tab === 'transfers',
  });

  const archiveAccountMut = useFinanceMutation(financeAccountDto, () => {
    setNotice('Conta arquivada.');
    refresh();
  });
  const archiveCategoryMut = useFinanceMutation(financeCategoryDto, () => {
    setNotice('Categoria arquivada.');
    refresh();
  });
  const cancelTransferMut = useFinanceMutation(financeTransferDto, () => {
    setNotice('Transferência cancelada.');
    refresh();
  });

  function refresh() {
    invalidateWorkspaceAreas(['finance']);
  }

  return (
    <>
      <CanvasTrail
        back={{ label: 'Financeiro', href: FINANCE_PATH }}
        icon={<WalletIcon aria-hidden="true" />}
        current="Contas e categorias"
      />
      <CanvasPage width="wide" className="gap-6 md:pt-8">
        <CanvasHeader
          title="Contas e categorias"
          actions={
            tab === 'accounts' ? (
              <Button onClick={() => setAccountDialog('create')}>
                <PlusIcon aria-hidden="true" className="size-3.5" />
                Nova conta
              </Button>
            ) : tab === 'categories' ? (
              <Button onClick={() => setCategoryDialog('create')}>
                <PlusIcon aria-hidden="true" className="size-3.5" />
                Nova categoria
              </Button>
            ) : (
              <Button onClick={() => setTransferOpen(true)}>
                <ArrowsClockwiseIcon aria-hidden="true" className="size-3.5" />
                Nova transferência
              </Button>
            )
          }
        />

        <ChoiceGroup
          label="Configurações financeiras"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'accounts', label: 'Contas' },
            { value: 'categories', label: 'Plano de contas' },
            { value: 'transfers', label: 'Transferências' },
          ]}
        />

        {notice && (
          <p role="status" className="text-[13px] text-muted-foreground">
            {notice}
          </p>
        )}

        <Failure message={archiveAccountMut.error || archiveCategoryMut.error || cancelTransferMut.error} />

        {tab === 'accounts' && (
          accountsQuery.isLoading ? (
            <RowsLoading label="Carregando contas" rows={3} />
          ) : accountsQuery.error || !accountsQuery.data ? (
            <Failure message={queryErrorMessage(accountsQuery.error, 'Não foi possível carregar as contas.')} />
          ) : (
            <div className="flex flex-col gap-3">
              {accountsQuery.data.accounts.map(account => (
                <div key={account.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <CreditCardIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {account.name}{' '}
                        {account.isDefault && <StatusText tone="lume" className="ml-1 text-xs">Padrão</StatusText>}
                      </p>
                      <p className="text-[12.5px] text-muted-foreground">
                        {accountKindLabels[account.kind]}
                        {account.institution ? ` · ${account.institution}` : ''} · Saldo inicial {signedMoney(account.initialBalanceCents)} em{' '}
                        {dateLabel(account.initialBalanceOn)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium tabular-nums">{signedMoney(account.balanceCents)}</span>
                    <Button variant="ghost" className="h-9 text-[12.5px] max-md:h-11" onClick={() => setAccountDialog(account)}>
                      Editar
                    </Button>
                    {!account.isDefault && account.systemCode !== 'asaas' && (
                      <Button
                        variant="ghost"
                        className="h-9 text-[12.5px] text-destructive hover:text-destructive max-md:h-11"
                        disabled={archiveAccountMut.pending}
                        onClick={() => void archiveAccountMut.submit('archive-account', { accountId: account.id, version: account.version })}
                      >
                        Arquivar
                      </Button>
                    )}
                  </div>
                </div>
              ))}
              <div className="flex items-baseline justify-between pt-2 text-sm">
                <span className="text-muted-foreground">Saldo consolidado</span>
                <span className="text-base font-medium tabular-nums">{signedMoney(accountsQuery.data.totalBalanceCents)}</span>
              </div>
            </div>
          )
        )}

        {tab === 'categories' && (
          categoriesQuery.isLoading ? (
            <RowsLoading label="Carregando plano de contas" rows={6} />
          ) : categoriesQuery.error || !categoriesQuery.data ? (
            <Failure message={queryErrorMessage(categoriesQuery.error, 'Não foi possível carregar as categorias.')} />
          ) : (
            <div className="flex flex-col gap-8">
              {(['income', 'expense'] as const).map(kind => {
                const items = categoriesQuery.data.categories.filter(c => c.kind === kind);
                return (
                  <CanvasSection key={kind} title={kind === 'income' ? 'Receitas' : 'Despesas'}>
                    <div className="flex flex-col">
                      {items.map(cat => (
                        <div key={cat.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-2.5">
                          <div className="min-w-0">
                            <p className="text-sm font-medium">{cat.name}</p>
                            <p className="text-[12.5px] text-muted-foreground">{dreGroupLabels[cat.dreGroup]}</p>
                          </div>
                          <div className="flex gap-1">
                            <Button variant="ghost" className="h-9 text-[12.5px] max-md:h-11" onClick={() => setCategoryDialog(cat)}>
                              Editar
                            </Button>
                            {!cat.systemCode && (
                              <Button
                                variant="ghost"
                                className="h-9 text-[12.5px] text-destructive hover:text-destructive max-md:h-11"
                                disabled={archiveCategoryMut.pending}
                                onClick={() => void archiveCategoryMut.submit('archive-category', { categoryId: cat.id })}
                              >
                                Arquivar
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </CanvasSection>
                );
              })}
            </div>
          )
        )}

        {tab === 'transfers' && (
          transfersQuery.isLoading ? (
            <RowsLoading label="Carregando transferências" rows={3} />
          ) : transfersQuery.error || !transfersQuery.data ? (
            <Failure message={queryErrorMessage(transfersQuery.error, 'Não foi possível carregar as transferências.')} />
          ) : transfersQuery.data.transfers.length ? (
            <div className="flex flex-col">
              {transfersQuery.data.transfers.map(tr => (
                <div key={tr.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {tr.fromAccountName} → {tr.toAccountName}
                    </p>
                    <p className="text-[12.5px] text-muted-foreground">
                      {dateLabel(tr.transferredOn)}
                      {tr.notes ? ` · ${tr.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium tabular-nums">{money(tr.amountCents)}</span>
                    <Button
                      variant="ghost"
                      className="h-9 text-[12.5px] text-destructive hover:text-destructive max-md:h-11"
                      disabled={cancelTransferMut.pending}
                      onClick={() =>
                        void cancelTransferMut.submit('cancel-transfer', {
                          transferId: tr.id,
                          reason: 'Transferência cancelada pelo escritório.',
                        })
                      }
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyRows>Nenhuma transferência entre contas registrada.</EmptyRows>
          )
        )}

        {accountDialog !== 'closed' && (
          <AccountDialog
            editing={accountDialog === 'create' ? null : accountDialog}
            close={() => setAccountDialog('closed')}
            saved={() => {
              setAccountDialog('closed');
              setNotice('Conta salva.');
              refresh();
            }}
          />
        )}

        {categoryDialog !== 'closed' && (
          <CategoryDialog
            editing={categoryDialog === 'create' ? null : categoryDialog}
            close={() => setCategoryDialog('closed')}
            saved={() => {
              setCategoryDialog('closed');
              setNotice('Categoria salva.');
              refresh();
            }}
          />
        )}

        {transferOpen && (
          <TransferDialog
            close={() => setTransferOpen(false)}
            saved={() => {
              setTransferOpen(false);
              setNotice('Transferência registrada.');
              refresh();
            }}
          />
        )}
      </CanvasPage>
    </>
  );
}

function AccountDialog({
  editing,
  close,
  saved,
}: {
  editing: FinanceAccount | null;
  close: () => void;
  saved: () => void;
}) {
  const [name, setName] = useState(editing?.name ?? '');
  const [kind, setKind] = useState<FinanceAccount['kind']>(editing?.kind ?? 'checking');
  const [institution, setInstitution] = useState(editing?.institution ?? '');
  const [initialBalance, setInitialBalance] = useState(editing ? amountInput(Math.abs(editing.initialBalanceCents)) : '0,00');
  const [negative, setNegative] = useState((editing?.initialBalanceCents ?? 0) < 0);
  const [initialBalanceOn, setInitialBalanceOn] = useState(editing?.initialBalanceOn ?? saoPauloToday());
  const [isDefault, setIsDefault] = useState(editing?.isDefault ?? false);
  const mutation = useFinanceMutation(financeAccountDto, () => saved());

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const raw = initialBalance.trim() === '' || initialBalance.trim() === '0' || initialBalance.trim() === '0,00' ? 0 : parseAmount(initialBalance);
    if (raw === null) {
      mutation.setError('Informe um saldo inicial válido.');
      return;
    }
    const initialBalanceCents = negative ? -raw : raw;
    if (editing) {
      await mutation.submit('update-account', {
        accountId: editing.id,
        version: editing.version,
        name: name.trim(),
        institution: institution.trim(),
        initialBalanceCents,
        initialBalanceOn,
        isDefault,
      });
    } else {
      await mutation.submit('create-account', {
        name: name.trim(),
        kind,
        institution: institution.trim(),
        initialBalanceCents,
        initialBalanceOn,
        isDefault,
      });
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !mutation.pending) close(); }}>
      <DialogContent className={dialogClass} showCloseButton={!mutation.pending}>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar conta' : 'Nova conta financeira'}</DialogTitle>
          <DialogDescription>Saldos são registros internos do escritório e não acessam o banco.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={event => void submit(event)}>
          <fieldset disabled={mutation.pending} className="grid gap-4">
            <Field label="Nome da conta">
              {id => <Input id={id} required minLength={2} maxLength={120} value={name} onChange={e => setName(e.target.value)} />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              {!editing && (
                <Field label="Tipo">
                  {id => (
                    <select
                      id={id}
                      className={controlClass}
                      value={kind}
                      onChange={e => {
                        const parsed = accountKind.safeParse(e.target.value);
                        if (parsed.success) setKind(parsed.data);
                      }}
                    >
                      {accountKind.options.map(value => (
                        <option key={value} value={value}>
                          {accountKindLabels[value]}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              <Field label="Instituição (opcional)">
                {id => <Input id={id} maxLength={120} value={institution} onChange={e => setInstitution(e.target.value)} />}
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Saldo inicial (R$)">
                {id => <Input id={id} inputMode="decimal" value={initialBalance} onChange={e => setInitialBalance(e.target.value)} />}
              </Field>
              <Field label="Data do saldo inicial">
                {id => <Input id={id} type="date" required value={initialBalanceOn} onChange={e => setInitialBalanceOn(e.target.value)} />}
              </Field>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-8">
                <input type="checkbox" checked={negative} onChange={e => setNegative(e.target.checked)} className="size-4 accent-primary" />
                <span>Saldo inicial negativo</span>
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-8">
                <input type="checkbox" checked={isDefault} onChange={e => setIsDefault(e.target.checked)} className="size-4 accent-primary" />
                <span>Definir como conta padrão</span>
              </label>
            </div>
          </fieldset>
          <Failure message={mutation.error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={mutation.pending} onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.pending}>
              {mutation.pending ? 'Salvando…' : 'Salvar conta'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CategoryDialog({
  editing,
  close,
  saved,
}: {
  editing: FinanceCategory | null;
  close: () => void;
  saved: () => void;
}) {
  const [kind, setKind] = useState<'income' | 'expense'>(editing?.kind ?? 'expense');
  const [name, setName] = useState(editing?.name ?? '');
  const [group, setGroup] = useState<FinanceCategory['dreGroup']>(editing?.dreGroup ?? 'operating_expense');
  const mutation = useFinanceMutation(financeCategoryDto, () => saved());

  const allowedGroups: FinanceCategory['dreGroup'][] =
    kind === 'income' ? ['fee_income', 'other_income'] : ['case_cost', 'tax_and_fees', 'partner_payout', 'operating_expense', 'owner_draw'];
  const effectiveGroup = allowedGroups.includes(group) ? group : allowedGroups[0]!;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (editing) {
      await mutation.submit('update-category', { categoryId: editing.id, name: name.trim(), dreGroup: effectiveGroup });
    } else {
      await mutation.submit('create-category', { name: name.trim(), kind, dreGroup: effectiveGroup });
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !mutation.pending) close(); }}>
      <DialogContent className={dialogClass} showCloseButton={!mutation.pending}>
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar categoria' : 'Nova categoria'}</DialogTitle>
          <DialogDescription>Classifica os lançamentos no Plano de Contas e na DRE Gerencial.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={event => void submit(event)}>
          {!editing && (
            <ChoiceGroup
              label="Tipo da categoria"
              value={kind}
              onChange={next => {
                setKind(next);
                setGroup(next === 'income' ? 'other_income' : 'operating_expense');
              }}
              options={[
                { value: 'expense', label: 'Despesa' },
                { value: 'income', label: 'Receita' },
              ]}
            />
          )}
          <fieldset disabled={mutation.pending} className="grid gap-4">
            <Field label="Nome da categoria">
              {id => <Input id={id} required minLength={2} maxLength={100} value={name} onChange={e => setName(e.target.value)} />}
            </Field>
            <Field label="Grupo na DRE">
              {id => (
                <select
                  id={id}
                  className={controlClass}
                  value={effectiveGroup}
                  onChange={e => {
                    const parsed = dreGroup.safeParse(e.target.value);
                    if (parsed.success) setGroup(parsed.data);
                  }}
                >
                  {allowedGroups.map(value => (
                    <option key={value} value={value}>
                      {dreGroupLabels[value]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </fieldset>
          <Failure message={mutation.error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={mutation.pending} onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.pending}>
              {mutation.pending ? 'Salvando…' : 'Salvar categoria'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
