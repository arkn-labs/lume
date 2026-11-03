'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { DownloadSimpleIcon, FileTextIcon, GearSixIcon, KeyIcon, PlugIcon, ShareNetworkIcon, TrashIcon } from '@/components/ui/icons';
import { CanvasHeader, CanvasPage, CanvasRow } from '@/components/canvas/canvas-page';
import { Chip, StatusText } from '@/components/canvas/canvas-controls';
import { InfoHint } from '@/components/ui/info-hint';
import { Hint } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import { auditCategories, auditCategoryLabels, type AuditCategory } from '@/lib/office-audit/catalog';
import type { ActivityEntry } from '@/lib/office-audit/query';
import { WORKSPACE_KEY, queryErrorMessage } from '@/lib/query/workspace-query';
import { LumeLogo } from './lume-logo';
import { OfficeNavigation } from './office-navigation';

const ZONE = 'America/Sao_Paulo';
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: ZONE, day: '2-digit', month: '2-digit' });
const fullFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'medium', timeZone: ZONE });

const icons: Record<AuditCategory, ReactNode> = {
  acesso: <KeyIcon />, conteudo: <FileTextIcon />, compartilhamento: <ShareNetworkIcon />, exclusao: <TrashIcon />,
  lume: <LumeLogo className="size-4 text-foreground" />, integracoes: <PlugIcon />, configuracoes: <GearSixIcon />,
};
const outcomes: Record<string, string> = { ok: 'Concluído', denied: 'Acesso negado', error: 'Falhou', pending: 'Em andamento', unknown: 'Sem confirmação' };
const periods = [{ value: '7', label: 'Últimos 7 dias' }, { value: '30', label: 'Últimos 30 dias' }, { value: '90', label: 'Últimos 90 dias' }] as const;
const ANYONE = 'todos';

type Summary = { signIns: number; failures: number; devices: number; downloads: number; agentActions: number; sensitive: number; daily: { day: string; count: number }[] };
type Person = { id: string; name: string; kind: string };
const weekdayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' });
const weekday = (day: string) => { const name = weekdayFormat.format(new Date(`${day}T12:00:00Z`)).replace('.', ''); return name.charAt(0).toUpperCase() + name.slice(1); };

/** Os últimos 7 dias: the records of each day as columns, then the figures that matter in one line. */
function WeekChart({ summary }: { summary: Summary | null }) {
  const days = summary?.daily ?? [];
  const peak = Math.max(1, ...days.map(day => day.count));
  const total = days.reduce((sum, day) => sum + day.count, 0);
  return (
    <section aria-label="Últimos 7 dias" className="rounded-4xl bg-canvas px-6 py-5 max-md:rounded-[24px] max-md:px-5">
      <div className="flex items-center gap-1">
        <h2 className="font-heading text-[20px] tracking-[-0.015em]">Últimos 7 dias</h2>
        <InfoHint about="os números dos últimos 7 dias" align="start">Entradas e Dispositivos contam os acessos à conta; Downloads, os arquivos que saíram do Lume; Ações do Lume, o que ele fez a pedido de alguém.</InfoHint>
      </div>
      <p className="text-[13.5px] text-muted-foreground">{summary ? `${total} ${total === 1 ? 'registro' : 'registros'}` : 'Carregando…'}</p>
      <div role="img" aria-label={`Registros por dia: ${days.map(day => `${weekday(day.day)} ${day.count}`).join(', ')}`} className="mt-4 grid h-24 grid-cols-7 items-end gap-2.5">
        {days.map(day => <span key={day.day} className="rounded-t-md rounded-b-[2px] bg-chart-mark" style={{ height: `${Math.max(4, (day.count / peak) * 100)}%` }} />)}
      </div>
      <div aria-hidden="true" className="mt-1.5 grid grid-cols-7 gap-2.5 text-center text-[12.5px] text-muted-foreground">{days.map(day => <span key={day.day}>{weekday(day.day)}</span>)}</div>
      {summary && <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-muted-foreground">
        <span><b className="font-medium text-foreground tabular-nums">{summary.signIns}</b> {summary.signIns === 1 ? 'entrada' : 'entradas'}{summary.failures > 0 && <StatusText tone="danger" className="ml-1.5">{summary.failures} com senha errada</StatusText>}</span>
        <span><b className="font-medium text-foreground tabular-nums">{summary.devices}</b> {summary.devices === 1 ? 'dispositivo' : 'dispositivos'}</span>
        <span><b className="font-medium text-foreground tabular-nums">{summary.downloads}</b> {summary.downloads === 1 ? 'download' : 'downloads'}</span>
        <span><b className="font-medium text-foreground tabular-nums">{summary.agentActions}</b> {summary.agentActions === 1 ? 'ação do Lume' : 'ações do Lume'}</span>
      </p>}
    </section>
  );
}

type Page = { entries: ActivityEntry[]; next: string | null; summary?: Summary; people?: Person[] };
export type ActivityFiltersState = { category: AuditCategory | ''; actor: string; days: '7' | '30' | '90' };

