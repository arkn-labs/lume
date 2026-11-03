'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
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
  activity: 'O registro do que acontece no escritório: acessos, documentos, compartilhamentos e ações do Lume.',
};

/** The views of one module: Agenda and Tarefas inside Calendário; Clientes, Associados and Atividade inside Escritório. */
export function OfficeNavigation(props: { module: 'calendar'; view: CalendarView } | { module: 'office'; view: OfficeView }) {
  const nav = useRef<HTMLElement>(null);
  const { module, view } = props;
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [view]);
  const sections: readonly { slug: string; label: string }[] = module === 'calendar' ? calendarSections : officeSections;
  const hrefOf = (slug: string) => module === 'calendar' ? calendarHref(slug as CalendarView) : officeHref(slug as OfficeView);
  return <nav ref={nav} aria-label={module === 'calendar' ? 'Visões do calendário' : 'Visões do escritório'} className={sectionTabRow}>
    {sections.map(({ slug, label }) => <Hint key={slug} label={viewHints[slug]} side="bottom" align="start"><Link href={hrefOf(slug)} aria-current={view === slug ? 'page' : undefined} className={sectionTab(view === slug)}>{label}</Link></Hint>)}
  </nav>;
}
