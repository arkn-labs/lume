'use client';
import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';
import { PlusIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { calendarSections, officeSections } from '@k5/contracts/office-routes';
import { calendarHref, officeHref, type CalendarView, type OfficeView } from '@k5/contracts/office-routes';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';
import { Hint } from '@/components/ui/tooltip';

/** What each view holds, for the hint of its tab. */
const viewHints: Readonly<Record<string, string>> = {
  calendar: 'Reuniões e compromissos por dia. A agenda do escritório é separada da sua agenda pessoal do Google.',
  tasks: 'Tarefas com prazo e responsável, em lista ou quadro. As concluídas saem da lista.',
  clients: 'O cadastro de clientes do escritório, com os casos, tarefas e reuniões de cada um.',
  associates: 'Advogados que trabalham com você e os convites enviados e recebidos. Ser associado não libera arquivos: você escolhe em quais casos cada um participa.',
  activity: 'O registro do que acontece no escritório: acessos, documentos, compartilhamentos e ações do Sig.',
};

/** The views of one module: Compromissos and Tarefas inside Agenda; Clientes, Associados and Atividade inside Escritório. */
export function OfficeNavigation(props: ({ module: 'calendar'; view: CalendarView } | { module: 'office'; view: OfficeView }) & { children?: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const { module, view } = props;
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [view]);
  const sections: readonly { slug: string; label: string }[] = module === 'calendar' ? calendarSections : officeSections;
  const hrefOf = (slug: string) => module === 'calendar' ? calendarHref(slug as CalendarView) : officeHref(slug as OfficeView);
  return <div className="flex items-center gap-2 shadow-[inset_0_-1px_0_var(--border)] max-sm:flex-col-reverse max-sm:items-stretch max-sm:shadow-none">
    <nav ref={nav} aria-label={module === 'calendar' ? 'Visões da Agenda' : 'Visões do escritório'} className={cn(sectionTabRow, 'min-w-0 flex-1 shadow-none max-sm:shadow-[inset_0_-1px_0_var(--border)]')}>
    {sections.map(({ slug, label }) => <Hint key={slug} label={viewHints[slug]} side="bottom" align="start"><Link href={hrefOf(slug)} aria-current={view === slug ? 'page' : undefined} className={sectionTab(view === slug)}>{label}</Link></Hint>)}
    </nav>
    {props.children && <div className="flex shrink-0 items-center justify-end gap-2 pb-1.5 max-sm:pb-0">{props.children}</div>}
  </div>;
}

/** The ink "Novo" of Agenda and Escritório: a menu of what the module creates; a round "+" on a phone. */
export function NewMenu({ busy = false, children }: { busy?: boolean; children: ReactNode }) {
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <Button aria-label="Novo" aria-busy={busy} className="max-md:size-11 max-md:rounded-full max-md:p-0"><PlusIcon aria-hidden="true" className="size-3.5 max-md:size-4" /><span className="max-md:hidden">{busy ? 'Abrindo…' : 'Novo'}</span></Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">{children}</DropdownMenuContent>
  </DropdownMenu>;
}
