'use client';

import Link from 'next/link';
import type { ReactNode, Ref } from 'react';
import {
  ArrowsClockwiseIcon,
  CreditCardIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  FileTextIcon,
  PlusIcon,
  TableIcon,
  WalletIcon,
} from '@/components/ui/icons';
import { viewTitle } from '@/components/canvas/canvas-page';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { financeSections } from '@/lib/navigation';
import { FINANCE_PATH, financeHref, type FinanceView } from '@/lib/office-routes';
import { oabCatalog } from '@/lib/honorarios/catalog';
import { cn } from '@/lib/utils';

const oabTables = (['PE', 'RS'] as const).flatMap(uf => {
  const source = oabCatalog.find(item => item.uf === uf)?.source.split('#')[0];
  return source ? [{ uf, source }] : [];
});

const exportHref = (kind: 'entries' | 'cashflow' | 'dre') => `/api/finance/export?kind=${kind}`;

export type FinanceNewAction = 'expense' | 'income' | 'honorario' | 'transfer';

/**
 * Shared header for Financeiro: Lora title, ⋯ menu (Contas e categorias, Propostas, Tabelas OAB 2026, CSV),
 * primary Novo button, and the 4 lean tabs (Visão geral, Lançamentos, Honorários, Relatórios).
 */
export function FinanceHeader({
  view,
  titleRef,
  onNew,
  search,
  filters,
}: {
  view: FinanceView;
  titleRef?: Ref<HTMLHeadingElement>;
  onNew?: (action: FinanceNewAction) => void;
  search?: ReactNode;
  filters?: ReactNode;
}) {
  return (
    <>
      <header className="flex items-center gap-3">
        <h1 ref={titleRef} tabIndex={-1} className={cn(viewTitle, 'min-w-0 flex-1 outline-none')}>
          Financeiro
        </h1>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Mais ações do Financeiro" className="text-muted-foreground">
              <DotsThreeIcon aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link href={`${FINANCE_PATH}/contas`}>
                <CreditCardIcon aria-hidden="true" />
                Contas e categorias
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`${FINANCE_PATH}/propostas`}>
                <FileTextIcon aria-hidden="true" />
                Propostas
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Tabelas OAB 2026</DropdownMenuLabel>
            {oabTables.map(table => (
              <DropdownMenuItem key={table.uf} asChild>
                <a href={table.source} target="_blank" rel="noreferrer">
                  <TableIcon aria-hidden="true" />
                  Tabela OAB-{table.uf}
                </a>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Exportar CSV</DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <a href={exportHref('entries')} download>
                <DownloadSimpleIcon aria-hidden="true" />
                Lançamentos (CSV)
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={exportHref('cashflow')} download>
                <DownloadSimpleIcon aria-hidden="true" />
                Fluxo de caixa (CSV)
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={exportHref('dre')} download>
                <DownloadSimpleIcon aria-hidden="true" />
                DRE gerencial (CSV)
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button aria-label="Novo" className="max-md:size-11 max-md:rounded-full max-md:p-0">
              <PlusIcon aria-hidden="true" className="size-3.5 max-md:size-4" />
              <span className="max-md:hidden">Novo</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {onNew ? (
              <>
                <DropdownMenuItem onSelect={() => onNew('expense')}>
                  <WalletIcon aria-hidden="true" />
                  Nova despesa ou custa
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onNew('honorario')}>
                  <WalletIcon aria-hidden="true" />
                  Novo honorário
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onNew('income')}>
                  <PlusIcon aria-hidden="true" />
                  Nova receita
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onNew('transfer')}>
                  <ArrowsClockwiseIcon aria-hidden="true" />
                  Transferência entre contas
                </DropdownMenuItem>
              </>
            ) : (
              <>
                <DropdownMenuItem asChild>
                  <Link href={financeHref('entries', { novo: 'despesa' })}>
                    <WalletIcon aria-hidden="true" />
                    Nova despesa ou custa
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={financeHref('honorarios', { novo: '1' })}>
                    <WalletIcon aria-hidden="true" />
                    Novo honorário
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={financeHref('entries', { novo: 'receita' })}>
                    <PlusIcon aria-hidden="true" />
                    Nova receita
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={`${FINANCE_PATH}/contas?tab=transfers&nova=1`}>
                    <ArrowsClockwiseIcon aria-hidden="true" />
                    Transferência entre contas
                  </Link>
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href={`${FINANCE_PATH}/propostas?nova=1`}>
                <FileTextIcon aria-hidden="true" />
                Nova proposta
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 shadow-[inset_0_-1px_0_var(--border)] max-sm:flex-col-reverse max-sm:items-stretch max-sm:shadow-none">
          <nav
            aria-label="Seções do Financeiro"
            className={cn(sectionTabRow, 'min-w-0 flex-1 shadow-none max-sm:shadow-[inset_0_-1px_0_var(--border)]')}
          >
            {financeSections.map(section => (
              <Link
                key={section.slug}
                href={financeHref(section.slug)}
                aria-current={view === section.slug ? 'page' : undefined}
                className={sectionTab(view === section.slug)}
              >
                {section.label}
              </Link>
            ))}
          </nav>
          {search && <div className="flex shrink-0 items-center justify-end gap-2 pb-1.5 max-sm:pb-0">{search}</div>}
        </div>
        {filters}
      </div>
    </>
  );
}
