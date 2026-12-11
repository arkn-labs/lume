'use client';

import Link from 'next/link';
import { createContext, useContext, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  ArrowCounterClockwiseIcon,
  ArrowRightIcon,
  DotsSixVerticalIcon,
  CalendarBlankIcon,
  CalendarDotsIcon,
  ChatIcon,
  ChatTextIcon,
  CheckCircleIcon,
  CheckSquareIcon,
  CircleNotchIcon,
  ClockCounterClockwiseIcon,
  ClockIcon,
  FileTextIcon,
  FoldersIcon,
  GridFourIcon,
  HourglassIcon,
  LightningIcon,
  NewspaperIcon,
  PaperPlaneTiltIcon,
  PulseIcon,
  UsersIcon,
  WalletIcon,
  WarningCircleIcon,
  type AppIcon,
} from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useModuleOpen } from '@/components/module-access';
import { MODULE_LABELS } from '@/components/lume-panel/plan';
import { useConversationBridge, useConversationList } from '@/components/lume/conversation-bridge';
import { useShell } from '@/components/shell/shell-context';
import { HOME_HREF, placeOf } from '@/components/shell/places';
import { openKinds, overviewLine, portalHidden } from '@/components/client-portal/office-status';
import { localDate } from '@/lib/calendar-days';
import { isSendCapability, toolModule } from '@/lib/chat-status';
import { portalOverviewDto } from '@/lib/client-portal/overview-contracts';
import type { HomeOverview } from '@/lib/home-overview';
import { calendarHref, financeHref, officeHref, taskHref } from '@/lib/office-routes';
import { CapabilityRequestError, invalidateWorkspaceData, useCapabilityQuery, useWorkspaceQuery } from '@/lib/query/workspace-query';
import { cn } from '@/lib/utils';
import {
  BENTO_CARDS,
  isDefaultBentoPreferences,
  readBentoPreferencesSnapshot,
  resetBentoPreferences,
  serverBentoPreferencesSnapshot,
  subscribeBentoPreferences,
  toggleBentoCard,
  visibleBentoCount,
  type BentoCardId,
} from './bento-preferences';
import {
  BENTO_COLUMNS,
  clampBentoHeight,
  clampBentoSpan,
  isDefaultBentoArrangement,
  moveBentoCard,
  readBentoLayoutSnapshot,
  resetBentoArrangement,
  serverBentoLayoutSnapshot,
  stepBentoCard,
  subscribeBentoLayout,
  writeBentoLayout,
} from './bento-layout';
import { relativeWhen } from './drive-recents';
import type { PendingApproval } from './needs-you';
import { publicationRows, type Day } from './today';
import { weekEnd, weekStrip } from './week';

const LIST_LIMIT = 50;

const WEEKDAY_INITIAL: Record<string, string> = {
  Seg: 'S',
  Ter: 'T',
  Qua: 'Q',
  Qui: 'Q',
  Sex: 'S',
  Sáb: 'S',
  Dom: 'D',
};

const LONG_WEEKDAY: Record<string, string> = {
  Seg: 'Segunda',
  Ter: 'Terça',
  Qua: 'Quarta',
  Qui: 'Quinta',
  Sex: 'Sexta',
  Sáb: 'Sábado',
  Dom: 'Domingo',
};

const unavailable = (error: unknown) =>
  error instanceof CapabilityRequestError && ['FORBIDDEN', '403', 'NOT_FOUND', '404'].includes(error.code);

const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const clockTime = (value: string) =>
  new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

const rowClass =
  'flex min-h-9 w-full min-w-0 items-center justify-between gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11';

/** What a card's header needs to move its slot: the drag itself, and the arrow keys on its grip. */
const BentoMove = createContext<{
  start(event: React.DragEvent<HTMLElement>): void;
  end(): void;
  keys(event: React.KeyboardEvent<HTMLElement>): void;
  sized: boolean;
} | null>(null);

function BentoCard({
  title,
  icon: Icon,
  badge,
  action,
  busy,
  children,
}: {
  title: string;
  icon: AppIcon;
  badge?: ReactNode;
  action?: ReactNode;
  busy?: boolean;
  children: ReactNode;
}) {
  const move = useContext(BentoMove);
  return (
    <section
      aria-label={title}
      aria-busy={busy}
      className="horizon-card flex h-full min-w-0 flex-col rounded-[10px] border border-border bg-card p-4 transition-colors duration-150 ease-(--ease)"
    >
      <header
        draggable={Boolean(move)}
        onDragStart={move?.start}
        onDragEnd={move?.end}
        className={cn('mb-3 flex min-w-0 items-center justify-between gap-2', move && 'md:cursor-grab md:active:cursor-grabbing')}
      >
        <h2 className="flex min-w-0 items-center gap-2 text-[12.5px] font-medium text-muted-foreground">
          <Icon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{title}</span>
          {badge}
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          {move && (
            <button
              type="button"
              onKeyDown={move.keys}
              aria-label={`Mover ${title}. Use as setas do teclado, ou arraste o bloco pelo cabeçalho.`}
              className="grid size-6 cursor-grab place-items-center rounded-[6px] text-muted-foreground opacity-0 outline-none transition-opacity duration-150 ease-(--ease) group-hover/slot:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring max-md:hidden"
            >
              <DotsSixVerticalIcon className="size-3.5" aria-hidden="true" />
            </button>
          )}
          {action}
        </div>
      </header>
      {/* A card the person made shorter than what it shows scrolls inside itself. */}
      <div className={cn('flex min-w-0 flex-col gap-2', move?.sized && 'md:-mx-1 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-1 md:py-0.5')}>{children}</div>
    </section>
  );
}

function CardHeaderLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
      <ArrowRightIcon className="size-3" aria-hidden="true" />
    </Link>
  );
}

function CardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" className="flex flex-col gap-1.5">
      <span className="sr-only">Carregando…</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} aria-hidden="true" className="h-9 rounded-lg bg-muted/50" />
      ))}
    </div>
  );
}