async function readPage(query: string, cursor: string | null, signal: AbortSignal): Promise<Page> {
  const response = await fetch(`/api/office/audit?${query}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { signal, cache: 'no-store' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? 'Não foi possível carregar a atividade.');
  return body as Page;
}

/** "Hoje", "Ontem" or the date: the label of each day's group. */
function dayLabel(key: string, now: Date) {
  if (key === dayKey.format(now)) return 'Hoje';
  if (key === dayKey.format(new Date(now.getTime() - 86_400_000))) return 'Ontem';
  const [year, month, day] = key.split('-').map(Number);
  return dayFormat.format(new Date(Date.UTC(year, month - 1, day, 12)));
}

/**
 * The office's audit trail (docs/plano-auditoria-escritorio.md, frente 5): a 7-day summary, filters
 * on one line, the events grouped by day, and each event's detail in a side panel (a sheet on the
 * phone). Pages come from the workspace cache, so coming back or switching a filter shows what was
 * read at once and revalidates behind it.
 */
export function OfficeActivity({ initial }: { initial: ActivityFiltersState }) {
  const [filters, setFilters] = useState(initial);
  const [open, setOpen] = useState<ActivityEntry | null>(null);
  const phone = useIsMobile();
  const query = useMemo(() => {
    const params = new URLSearchParams({ dias: filters.days });
    if (filters.category) params.set('categoria', filters.category);
    if (filters.actor !== ANYONE) params.set('pessoa', filters.actor);
    return params.toString();
  }, [filters]);
  const list = useInfiniteQuery({
    queryKey: [...WORKSPACE_KEY, 'office-activity', query],
    queryFn: ({ pageParam, signal }) => readPage(query, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: last => last.next ?? undefined,
    placeholderData: keepPreviousData,
  });
  // The summary and the people come with every first page; the previous one stays while a filter loads.
  const summary = list.data?.pages[0]?.summary ?? null;
  const people = list.data?.pages[0]?.people ?? [];

  const entries = useMemo(() => list.data?.pages.flatMap(page => page.entries) ?? [], [list.data]);
  const now = new Date();
  const groups = useMemo(() => {
    const byDay = new Map<string, ActivityEntry[]>();
    for (const entry of entries) {
      const key = dayKey.format(new Date(entry.occurredAt));
      byDay.set(key, [...(byDay.get(key) ?? []), entry]);
    }
    return [...byDay];
  }, [entries]);
  const pending = list.isPlaceholderData;
  const set = (patch: Partial<ActivityFiltersState>) => setFilters(current => ({ ...current, ...patch }));
  const exportHref = `/api/office/audit/export?${query}`;
  const filtered = Boolean(filters.category || filters.actor !== ANYONE);

  return <CanvasPage className="gap-5 md:gap-5">
    <CanvasHeader title="Atividade"
      actions={<Hint label="Baixa em planilha o que a lista mostra, com os filtros atuais."><Button asChild variant="outline"><a href={exportHref} download><DownloadSimpleIcon aria-hidden="true" />Exportar CSV</a></Button></Hint>} />
    <OfficeNavigation module="office" view="activity" />

    <WeekChart summary={summary} />

    <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between md:gap-4">
      <div role="group" aria-label="Categoria" className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
        <Chip pressed={!filters.category} onClick={() => set({ category: '' })}>Tudo</Chip>
        {auditCategories.map(category => (
          <Chip key={category} pressed={filters.category === category} onClick={() => set({ category })}>{auditCategoryLabels[category]}</Chip>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 md:flex md:shrink-0">
        <Select value={filters.actor} onValueChange={actor => set({ actor })}>
          <SelectTrigger aria-label="Pessoa" className="h-11 w-full md:h-[30px] md:w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ANYONE}>Todas as pessoas</SelectItem>
            {people.map(person => <SelectItem key={person.id} value={person.id}>{person.name}{person.kind === 'owner' ? ' (você)' : person.kind === 'client' ? ' (cliente)' : ''}</SelectItem>)}
            <SelectItem value="agent">Lume</SelectItem>
            <SelectItem value="system">Sistema</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filters.days} onValueChange={days => set({ days: days as ActivityFiltersState['days'] })}>
          <SelectTrigger aria-label="Período" className="h-11 w-full md:h-[30px] md:w-40"><SelectValue /></SelectTrigger>
          <SelectContent>{periods.map(period => <SelectItem key={period.value} value={period.value}>{period.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    </div>

    {/* A filter reloads only this list, in place, over what was on screen. */}
    <div data-canvas-pending={pending ? '' : undefined} className="contents">
    <div data-pending-region aria-busy={list.isFetching} className="flex min-w-0 flex-col gap-5">
      {list.isPending && <p role="status" className="py-3 text-[13.5px] text-muted-foreground">Carregando a atividade…</p>}
      {list.isError && !entries.length && (
        <p role="alert" className="flex flex-wrap items-baseline gap-x-2 py-3 text-[13.5px] text-muted-foreground">
          {queryErrorMessage(list.error, 'Não foi possível carregar a atividade.')}
          <button type="button" onClick={() => void list.refetch()} className="rounded-sm text-foreground underline underline-offset-4 outline-ring focus-visible:outline-2 focus-visible:outline-offset-2">Tentar novamente</button>
        </p>
      )}
      {list.isSuccess && !entries.length && <p className="py-3 text-[13.5px] text-muted-foreground">{filtered ? 'Nada registrado com estes filtros no período.' : 'Nada registrado no período.'}</p>}
      {groups.length > 0 && <div role="region" aria-label="Atividade do escritório" className="flex flex-col gap-5">
      {groups.map(([key, items]) => (
        <section key={key} aria-label={dayLabel(key, now)} className="flex flex-col gap-0.5">
          <h3 className="pb-1 font-heading text-[17px] font-normal tracking-[-0.01em]">{dayLabel(key, now)}</h3>
          <ol className="flex flex-col gap-0.5">
            {items.map(entry => (
              <li key={`${entry.source}:${entry.id}`}>
                <CanvasRow stacked icon={entry.actorKind === 'agent' ? <LumeLogo className="size-4 text-foreground" /> : icons[entry.category]}
                  onClick={() => setOpen(entry)} label={`${entry.actor} ${entry.line}. Ver detalhes`}
                  title={<span className="whitespace-normal">{entry.actor} {entry.line}</span>}
                  detail={entry.outcome !== 'ok' ? <StatusText tone={entry.outcome === 'error' || entry.outcome === 'denied' ? 'danger' : 'warning'}>{outcomes[entry.outcome] ?? entry.outcome}</StatusText> : auditCategoryLabels[entry.category]}
                  meta={<time dateTime={entry.occurredAt}>{timeFormat.format(new Date(entry.occurredAt))}</time>} />
              </li>
            ))}
          </ol>
        </section>
      ))}
      </div>}
      {list.hasNextPage && (
        <button type="button" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}
          className="inline-flex h-11 items-center self-start rounded-md px-2 text-[13px] text-muted-foreground transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 md:-ml-2 md:h-8">
          {list.isFetchingNextPage ? 'Carregando…' : 'Mais antigos'}
        </button>
      )}
      {list.isFetchNextPageError && <p role="alert" className="text-[13px] text-muted-foreground">Não foi possível carregar mais. Tente novamente.</p>}
    </div>
    </div>

    <Sheet open={Boolean(open)} onOpenChange={value => { if (!value) setOpen(null); }}>
      <SheetContent side={phone ? 'bottom' : 'right'} className="max-h-[92dvh] gap-0 overflow-y-auto p-0 md:max-h-none">
        {open && <EventDetail entry={open} />}
      </SheetContent>
    </Sheet>
  </CanvasPage>;
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 border-b border-border py-2.5 text-[13.5px] last:border-b-0">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="min-w-0 break-words">{children}</dd>
  </div>;
}

/** Who, what, when, where from: everything the trail kept about one event, the address masked. */
function EventDetail({ entry }: { entry: ActivityEntry }) {
  const resource = entry.resource;
  return <>
    <div className="flex flex-col gap-1 border-b border-border px-5 py-4">
      <SheetTitle className="text-base">{entry.actor} {entry.line}</SheetTitle>
      <SheetDescription className="text-[13px]">{auditCategoryLabels[entry.category]}{entry.sensitive ? ' · evento sensível' : ''}</SheetDescription>
    </div>
    <dl className="px-5 py-2">
      <DetailRow label="Quando"><time dateTime={entry.occurredAt} className="font-mono text-[12.5px]">{fullFormat.format(new Date(entry.occurredAt))}</time></DetailRow>
      <DetailRow label="Quem">{entry.actor.replace(/,$/, '')}</DetailRow>
      <DetailRow label="Resultado">{outcomes[entry.outcome] ?? entry.outcome}</DetailRow>
      {resource && <DetailRow label="Recurso">{resource.href
        ? <Link href={resource.href} className="underline underline-offset-4 outline-ring focus-visible:outline-2">{resource.label ?? 'Abrir'}</Link>
        : resource.label ?? 'Removido'}</DetailRow>}
      {entry.sources.length > 0 && <DetailRow label="Fontes"><ul className="flex flex-col gap-1">{entry.sources.map(source => (
        <li key={source.id}><Link href={`/app/vault/files/${encodeURIComponent(source.id)}`} className="underline underline-offset-4 outline-ring focus-visible:outline-2">{source.name}</Link></li>
      ))}</ul></DetailRow>}
      {entry.ip && <DetailRow label="Endereço IP"><span className="font-mono text-[12.5px]">{entry.ip}</span></DetailRow>}
      {entry.region && <DetailRow label="Região">{entry.region}</DetailRow>}
      {entry.device && <DetailRow label="Dispositivo">{entry.device}</DetailRow>}
      {entry.sessionId && <DetailRow label="Sessão"><span className="font-mono text-[12.5px]">…{entry.sessionId.slice(-8)}</span></DetailRow>}
      {entry.source !== 'audit' && <DetailRow label="Origem">Registro antigo, sem endereço e dispositivo</DetailRow>}
    </dl>
    <p className="px-5 pb-5 text-xs text-muted-foreground">O endereço IP aparece mascarado. O completo está na exportação em CSV e na exportação dos dados do escritório.</p>
  </>;
}
