'use client';

import Link from 'next/link';
import type { ReactNode, Ref } from 'react';
import { DotsThreeIcon, FileTextIcon, PlusIcon, TableIcon, WalletIcon } from '@/components/ui/icons';
import { viewTitle } from '@/components/canvas/canvas-page';
import { SearchField } from '@/components/agenda-filters';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { oabCatalog } from '@/lib/honorarios/catalog';
import { cn } from '@/lib/utils';

export type HonorariosView = 'pending' | 'received' | 'cancelled';
export type HonorariosTab = HonorariosView | 'propostas';
export const honorariosTabLabels: Record<HonorariosTab, string> = { pending: 'A receber', received: 'Recebidos', cancelled: 'Cancelados', propostas: 'Propostas' };
const tabs = ['pending', 'received', 'cancelled', 'propostas'] as const;
const tabParam = { received: 'recebidos', cancelled: 'cancelados' } as const;

/** The installments' situation from `?tab=`: "A receber" when absent or unknown. */
export function honorariosView(tab: string | null): HonorariosView {
  return tab === tabParam.received ? 'received' : tab === tabParam.cancelled ? 'cancelled' : 'pending';
}

/** Where a tab lives; the client and case filters ride along between the installment tabs. */
export function honorariosHref(tab: HonorariosTab, keep: { clientId?: string; caseId?: string } = {}) {
  if (tab === 'propostas') return '/app/honorarios/propostas';
  const params = new URLSearchParams();
  if (tab !== 'pending') params.set('tab', tabParam[tab]);
  if (keep.clientId) params.set('clientId', keep.clientId);
  if (keep.caseId) params.set('caseId', keep.caseId);
  const query = params.toString();
  return query ? `/app/honorarios?${query}` : '/app/honorarios';
}

// The full 2026 tables, the same files the proposal editor cites page by page.
const oabTables = (['PE', 'RS'] as const).flatMap(uf => {
  const source = oabCatalog.find(item => item.uf === uf)?.source.split('#')[0];
  return source ? [{ uf, source }] : [];
});

/**
 * The Honorários header and tab row, shared by the installments and the proposals: the title, the
 * OAB tables behind "⋯", "Novo" with both creations, the section tabs with the search at their end
 * and, under them, the page's quiet filters.
 */
export function HonorariosHeader({ tab, titleRef, keep, onNewHonorario, onNewProposta, query, onQuery, filters }: {
  tab: HonorariosTab; titleRef?: Ref<HTMLHeadingElement>; keep?: { clientId?: string; caseId?: string };
  /** Without a handler the item goes to the page that creates it. */
  onNewHonorario?: () => void; onNewProposta?: () => void;
  query: string; onQuery: (value: string) => void; filters?: ReactNode;
}) {
  return <>
    <header className="flex items-center gap-3">
      <h1 ref={titleRef} tabIndex={-1} className={cn(viewTitle, 'min-w-0 flex-1 outline-none')}>Honorários</h1>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Mais ações de Honorários" className="text-muted-foreground"><DotsThreeIcon aria-hidden="true" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Tabelas OAB 2026</DropdownMenuLabel>
          {oabTables.map(table => <DropdownMenuItem key={table.uf} asChild>
            <a href={table.source} target="_blank" rel="noreferrer"><TableIcon aria-hidden="true" />Tabela OAB-{table.uf}</a>
          </DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button aria-label="Novo" className="max-md:size-11 max-md:rounded-full max-md:p-0"><PlusIcon aria-hidden="true" className="size-3.5 max-md:size-4" /><span className="max-md:hidden">Novo</span></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {onNewHonorario ? <DropdownMenuItem onSelect={onNewHonorario}><WalletIcon aria-hidden="true" />Novo honorário</DropdownMenuItem>
            : <DropdownMenuItem asChild><Link href="/app/honorarios?novo=1"><WalletIcon aria-hidden="true" />Novo honorário</Link></DropdownMenuItem>}
          <DropdownMenuSeparator />
          {onNewProposta ? <DropdownMenuItem onSelect={onNewProposta}><FileTextIcon aria-hidden="true" />Nova proposta</DropdownMenuItem>
            : <DropdownMenuItem asChild><Link href="/app/honorarios/propostas?nova=1"><FileTextIcon aria-hidden="true" />Nova proposta</Link></DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </header>

    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 shadow-[inset_0_-1px_0_var(--border)] max-sm:flex-col-reverse max-sm:items-stretch max-sm:shadow-none">
        <nav aria-label="Seções de Honorários" className={cn(sectionTabRow, 'min-w-0 flex-1 shadow-none max-sm:shadow-[inset_0_-1px_0_var(--border)]')}>
          {tabs.map(value => <Link key={value} href={honorariosHref(value, keep)} aria-current={tab === value ? 'page' : undefined}
            className={sectionTab(tab === value)}>{honorariosTabLabels[value]}</Link>)}
        </nav>
        <div className="flex shrink-0 items-center justify-end gap-2 pb-1.5 max-sm:pb-0">
          <SearchField label="Procurar aqui" value={query} onChange={onQuery} className="max-sm:w-full md:w-52" />
        </div>
      </div>
      {filters}
    </div>
  </>;
}