const edge =
  'group/edge absolute z-[1] hidden touch-none items-center justify-center rounded-full opacity-0 outline-none transition-opacity duration-150 ease-(--ease) group-hover/slot:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring';
const edgeBar = 'rounded-full bg-border-strong transition-colors duration-150 ease-(--ease) group-hover/edge:bg-brand group-focus-visible/edge:bg-brand';

/** Follows the pointer from a press on an edge until it lifts. */
function followPointer(event: React.PointerEvent<HTMLElement>, move: (pointer: PointerEvent) => void) {
  event.preventDefault();
  const handle = event.currentTarget;
  handle.setPointerCapture(event.pointerId);
  const stop = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', stop);
    handle.removeEventListener('pointercancel', stop);
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);
}

/**
 * A card's place in the grid. At any time it is dragged by its header onto another card to take its
 * place, and pulled by its right edge, its bottom edge or its corner to another size. The grip in the
 * header and the edges take the arrow keys for the same.
 */
function BentoSlot({
  id,
  label,
  span,
  height,
  dragging,
  onDragging,
  onDropOn,
  onStep,
  onSize,
  children,
}: {
  id: BentoCardId;
  label: string;
  span: number;
  height: number | undefined;
  dragging: BentoCardId | null;
  onDragging(id: BentoCardId | null): void;
  onDropOn(target: BentoCardId): void;
  onStep(direction: -1 | 1): void;
  onSize(size: { span?: number; height?: number | null }): void;
  children: ReactNode;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  // The right edge follows the pointer across the grid's columns and settles on the nearest one.
  const spanAt = (pointer: PointerEvent) => {
    const grid = slot.current?.parentElement;
    if (!grid || !slot.current) return span;
    const gap = Number.parseFloat(getComputedStyle(grid).columnGap) || 0;
    const column = (grid.clientWidth - gap * (BENTO_COLUMNS - 1)) / BENTO_COLUMNS;
    return clampBentoSpan((pointer.clientX - slot.current.getBoundingClientRect().left + gap) / (column + gap));
  };
  const heightAt = (pointer: PointerEvent) =>
    slot.current ? clampBentoHeight(pointer.clientY - slot.current.getBoundingClientRect().top) : height;
  const move = useMemo(
    () => ({
      sized: height !== undefined,
      start(event: React.DragEvent<HTMLElement>) {
        // A link in the header drags as a link, as anywhere else.
        if ((event.target as HTMLElement).closest('a')) return;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', id);
        if (slot.current) {
          const box = slot.current.getBoundingClientRect();
          event.dataTransfer.setDragImage(slot.current, event.clientX - box.left, event.clientY - box.top);
        }
        onDragging(id);
      },
      end: () => onDragging(null),
      keys(event: React.KeyboardEvent<HTMLElement>) {
        const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0;
        if (!direction) return;
        event.preventDefault();
        onStep(direction);
      },
    }),
    [height, id, onDragging, onStep],
  );
  return (
    <div
      ref={slot}
      data-bento-card={id}
      style={{ '--bento-span': span, '--bento-half': span > BENTO_COLUMNS / 2 ? 2 : 1, ...(height === undefined ? {} : { '--bento-height': `${height}px` }) } as React.CSSProperties}
      className={cn(
        'group/slot relative min-w-0 md:[grid-column:span_var(--bento-half)] xl:[grid-column:span_var(--bento-span)]',
        height !== undefined && 'md:h-(--bento-height)',
        dragging === id && 'opacity-50',
        over && dragging && dragging !== id && 'rounded-[12px] outline-2 outline-offset-2 outline-brand outline-dashed',
      )}
      onDragOver={dragging ? (event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setOver(true); } : undefined}
      onDragLeave={() => setOver(false)}
      onDrop={dragging ? (event) => { event.preventDefault(); setOver(false); onDropOn(id); } : undefined}
    >
      <BentoMove.Provider value={move}>{children}</BentoMove.Provider>
      <button
        type="button"
        onPointerDown={(event) => followPointer(event, (pointer) => onSize({ span: spanAt(pointer) }))}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') { event.preventDefault(); onSize({ span: clampBentoSpan(span - 1) }); }
          if (event.key === 'ArrowRight') { event.preventDefault(); onSize({ span: clampBentoSpan(span + 1) }); }
        }}
        aria-label={`Largura de ${label}: ${span} de ${BENTO_COLUMNS} colunas. Arraste, ou use as setas esquerda e direita.`}
        className={cn(edge, 'top-3 -right-2 bottom-3 w-4 cursor-ew-resize xl:flex')}
      >
        <span aria-hidden="true" className={cn(edgeBar, 'h-10 w-1')} />
      </button>
      <button
        type="button"
        onPointerDown={(event) => followPointer(event, (pointer) => onSize({ height: heightAt(pointer) }))}
        onDoubleClick={() => onSize({ height: null })}
        onKeyDown={(event) => {
          const from = height ?? slot.current?.offsetHeight ?? 0;
          if (event.key === 'ArrowUp') { event.preventDefault(); onSize({ height: clampBentoHeight(from - 16) }); }
          if (event.key === 'ArrowDown') { event.preventDefault(); onSize({ height: clampBentoHeight(from + 16) }); }
          if (event.key === 'Escape' || event.key === 'Delete') { event.preventDefault(); onSize({ height: null }); }
        }}
        aria-label={`Altura de ${label}: ${height === undefined ? 'a do conteúdo' : `${height} pixels`}. Arraste, ou use as setas para cima e para baixo; Delete volta à altura do conteúdo.`}
        title="Clique duas vezes para voltar à altura do conteúdo"
        className={cn(edge, 'right-3 -bottom-2 left-3 h-4 cursor-ns-resize md:flex')}
      >
        <span aria-hidden="true" className={cn(edgeBar, 'h-1 w-10')} />
      </button>
      {/* The corner sizes both at once; the two edges are its keyboard path. */}
      <span
        aria-hidden="true"
        onPointerDown={(event) => followPointer(event, (pointer) => onSize({ span: spanAt(pointer), height: heightAt(pointer) }))}
        className="absolute -right-2 -bottom-2 z-[2] hidden size-5 cursor-nwse-resize touch-none xl:block"
      />
    </div>
  );
}

