'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { calendarSections, officeSections } from '@/lib/navigation';
import { calendarHref, officeHref, type CalendarView, type OfficeView } from '@/lib/office-routes';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';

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
    {sections.map(({ slug, label }) => <Link key={slug} href={hrefOf(slug)} aria-current={view === slug ? 'page' : undefined} className={sectionTab(view === slug)}>{label}</Link>)}
  </nav>;
}