/** Which cards show, and the way back to the product's arrangement. */
export function CustomizeBentoMenu() {
  const prefs = useSyncExternalStore(subscribeBentoPreferences, readBentoPreferencesSnapshot, serverBentoPreferencesSnapshot);
  const layout = useSyncExternalStore(subscribeBentoLayout, readBentoLayoutSnapshot, serverBentoLayoutSnapshot);
  const isDefault = isDefaultBentoPreferences(prefs) && isDefaultBentoArrangement(layout);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-border/80 bg-card/85 px-2.5 text-[12px] font-medium text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:border-border-strong hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:h-9"
        >
          <GridFourIcon className="size-3.5" aria-hidden="true" />
          Personalizar
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <p className="text-[13px] font-medium text-foreground">Personalizar Início</p>
            <p className="text-[11.5px] text-muted-foreground">Escolha os blocos visíveis. Para mudar a ordem, arraste um bloco pelo cabeçalho; para o tamanho, puxe as bordas.</p>
          </div>
          <button
            type="button"
            disabled={isDefault}
            onClick={() => { resetBentoPreferences(); resetBentoArrangement(); }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45"
          >
            <ArrowCounterClockwiseIcon className="size-3" aria-hidden="true" />
            Restaurar padrão
          </button>
        </div>
        <div className="flex flex-col gap-1">
          {BENTO_CARDS.map((card) => {
            const enabled = prefs[card.id];
            return (
              <button
                key={card.id}
                type="button"
                role="switch"
                aria-checked={enabled}
                onClick={() => toggleBentoCard(card.id)}
                className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-foreground">{card.label}</span>
                  <span className="block truncate text-[11.5px] text-muted-foreground">{card.description}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-150 ease-(--ease)',
                    enabled
                      ? 'border-brand/60 bg-brand'
                      : 'border-border-strong bg-muted',
                  )}
                >
                  <span
                    className={cn(
                      'size-3.5 rounded-full bg-background shadow-xs transition-transform duration-150 ease-(--ease)',
                      enabled ? 'translate-x-[18px]' : 'translate-x-0.5',
                    )}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

type DeadlineRow = {
  key: string;
  title: string;
  dueOn: string;
  caseName: string | null;
  href: string;
};

export function HorizonBento({
  day,
  now,
}: {
  day: Day | null;
  now: Date | null;
}) {
  const prefs = useSyncExternalStore(
    subscribeBentoPreferences,
    readBentoPreferencesSnapshot,
    serverBentoPreferencesSnapshot,
  );
  const layout = useSyncExternalStore(subscribeBentoLayout, readBentoLayoutSnapshot, serverBentoLayoutSnapshot);
  const [dragging, setDragging] = useState<BentoCardId | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const bridge = useConversationBridge();
  const shell = useShell();
  const { conversations, loading: conversationsLoading } = useConversationList();
  const publicationsOpen = useModuleOpen('publications');
  const ready = Boolean(day);
  const end = day ? weekEnd(day) : undefined;
  const meetingsEnd = useMemo(
    () => (day ? new Date(day.start.getFullYear(), day.start.getMonth(), day.start.getDate() + 7) : null),
    [day],
  );

  // Shared real Justisia queries (deduplicated by TanStack Query across the workspace)
  const casesQuery = useCapabilityQuery('k5_vault_list_cases', {});
  const dueTasksQuery = useCapabilityQuery(
    'k5_agenda_list_activities',
    { kind: 'task', openOnly: true, dueTo: day?.tomorrow, limit: LIST_LIMIT },
    { enabled: ready && (prefs.needs || prefs.alerts) },
  );
  const homeTomorrowQuery = useWorkspaceQuery<HomeOverview>(
    ['home', day?.tomorrow ?? ''],
    day && (prefs.needs || prefs.alerts) ? `/api/home?today=${day.tomorrow}` : null,
  );
  const approvalsQuery = useWorkspaceQuery<{ approvals: Omit<PendingApproval, 'module'>[] }>(
    ['approvals', 'pending'],
    prefs.needs ? '/api/approvals' : null,
  );
  const weekTasksQuery = useCapabilityQuery(
    'k5_agenda_list_activities',
    { kind: 'task', openOnly: true, dueTo: end, limit: LIST_LIMIT },
    { enabled: ready && prefs.activity },
  );
  const homeWeekQuery = useWorkspaceQuery<HomeOverview>(
    ['home', end ?? ''],
    end && prefs.activity ? `/api/home?today=${end}` : null,
  );
  const meetingsQuery = useCapabilityQuery(
    'k5_agenda_list_activities',
    { kind: 'meeting', openOnly: true, from: day?.start.toISOString(), to: meetingsEnd?.toISOString(), limit: LIST_LIMIT },
    { enabled: ready && prefs.agenda },
  );
  const portalOverviewQuery = useWorkspaceQuery<unknown>(
    ['client-portal-overview'],
    prefs.agenda ? '/api/client-portal/overview' : null,
  );
  const publicationsQuery = useCapabilityQuery(
    'k5_judicial_list_publications',
    { from: day?.today, to: day?.today, limit: LIST_LIMIT },
    { enabled: ready && publicationsOpen && prefs.alerts },
  );

  const casesList = useMemo(() => {
    const list = [...(casesQuery.data?.cases ?? [])];
    list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
    return list;
  }, [casesQuery.data]);

  const caseNames = useMemo(
    () => Object.fromEntries(casesList.map((item) => [item.id, item.name])),
    [casesList],
  );

  const conversationTitles = useMemo(
    () => Object.fromEntries(conversations.map((item) => [item.id, item.title])),
    [conversations],
  );

  const pendingApprovals = useMemo<PendingApproval[]>(() => {
    const raw = approvalsQuery.data?.approvals ?? [];
    return [...raw]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
      .map((item) => {
        const owner = toolModule(item.capabilityName);
        return {
          ...item,
          conversationId: item.conversationId ?? null,
          module: owner ? MODULE_LABELS[owner] : null,
        };
      });
  }, [approvalsQuery.data]);

  const urgentDeadlines = useMemo<DeadlineRow[]>(() => {
    if (!day) return [];
    // Tasks shared on a case come from the home read below, with those of cases shared by other offices.
    const personal = (dueTasksQuery.error ? [] : dueTasksQuery.data?.activities ?? []).flatMap((task) =>
      !task.shared && task.dueOn && task.dueOn <= day.tomorrow
        ? [
            {
              key: `task:${task.id}`,
              title: task.title,
              dueOn: task.dueOn,
              caseName: task.caseId ? caseNames[task.caseId] ?? null : null,
              href: taskHref(task.id),
            },
          ]
        : [],
    );
    const shared = (homeTomorrowQuery.data?.tasks ?? [])
      .filter((task) => task.dueOn <= day.tomorrow)
      .map((task) => ({
        key: `case-task:${task.id}`,
        title: task.title,
        dueOn: task.dueOn,
        caseName: task.caseName,
        href: `/app/vault/cases/${encodeURIComponent(task.caseId)}?section=tasks&task=${encodeURIComponent(task.id)}`,
      }));
    return [...personal, ...shared].sort(
      (a, b) => a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title, 'pt-BR') || a.key.localeCompare(b.key),
    );
  }, [day, dueTasksQuery.data, dueTasksQuery.error, homeTomorrowQuery.data, caseNames]);

  const overdueDeadlines = useMemo(
    () => (day ? urgentDeadlines.filter((item) => item.dueOn < day.today) : []),
    [day, urgentDeadlines],
  );

  // Weekly activity chart: real open deadlines + real conversation/case updates per weekday
  const weekActivity = useMemo(() => {
    if (!day) return null;
    const dueDates = [
      ...(weekTasksQuery.data?.activities ?? []).flatMap((task) => (task.dueOn && !task.shared ? [task.dueOn] : [])),
      ...(homeWeekQuery.data?.tasks ?? []).map((task) => task.dueOn),
    ];
    const strip = weekStrip(dueDates, day);
    const dateSet = new Set(strip.map((item) => item.date));
    const updatesByDate = new Map<string, number>();

    for (const convo of conversations) {
      const parsed = new Date(convo.updatedAt);
      if (Number.isNaN(parsed.getTime())) continue;
      const key = localDate(parsed);
      if (dateSet.has(key)) updatesByDate.set(key, (updatesByDate.get(key) ?? 0) + 1);
    }
    for (const item of casesList) {
      const parsed = new Date(item.updatedAt);
      if (Number.isNaN(parsed.getTime())) continue;
      const key = localDate(parsed);
      if (dateSet.has(key)) updatesByDate.set(key, (updatesByDate.get(key) ?? 0) + 1);
    }

    const bars = strip.map((entry) => {
      const deadlines = entry.marks.length;
      const updates = updatesByDate.get(entry.date) ?? 0;
      return {
        ...entry,
        deadlines,
        updates,
        total: deadlines + updates,
        hasLate: entry.marks.includes('late'),
      };
    });
    const totalDeadlines = bars.reduce((sum, item) => sum + item.deadlines, 0);
    const totalUpdates = bars.reduce((sum, item) => sum + item.updates, 0);
    const maxTotal = Math.max(1, ...bars.map((item) => item.total));
    return { bars, totalDeadlines, totalUpdates, total: totalDeadlines + totalUpdates, maxTotal };
  }, [day, weekTasksQuery.data, homeWeekQuery.data, conversations, casesList]);

  const todayMeetings = useMemo(() => {
    if (!day) return [];
    return (meetingsQuery.data?.activities ?? [])
      .filter((item) => item.startsAt && new Date(item.startsAt) < day.end)
      .sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));
  }, [day, meetingsQuery.data]);

  const portalParsed = useMemo(
    () => (portalOverviewQuery.data === undefined ? null : portalOverviewDto.safeParse(portalOverviewQuery.data)),
    [portalOverviewQuery.data],
  );
  const portalOpenItems = useMemo(() => {
    if (!portalParsed?.success || portalHidden(portalOverviewQuery.error)) return [];
    return portalParsed.data.items.filter((item) => openKinds.has(item.kind));
  }, [portalParsed, portalOverviewQuery.error]);
  const portalNow = useMemo(
    () => (portalParsed?.success ? Date.parse(portalParsed.data.generatedAt) : now?.getTime() ?? 0),
    [portalParsed, now],
  );

  const todayPublications = useMemo(() => {
    if (!publicationsOpen || (publicationsQuery.error && unavailable(publicationsQuery.error))) return [];
    return publicationRows(publicationsQuery.data?.publications ?? []);
  }, [publicationsOpen, publicationsQuery.data, publicationsQuery.error]);

  const openPlaces = useMemo(
    () => (shell?.places ?? []).filter((place) => place.href !== HOME_HREF),
    [shell?.places],
  );

  function openConversation(id: string | null) {
    if (id) bridge?.select(id);
    shell?.setPanel('open');
  }

  const isPending = (query: { isPending: boolean; fetchStatus: string }) =>
    query.isPending && query.fetchStatus !== 'idle';

  const needsLoading =
    !day || isPending(dueTasksQuery) || isPending(homeTomorrowQuery) || isPending(approvalsQuery);
  const needsTotal = pendingApprovals.length + urgentDeadlines.length;
  const needsFailed =
    !needsLoading &&
    needsTotal === 0 &&
    ([homeTomorrowQuery, approvalsQuery].some((q) => q.error) ||
      Boolean(dueTasksQuery.error && !unavailable(dueTasksQuery.error)));

  const alertsTotal = overdueDeadlines.length + todayPublications.length;
  const alertsLoading =
    !day || isPending(dueTasksQuery) || isPending(homeTomorrowQuery) || (publicationsOpen && isPending(publicationsQuery));

  const renderCard = (id: BentoCardId): ReactNode => {
    switch (id) {
      case 'working': {
        const isWorking = shell?.activity.state === 'working';
        const isAttention = shell?.activity.state === 'attention';
        // Only conversations with a turn still running; finished ones are in Recentes and the history.
        const running = conversations.filter((item) => item.running);
        const recentConvos = running.slice(0, 4);
        return (
          <BentoCard
            key="working"
            title="Em andamento"
            icon={isWorking ? CircleNotchIcon : PulseIcon}
            busy={conversationsLoading}
            badge={
              isWorking ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-ink">
                  <span className="size-1.5 rounded-full bg-brand" aria-hidden="true" />
                  Ativa
                </span>
              ) : running.length > 0 ? (
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground tabular-nums">
                  {running.length}
                </span>
              ) : null
            }
            action={
              conversations.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    bridge?.showHistory();
                    shell?.setPanel('open');
                  }}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Histórico
                  <ArrowRightIcon className="size-3" aria-hidden="true" />
                </button>
              ) : null
            }
          >
            {isWorking && (
              <button
                type="button"
                onClick={() => shell?.setPanel('open')}
                className="flex items-center justify-between gap-2 rounded-lg border border-brand/30 bg-brand-soft px-3 py-2 text-left outline-none transition-colors duration-150 ease-(--ease) hover:border-brand/50 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-brand-ink">
                  <CircleNotchIcon className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  <span className="truncate">A Justisia está trabalhando em um pedido…</span>
                </span>
                <span className="shrink-0 text-[12px] font-medium text-brand-ink">Ver</span>
              </button>
            )}
            {isAttention && (
              <button
                type="button"
                onClick={() => shell?.setPanel('open')}
                className="flex items-center justify-between gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-left outline-none transition-colors duration-150 ease-(--ease) hover:border-warning/55 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-warning-ink">
                  <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
                  <span className="truncate">A Justisia aguarda sua confirmação</span>
                </span>
                <span className="shrink-0 text-[12px] font-medium text-warning-ink">Abrir</span>
              </button>
            )}
            {conversationsLoading && !recentConvos.length ? (
              <CardSkeleton rows={3} />
            ) : recentConvos.length > 0 ? (
              <ul className="flex flex-col gap-0.5">
                {recentConvos.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openConversation(item.id)}
                      className={rowClass}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {item.hasDocument ? (
                          <FileTextIcon className="size-3.5 shrink-0 text-brand-ink" aria-hidden="true" />
                        ) : (
                          <ChatTextIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        )}
                        <span className="truncate text-[13.5px] font-medium text-foreground">
                          {item.title}
                        </span>
                        {item.hasDocument && (
                          <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10.5px] font-medium text-brand-ink">
                            Doc
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-[12px] text-subtle-foreground tabular-nums">
                        {now ? relativeWhen(item.updatedAt, now) : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : isWorking || isAttention ? null : (
              <p className="py-2 text-[13px] text-muted-foreground">
                Nenhuma conversa em andamento. Peça algo à Justisia acima para começar.
              </p>
            )}
          </BentoCard>
        );
      }

      case 'needs': {
        const shownDeadlines = urgentDeadlines.slice(0, 6);
        const hiddenDeadlines = urgentDeadlines.length - shownDeadlines.length;
        return (
          <BentoCard
            key="needs"
            title="Precisa de você"
            icon={HourglassIcon}
            busy={needsLoading}
            badge={
              needsTotal > 0 ? (
                <span className="rounded-full bg-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-warning-ink tabular-nums">
                  {needsTotal}
                </span>
              ) : null
            }
            action={<CardHeaderLink href={calendarHref('tasks')}>Tarefas</CardHeaderLink>}
          >
            {needsLoading && needsTotal === 0 ? (
              <CardSkeleton rows={4} />
            ) : needsFailed ? (
              <div className="flex flex-wrap items-center gap-2 py-1 text-[13px] text-muted-foreground">
                Não foi possível carregar os pendentes.
                <Button variant="outline" size="sm" onClick={() => void invalidateWorkspaceData()}>
                  Tentar novamente
                </Button>
              </div>
            ) : needsTotal === 0 ? (
              <div className="flex items-center gap-2 py-2 text-[13px] text-muted-foreground">
                <CheckCircleIcon className="size-4 shrink-0 text-success" aria-hidden="true" />
                <span>Nada precisa de você agora.</span>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {pendingApprovals.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <p className="px-2 text-[11px] font-medium tracking-[0.02em] text-subtle-foreground uppercase">
                      Aguardando sua confirmação
                    </p>
                    <ul className="flex flex-col gap-0.5">
                      {pendingApprovals.slice(0, 4).map((approval) => {
                        const sends = isSendCapability(approval.capabilityName);
                        const title =
                          (approval.conversationId && conversationTitles[approval.conversationId]) ||
                          'A Justisia aguarda sua confirmação';
                        return (
                          <li key={approval.id}>
                            <button
                              type="button"
                              onClick={() => openConversation(approval.conversationId)}
                              className={rowClass}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                {sends ? (
                                  <PaperPlaneTiltIcon className="size-3.5 shrink-0 text-brand-ink" aria-hidden="true" />
                                ) : (
                                  <LightningIcon className="size-3.5 shrink-0 text-brand-ink" aria-hidden="true" />
                                )}
                                <span className="min-w-0">
                                  <span className="block truncate text-[13.5px] font-medium text-foreground">
                                    {title}
                                  </span>
                                  <span className="block truncate text-[12px] text-muted-foreground">
                                    {[approval.module, `Expira às ${clockTime(approval.expiresAt)}`]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </span>
                                </span>
                              </span>
                              <span className="shrink-0 text-[12px] font-medium text-brand-ink">
                                {sends ? 'Confirmar envio' : 'Confirmar'}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {shownDeadlines.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <p className="px-2 text-[11px] font-medium tracking-[0.02em] text-subtle-foreground uppercase">
                      Prazos e tarefas
                    </p>
                    <ul className="flex flex-col gap-0.5">
                      {shownDeadlines.map((item) => {
                        const isLate = day ? item.dueOn < day.today : false;
                        const isToday = day ? item.dueOn === day.today : false;
                        const statusLabel = isLate ? 'Vencido' : isToday ? 'Hoje' : 'Amanhã';
                        return (
                          <li key={item.key}>
                            <Link href={item.href} className={rowClass}>
                              <span className="flex min-w-0 items-center gap-2">
                                {isLate ? (
                                  <WarningCircleIcon className="size-3.5 shrink-0 text-destructive" aria-hidden="true" />
                                ) : isToday ? (
                                  <ClockIcon className="size-3.5 shrink-0 text-warning-ink" aria-hidden="true" />
                                ) : (
                                  <CheckSquareIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                )}
                                <span className="min-w-0">
                                  <span className="block truncate text-[13.5px] font-medium text-foreground">
                                    {item.title}
                                  </span>
                                  {item.caseName && (
                                    <span className="block truncate text-[12px] text-muted-foreground">
                                      {item.caseName}
                                    </span>
                                  )}
                                </span>
                              </span>
                              <span
                                className={cn(
                                  'shrink-0 text-[12px] font-medium tabular-nums',
                                  isLate
                                    ? 'text-destructive'
                                    : isToday
                                      ? 'text-warning-ink'
                                      : 'text-muted-foreground',
                                )}
                              >
                                {statusLabel}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                    {hiddenDeadlines > 0 && (
                      <Link
                        href={calendarHref('tasks')}
                        className="mt-0.5 inline-flex items-center gap-1 self-start rounded-md px-2 py-1 text-[12px] font-medium text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        +{hiddenDeadlines} {hiddenDeadlines === 1 ? 'prazo' : 'prazos'} na Agenda
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}
          </BentoCard>
        );
      }

      case 'activity': {
        const loading = !day || isPending(weekTasksQuery) || isPending(homeWeekQuery);
        const subtitle = !weekActivity
          ? '7 dias'
          : weekActivity.total === 0
            ? 'Esta semana · sem registros'
            : [
                'Esta semana',
                weekActivity.totalDeadlines > 0
                  ? `${weekActivity.totalDeadlines} ${weekActivity.totalDeadlines === 1 ? 'prazo' : 'prazos'}`
                  : null,
                weekActivity.totalUpdates > 0
                  ? `${weekActivity.totalUpdates} ${weekActivity.totalUpdates === 1 ? 'movimentação' : 'movimentações'}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ');

        return (
          <BentoCard
            key="activity"
            title="Atividade da semana"
            icon={CalendarDotsIcon}
            busy={loading}
            action={<CardHeaderLink href={calendarHref('calendar')}>Agenda</CardHeaderLink>}
          >
            {!weekActivity ? (
              <div aria-hidden="true" className="h-[112px] rounded-lg bg-muted/50" />
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[28px] leading-none font-semibold tracking-[-0.03em] text-foreground tabular-nums">
                    {weekActivity.total}
                  </span>
                  <span className="truncate text-[12px] text-muted-foreground">{subtitle}</span>
                </div>
                <ul className="grid grid-cols-7 gap-2 pt-1" aria-label="Atividade por dia da semana">
                  {weekActivity.bars.map((item) => {
                    const barHeight =
                      item.total === 0
                        ? 4
                        : Math.max(12, Math.round((item.total / weekActivity.maxTotal) * 56));
                    const parts = [
                      item.deadlines > 0
                        ? `${item.deadlines} ${item.deadlines === 1 ? 'prazo' : 'prazos'}`
                        : null,
                      item.updates > 0
                        ? `${item.updates} ${item.updates === 1 ? 'movimentação' : 'movimentações'}`
                        : null,
                    ].filter(Boolean);
                    const ariaLabel = `${LONG_WEEKDAY[item.weekday] ?? item.weekday}, dia ${item.day}: ${parts.length ? parts.join(' e ') : 'sem registros'}`;
                    return (
                      <li key={item.date} className="min-w-0">
                        <Link
                          href={calendarHref('calendar')}
                          aria-label={ariaLabel}
                          title={ariaLabel}
                          className="group flex flex-col items-center gap-1.5 rounded-md py-1 outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="flex h-[62px] w-full flex-col items-center justify-end gap-1">
                            {item.hasLate && (
                              <span
                                aria-hidden="true"
                                className="size-1.5 rounded-full bg-destructive"
                              />
                            )}
                            <span
                              aria-hidden="true"
                              style={{ height: `${barHeight}px` }}
                              className={cn(
                                'w-full max-w-[26px] rounded-[4px] transition-colors duration-150 ease-(--ease)',
                                item.total === 0
                                  ? 'bg-muted/80'
                                  : item.today
                                    ? 'bg-brand'
                                    : 'bg-chart-mark/80 group-hover:bg-chart-mark',
                              )}
                            />
                          </span>
                          <span
                            className={cn(
                              'text-[11px] tabular-nums',
                              item.today
                                ? 'font-semibold text-foreground'
                                : 'text-subtle-foreground group-hover:text-muted-foreground',
                            )}
                          >
                            {WEEKDAY_INITIAL[item.weekday] ?? item.weekday[0]}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </BentoCard>
        );
      }

      case 'cases': {
        const loading = isPending(casesQuery);
        const shownCases = casesList.slice(0, 4);
        const extraCount = Math.max(0, casesList.length - shownCases.length);
        return (
          <BentoCard
            key="cases"
            title="Casos ativos"
            icon={FoldersIcon}
            busy={loading}
            badge={
              casesList.length > 0 ? (
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground tabular-nums">
                  {casesList.length}
                </span>
              ) : null
            }
            action={<CardHeaderLink href="/app/vault?tab=casos">Cofre</CardHeaderLink>}
          >
            {loading && !casesList.length ? (
              <div role="status" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <span className="sr-only">Carregando casos…</span>
                <div aria-hidden="true" className="h-[64px] rounded-lg bg-muted/50" />
                <div aria-hidden="true" className="h-[64px] rounded-lg bg-muted/50" />
              </div>
            ) : shownCases.length > 0 ? (
              <>
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {shownCases.map((item) => {
                    const docs =
                      item.documentCount > 0
                        ? `${item.documentCount} ${item.documentCount === 1 ? 'arquivo' : 'arquivos'}`
                        : null;
                    const detail = [
                      docs ?? item.client.name ?? item.description,
                      now ? relativeWhen(item.updatedAt, now) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <li key={item.id} className="min-w-0">
                        <Link
                          href={`/app/vault/cases/${encodeURIComponent(item.id)}`}
                          className="flex h-full min-w-0 flex-col justify-between gap-1.5 rounded-lg border border-border/80 bg-pane/60 px-3 py-2.5 outline-none transition-colors duration-150 ease-(--ease) hover:border-border-strong hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="size-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />
                            <span className="truncate text-[13px] font-medium text-foreground">
                              {item.name}
                            </span>
                          </span>
                          <span className="truncate text-[11.5px] text-muted-foreground tabular-nums">
                            {detail || 'Caso aberto'}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {extraCount > 0 && (
                  <Link
                    href="/app/vault?tab=casos"
                    className="inline-flex items-center gap-1 self-start rounded-md px-1.5 py-1 text-[12px] font-medium text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    +{extraCount} mais {extraCount === 1 ? 'caso' : 'casos'}
                  </Link>
                )}
              </>
            ) : (
              <div className="flex items-center justify-between gap-2 py-1 text-[13px] text-muted-foreground">
                <span>Nenhum caso cadastrado ainda.</span>
                <Link
                  href="/app/vault"
                  className="shrink-0 font-medium text-foreground underline-offset-4 hover:underline"
                >
                  Abrir Cofre
                </Link>
              </div>
            )}
          </BentoCard>
        );
      }

      case 'agenda': {
        const loading = !day || isPending(meetingsQuery);
        const topPortal = portalOpenItems.slice(0, 3);
        const shortcuts: { label: string; href: string; icon: AppIcon }[] = [
          { label: 'Agenda', href: calendarHref('calendar'), icon: CalendarBlankIcon },
          { label: 'Cofre', href: '/app/vault', icon: FoldersIcon },
          { label: 'Financeiro', href: financeHref('overview'), icon: WalletIcon },
          ...(publicationsOpen
            ? [{ label: 'Processos', href: '/app/publications', icon: NewspaperIcon }]
            : []),
          { label: 'Mensagens', href: '/app/messages', icon: ChatIcon },
        ];
        return (
          <BentoCard
            key="agenda"
            title="Agenda e clientes"
            icon={CalendarBlankIcon}
            busy={loading}
            action={<CardHeaderLink href={officeHref('clients')}>Clientes</CardHeaderLink>}
          >
            {loading && !todayMeetings.length && !topPortal.length ? (
              <CardSkeleton rows={2} />
            ) : (
              <div className="flex flex-col gap-2">
                {todayMeetings.length > 0 || topPortal.length > 0 ? (
                  <ul className="flex flex-col gap-0.5">
                    {todayMeetings.slice(0, 3).map((meeting) => {
                      const isPast = Boolean(now && meeting.endsAt && new Date(meeting.endsAt) < now);
                      const caseName = meeting.caseId ? caseNames[meeting.caseId] ?? null : null;
                      return (
                        <li key={meeting.id}>
                          <Link
                            href={calendarHref('calendar', { activityId: meeting.id })}
                            className={cn(rowClass, isPast && 'opacity-65')}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span
                                className={cn(
                                  'size-1.5 shrink-0 rounded-full',
                                  isPast ? 'bg-border-strong' : 'bg-success',
                                )}
                                aria-hidden="true"
                              />
                              <span className="min-w-0">
                                <span className="block truncate text-[13.5px] font-medium text-foreground">
                                  {meeting.title}
                                </span>
                                {caseName && (
                                  <span className="block truncate text-[12px] text-muted-foreground">
                                    {caseName}
                                  </span>
                                )}
                              </span>
                            </span>
                            <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums">
                              {meeting.startsAt ? clockTime(meeting.startsAt) : 'Hoje'}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                    {topPortal.map((item) => {
                      const line = overviewLine(item, portalNow);
                      const dotColor =
                        line.tone === 'danger'
                          ? 'bg-destructive'
                          : line.tone === 'warning'
                            ? 'bg-warning'
                            : 'bg-success';
                      return (
                        <li key={`${item.kind}:${item.id}`}>
                          <Link href={item.href} className={rowClass}>
                            <span className="flex min-w-0 items-center gap-2">
                              <span className={cn('size-1.5 shrink-0 rounded-full', dotColor)} aria-hidden="true" />
                              <span className="min-w-0">
                                <span className="block truncate text-[13.5px] font-medium text-foreground">
                                  {item.clientName}
                                </span>
                                <span className="block truncate text-[12px] text-muted-foreground">
                                  {item.title}
                                </span>
                              </span>
                            </span>
                            <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums">
                              {line.text}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="py-1 text-[13px] text-muted-foreground">
                    Sem reuniões ou pendências de clientes para hoje.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2.5">
                  {shortcuts.map((shortcut) => {
                    const ShortcutIcon = shortcut.icon;
                    return (
                      <Link
                        key={shortcut.href}
                        href={shortcut.href}
                        className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border/70 bg-pane/60 px-2.5 text-[12px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:border-border-strong hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <ShortcutIcon className="size-3.5 shrink-0" aria-hidden="true" />
                        {shortcut.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </BentoCard>
        );
      }

      case 'recents': {
        const recentPlaces = openPlaces.slice(0, 3);
        const recentConvos = conversations.slice(0, 3);
        const hasAny = recentPlaces.length > 0 || recentConvos.length > 0;
        return (
          <BentoCard
            key="recents"
            title="Acessos recentes"
            icon={ClockCounterClockwiseIcon}
            busy={conversationsLoading && !hasAny}
          >
            {hasAny ? (
              <ul className="flex flex-col gap-0.5">
                {recentPlaces.map((place) => {
                  const info = placeOf(place.href);
                  const PlaceIcon = info.icon;
                  return (
                    <li key={place.href}>
                      <Link href={place.href} className={rowClass}>
                        <span className="flex min-w-0 items-center gap-2">
                          <PlaceIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                          <span className="truncate text-[13.5px] font-medium text-foreground">
                            {place.title || info.title}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-subtle-foreground">
                          aba aberta
                        </span>
                      </Link>
                    </li>
                  );
                })}
                {recentConvos.map((item) => (
                  <li key={`recent-chat:${item.id}`}>
                    <button
                      type="button"
                      onClick={() => openConversation(item.id)}
                      className={rowClass}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <ChatTextIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="truncate text-[13.5px] text-foreground">{item.title}</span>
                      </span>
                      <span className="shrink-0 text-[12px] text-subtle-foreground tabular-nums">
                        {now ? relativeWhen(item.updatedAt, now) : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-1 text-[13px] text-muted-foreground">
                Seus últimos acessos e conversas aparecem aqui.
              </p>
            )}
          </BentoCard>
        );
      }

      case 'alerts': {
        return (
          <BentoCard
            key="alerts"
            title="Alertas e publicações"
            icon={WarningCircleIcon}
            busy={alertsLoading}
            badge={
              alertsTotal > 0 ? (
                <span className="rounded-full bg-destructive/15 px-1.5 py-0.5 text-[11px] font-medium text-destructive tabular-nums">
                  {alertsTotal}
                </span>
              ) : null
            }
            action={
              publicationsOpen ? (
                <CardHeaderLink href="/app/publications">Processos</CardHeaderLink>
              ) : null
            }
          >
            {alertsLoading && alertsTotal === 0 ? (
              <CardSkeleton rows={2} />
            ) : alertsTotal === 0 ? (
              <div className="flex items-center gap-2 py-2 text-[13px] text-muted-foreground">
                <CheckCircleIcon className="size-4 shrink-0 text-success" aria-hidden="true" />
                <span>Nenhum alerta pendente</span>
              </div>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {overdueDeadlines.slice(0, 4).map((item) => (
                  <li key={`late:${item.key}`}>
                    <Link href={item.href} className={rowClass}>
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="size-1.5 shrink-0 rounded-full bg-destructive" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block truncate text-[13.5px] font-medium text-foreground">
                            {item.title}
                          </span>
                          {item.caseName && (
                            <span className="block truncate text-[12px] text-muted-foreground">
                              {item.caseName}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 text-[12px] font-medium text-destructive tabular-nums">
                        Venceu {shortDate(item.dueOn)}
                      </span>
                    </Link>
                  </li>
                ))}
                {todayPublications.slice(0, 4).map((pub) => (
                  <li key={`pub:${pub.key}`}>
                    <Link href={pub.href} className={rowClass}>
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="size-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block truncate text-[13.5px] font-medium text-foreground">
                            {pub.title}
                          </span>
                          {pub.detail && (
                            <span className="block truncate text-[12px] text-muted-foreground">
                              {pub.detail}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums">
                        {pub.count === 1 ? '1 pub.' : `${pub.count} pubs.`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </BentoCard>
        );
      }
    }
  };

  const shown = layout.order.filter((id) => prefs[id]);
  const totalVisible = visibleBentoCount(prefs);
  const labelOf = (id: BentoCardId) => BENTO_CARDS.find((card) => card.id === id)?.label ?? id;

  return (
    <div className="mx-auto flex w-full max-w-[1480px] flex-col gap-3">
      <p role="status" className="sr-only">{announcement}</p>
      {totalVisible === 0 ? (
        <div className="horizon-card flex flex-col items-center justify-center gap-2.5 rounded-xl border border-border bg-card px-6 py-8 text-center">
          <UsersIcon className="size-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-[13.5px] text-muted-foreground">
            Todos os blocos do painel estão ocultos.
          </p>
          <Button variant="outline" size="sm" onClick={() => resetBentoPreferences()}>
            Restaurar padrão
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-12">
          {shown.map((id) => (
            <BentoSlot
              key={id}
              id={id}
              label={labelOf(id)}
              span={layout.spans[id]}
              height={layout.heights[id]}
              dragging={dragging}
              onDragging={setDragging}
              onDropOn={(target) => {
                if (!dragging || dragging === target) return;
                writeBentoLayout({ order: moveBentoCard(layout.order, dragging, target) });
                setAnnouncement(`${labelOf(dragging)} agora fica no lugar de ${labelOf(target)}.`);
                setDragging(null);
              }}
              onStep={(direction) => {
                writeBentoLayout({ order: stepBentoCard(layout.order, id, direction, (card) => prefs[card]) });
                setAnnouncement(`${labelOf(id)} movido para ${direction < 0 ? 'antes' : 'depois'}.`);
              }}
              onSize={(size) => {
                const span = size.span ?? layout.spans[id];
                const height = size.height === undefined ? layout.heights[id] : size.height ?? undefined;
                if (span === layout.spans[id] && height === layout.heights[id]) return;
                const heights = { ...layout.heights };
                if (height === undefined) delete heights[id];
                else heights[id] = height;
                writeBentoLayout({ spans: { ...layout.spans, [id]: span }, heights });
                setAnnouncement(`${labelOf(id)}: ${span} de ${BENTO_COLUMNS} colunas${height === undefined ? '' : `, ${height} pixels de altura`}.`);
              }}
            >
              {renderCard(id)}
            </BentoSlot>
          ))}
        </div>
      )}
    </div>
  );
}
