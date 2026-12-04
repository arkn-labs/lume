'use client';

import Link from 'next/link';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FolderSimpleIcon, HourglassIcon, LightningIcon, NewspaperIcon, PaperPlaneTiltIcon, type AppIcon } from '@/components/ui/icons';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { CanvasSection, CanvasSectionLink } from '@/components/canvas/canvas-page';
import { Button } from '@/components/ui/button';
import { useModuleOpen } from '@/components/module-access';
import { PermissionModeControl } from '@/components/lume-panel/permission-mode';
import { MODULE_LABELS } from '@/components/lume-panel/plan';
import { useCanvasActive } from '@/components/lume/canvas-host';
import { useConversationBridge, useConversationList } from '@/components/lume/conversation-bridge';
import { useLumeState, useLumeWorkspace } from '@/components/lume/workspace-context';
import { CanvasMeta, useShell } from '@/components/shell/shell-context';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { localDate } from '@/lib/calendar-days';
import type { ChatMention } from '@/lib/chat-mention-contract';
import type { Modalities } from '@/lib/ai-modalities';
import { toolModule } from '@/lib/chat-status';
import type { HomeOverview } from '@/lib/home-overview';
import { calendarHref } from '@/lib/office-routes';
import { CapabilityRequestError, invalidateWorkspaceData, useCapabilityQuery, useWorkspaceQuery } from '@/lib/query/workspace-query';
import { cn } from '@/lib/utils';
import { firstName, greeting } from './drive-recents';
import { FirstSteps } from './first-steps';
import { InicioComposer } from './inicio-composer';
import { needsYou, NEED_CARDS, type NeedCard, type PendingApproval } from './needs-you';
import { newRequestSerial, serverNewRequestSerial, subscribeNewRequest } from './new-request';
import { dayOf, type Day } from './today';
import { useNow } from './use-minute';
import { weekEnd, weekStrip, type WeekMark } from './week';
import { WithClients } from './with-clients';

const LIST_LIMIT = 50;
const NO_CASE = '__none';
// A module the person cannot open has nothing for them today; it is not a failure of the page.
const unavailable = (error: unknown) => error instanceof CapabilityRequestError && ['FORBIDDEN', '403', 'NOT_FOUND', '404'].includes(error.code);

/** "Caso ou pasta": the case the new conversation works on, kept as the panel's selected source. */
function CaseScope() {
  const { controller } = useLumeWorkspace();
  const { sources } = useLumeState();
  const cases = useCapabilityQuery('k5_vault_list_cases', {});
  const list = cases.data?.cases ?? [];
  function choose(value: string) {
    const picked = list.find((item) => item.id === value);
    controller.dispatch({ type: 'sources', sources: { caseId: picked?.id ?? null, caseLabel: picked?.name, documentIds: [], researchReferenceIds: [] } });
  }
  return (
    <Select value={sources.caseId ?? NO_CASE} onValueChange={choose}>
      <SelectTrigger size="sm" aria-label="Caso ou pasta do pedido"
        className="h-[30px] max-w-[min(320px,100%)] gap-1 border-0 px-2.5 text-[12.5px] text-muted-foreground hover:bg-accent hover:text-foreground data-[size=sm]:h-[30px] max-md:h-11 max-md:data-[size=sm]:h-11 [&>svg]:size-3">
        <FolderSimpleIcon className="size-3.5" aria-hidden="true" />
        <SelectValue placeholder="Caso ou pasta" />
      </SelectTrigger>
      <SelectContent align="start">
        <SelectItem value={NO_CASE}>Caso ou pasta</SelectItem>
        {sources.caseId && !list.some((item) => item.id === sources.caseId) && <SelectItem value={sources.caseId}>{sources.caseLabel ?? 'Caso selecionado'}</SelectItem>}
        {list.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

// A flat tile on the canvas tone; the label says what kind of thing waits, in the color of its state.
const cardClass = 'flex min-h-[96px] min-w-0 flex-col rounded-2xl border border-border bg-pane p-4 text-left outline-none transition-colors duration-150 ease-(--ease) hover:border-border-strong hover:bg-selected focus-visible:ring-2 focus-visible:ring-ring';
const needLook: Record<NeedCard['kind'], { icon: AppIcon; tone: StatusTone }> = {
  late: { icon: HourglassIcon, tone: 'danger' },
  deadline: { icon: HourglassIcon, tone: 'warning' },
  send: { icon: PaperPlaneTiltIcon, tone: 'lume' },
  action: { icon: LightningIcon, tone: 'lume' },
  publications: { icon: NewspaperIcon, tone: 'muted' },
};

function NeedCardView({ card, onConversation }: { card: NeedCard; onConversation: (id: string | null) => void }) {
  const { icon: Icon, tone } = needLook[card.kind];
  const body = <>
    <StatusText tone={tone} className="flex items-center gap-1.5 text-[13px]"><Icon aria-hidden="true" className="size-4 shrink-0" />{card.label}</StatusText>
    <span className="mt-3 line-clamp-2 text-[15px] leading-snug font-medium text-balance text-foreground">{card.title}</span>
    {card.detail && <span className={cn('mt-1 truncate text-muted-foreground', card.mono ? 'font-mono text-[12px]' : 'text-[13px]')}>{card.detail}</span>}
  </>;
  return 'href' in card.open
    ? <Link href={card.open.href} className={cardClass}>{body}</Link>
    : <button type="button" onClick={() => onConversation((card.open as { conversationId: string | null }).conversationId)} className={cardClass}>{body}</button>;
}

function NeedsYou({ day, caseNames }: { day: Day | null; caseNames: Record<string, string> }) {
  const bridge = useConversationBridge();
  const shell = useShell();
  const { conversations } = useConversationList();
  const publicationsOpen = useModuleOpen('publications');
  const ready = Boolean(day);
  const tasks = useCapabilityQuery('k5_agenda_list_activities', { kind: 'task', openOnly: true, dueTo: day?.tomorrow, limit: LIST_LIMIT }, { enabled: ready });
  // The home overview lists shared-case tasks due by the date it is given: tomorrow, here.
  const home = useWorkspaceQuery<HomeOverview>(['home', day?.tomorrow ?? ''], day ? `/api/home?today=${day.tomorrow}` : null);
  const approvals = useWorkspaceQuery<{ approvals: Omit<PendingApproval, 'module'>[] }>(['approvals', 'pending'], '/api/approvals');
  const publications = useCapabilityQuery('k5_judicial_list_publications', { from: day?.today, to: day?.today, limit: LIST_LIMIT }, { enabled: ready && publicationsOpen });

  const titles = useMemo(() => Object.fromEntries(conversations.map((item) => [item.id, item.title])), [conversations]);
  const cards = useMemo(() => !day ? [] : needsYou({
    tasks: tasks.error ? [] : tasks.data?.activities ?? [],
    caseTasks: home.data?.tasks ?? [],
    approvals: (approvals.data?.approvals ?? []).map((item) => {
      const owner = toolModule(item.capabilityName);
      return { ...item, conversationId: item.conversationId ?? null, module: owner ? MODULE_LABELS[owner] : null };
    }),
    publications: publicationsOpen && !(publications.error && unavailable(publications.error)) ? publications.data?.publications ?? [] : null,
    conversations: titles,
  }, day, caseNames), [day, tasks.data, tasks.error, home.data, approvals.data, publications.data, publications.error, publicationsOpen, titles, caseNames]);

  const pending = (query: { isPending: boolean; fetchStatus: string }) => query.isPending && query.fetchStatus !== 'idle';
  const loading = !day || pending(tasks) || pending(home) || pending(approvals) || (publicationsOpen && pending(publications));
  const failed = !loading && !cards.length && [home, approvals].some((query) => query.error) || Boolean(tasks.error && !unavailable(tasks.error));

  function openConversation(id: string | null) {
    if (id) bridge?.select(id);
    shell?.setPanel('open');
  }

  return (
    <section aria-labelledby="inicio-needs" aria-busy={loading} className="flex flex-col gap-4">
      <h2 id="inicio-needs" className="font-heading text-[20px] leading-tight font-normal tracking-[-0.015em] text-foreground">Precisa de você</h2>
      {loading && !cards.length ? (
        <div role="status" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <span className="sr-only">Carregando o que precisa de você…</span>
          {Array.from({ length: NEED_CARDS }, (_, index) => <span key={index} aria-hidden="true" className={cn('h-[96px] rounded-lg bg-muted/60', index === 2 && 'max-sm:hidden')} />)}
        </div>
      ) : cards.length ? (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {cards.map((card) => <li key={card.key} className="grid min-w-0 max-sm:last:odd:col-span-2"><NeedCardView card={card} onConversation={openConversation} /></li>)}
        </ul>
      ) : failed ? (
        <div className="flex flex-wrap items-center gap-2 text-[13.5px] text-muted-foreground">
          Não foi possível carregar os pendentes.
          <Button variant="outline" size="sm" onClick={() => void invalidateWorkspaceData()}>Tentar novamente</Button>
        </div>
      ) : <p className="text-[13.5px] text-muted-foreground">Nada precisa de você agora.</p>}
    </section>
  );
}

const longWeekday: Record<string, string> = { Seg: 'Segunda', Ter: 'Terça', Qua: 'Quarta', Qui: 'Quinta', Sex: 'Sexta', Sáb: 'Sábado', Dom: 'Domingo' };
const markColor: Record<WeekMark, string> = { late: 'bg-destructive', soon: 'bg-warning', later: 'bg-border-strong' };

/** Esta semana: Monday to Sunday, one dot per open deadline, in the color of its urgency. Each day opens the Agenda. */
function WeekSummary({ day }: { day: Day | null }) {
  const end = day ? weekEnd(day) : undefined;
  const tasks = useCapabilityQuery('k5_agenda_list_activities', { kind: 'task', openOnly: true, dueTo: end, limit: LIST_LIMIT }, { enabled: Boolean(day) });
  const home = useWorkspaceQuery<HomeOverview>(['home', end ?? ''], end ? `/api/home?today=${end}` : null);
  const days = useMemo(() => !day ? [] : weekStrip([
    ...(tasks.data?.activities ?? []).flatMap((task) => task.dueOn ? [task.dueOn] : []),
    ...(home.data?.tasks ?? []).map((task) => task.dueOn),
  ], day), [day, tasks.data, home.data]);
  return (
    <CanvasSection title="Esta semana" label="Esta semana" action={<CanvasSectionLink href={calendarHref('calendar')}>Abrir a Agenda</CanvasSectionLink>}>
      {!days.length ? <div aria-hidden="true" className="h-[72px] rounded-lg bg-muted/60" /> : (
        <ul className="grid grid-cols-7 gap-1">
          {days.map((item) => (
            <li key={item.date} className="min-w-0">
              <Link href={calendarHref('calendar')} aria-label={`${longWeekday[item.weekday]}, dia ${item.day}: ${item.marks.length === 1 ? '1 prazo' : `${item.marks.length} prazos`}`}
                className={cn('flex min-h-[72px] flex-col items-center gap-0.5 rounded-md border border-transparent px-0.5 py-2 outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring', item.today && 'border-brand/30 bg-brand-soft text-brand-ink hover:bg-brand-soft')}>
                <span className={cn('text-[12.5px]', item.today ? 'font-medium text-brand-ink' : 'text-muted-foreground')}>{item.today ? 'Hoje' : item.weekday}</span>
                <span className="text-[20px] leading-tight tabular-nums">{item.day}</span>
                <span aria-hidden="true" className="flex flex-wrap justify-center gap-1 pt-1">
                  {item.marks.map((mark, index) => <span key={index} className={cn('size-2 rounded-full', markColor[mark])} />)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </CanvasSection>
  );
}

/**
 * Início: a greeting, the composer that starts a new conversation in the panel, what needs the person
 * today, what waits with clients in the portal and the week's deadlines. The day's figures, lists and calendar live in Agenda. Writing
 * clears the page down to the greeting and the composer.
 */
export function Inicio({ name, serverGreeting, modalities }: { name: string; serverGreeting: string; modalities: Modalities }) {
  const now = useNow();
  const dayKey = now ? localDate(now) : null;
  const day = useMemo(() => dayKey ? dayOf(new Date(`${dayKey}T12:00:00`)) : null, [dayKey]);
  const bridge = useConversationBridge();
  const shell = useShell();
  const { sources } = useLumeState();
  const active = useCanvasActive();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  // While the person writes, only the greeting and the composer stay, centred; the rest returns once
  // the composer is left empty. The sections stay mounted, so they come back as they were.
  const [composing, setComposing] = useState(false);
  const hero = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const heroTop = useRef<number | null>(null);
  const compose = useCallback((next: boolean) => {
    heroTop.current = hero.current?.getBoundingClientRect().top ?? null;
    setComposing(next);
  }, []);
  // The greeting and the composer glide to their new place (FLIP) instead of jumping, and the sections
  // fade back in under them; the animations leave no inline styles behind when they land.
  useLayoutEffect(() => {
    const element = hero.current;
    const from = heroTop.current;
    heroTop.current = null;
    if (!element || from === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const shift = from - element.getBoundingClientRect().top;
    const animations: Animation[] = [];
    const expoOut = 'cubic-bezier(0.16, 1, 0.3, 1)';
    if (Math.abs(shift) > 1 && typeof element.animate === 'function') {
      animations.push(
        element.animate(
          [{ transform: `translateY(${shift}px)` }, { transform: 'translateY(0)' }],
          { duration: 500, easing: expoOut },
        ),
      );
    }
    const below = page.current?.querySelectorAll<HTMLElement>('[data-inicio-below]');
    if (!composing && below?.length) {
      below.forEach((node, index) => {
        if (typeof node.animate !== 'function') return;
        animations.push(
          node.animate(
            [
              { opacity: 0, transform: 'translateY(8px)' },
              { opacity: 1, transform: 'translateY(0)' },
            ],
            {
              duration: 350,
              delay: 80 + index * 40,
              easing: expoOut,
              fill: 'backwards',
            },
          ),
        );
      });
    }
    return () => {
      animations.forEach((animation) => animation.cancel());
    };
  }, [composing]);
  const cases = useCapabilityQuery('k5_vault_list_cases', {});
  const caseNames = useMemo(() => Object.fromEntries((cases.data?.cases ?? []).map((item) => [item.id, item.name])), [cases.data]);

  // "Novo pedido" asks for a fresh composer; only the Início on screen takes it.
  const requested = useSyncExternalStore(subscribeNewRequest, newRequestSerial, serverNewRequestSerial);

  // The conversation opens at once with the request in it, while the new conversation is created
  // behind it; a failure folds it back so the text and the reason show here.
  async function send(text: string, mentions: ChatMention[], files: File[]) {
    setBusy(true); setFailure('');
    shell?.setPanel('open');
    try {
      if (!await bridge?.start({ text, mentions, files })) {
        setFailure('Leia e aceite o aviso sobre os dados no painel da Justisia para começar.');
        return false;
      }
      return true;
    } catch (cause) {
      shell?.setPanel('collapsed');
      setFailure(cause instanceof Error ? cause.message : 'Não foi possível começar a conversa.');
      return false;
    } finally { setBusy(false); }
  }

  const first = firstName(name);
  // Until the browser's hour is known, the server's guess shows; both usually agree, so nothing moves.
  const hello = `${now ? greeting(now) : serverGreeting}${first ? `, ${first}` : ''}`;
  return (
    <div ref={page} className="mx-auto flex min-h-full w-full max-w-[1120px] flex-col justify-center gap-10 px-4 pt-8 pb-10 md:gap-12 md:px-10 md:py-14">
      <CanvasMeta title="Início" subject={{ kind: 'office' }} />
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-7 md:gap-8">
        <div ref={hero} className="flex flex-col gap-7 md:gap-8">
          <h1 className="text-center font-heading text-[30px] leading-[1.1] font-normal tracking-[-0.03em] text-balance md:text-[46px]">
            {hello}
          </h1>
          <div className="flex flex-col gap-2">
            <InicioComposer caseId={sources.caseId} busy={busy} onSend={send} fresh={requested} active={active} onComposingChange={compose} modalities={modalities} />
            <div className="flex min-w-0 items-center justify-between gap-2 px-1">
              <CaseScope />
              <PermissionModeControl />
            </div>
            {failure && <p role="alert" className="px-1 text-[13px] text-destructive">{failure}</p>}
          </div>
        </div>
        <div data-inicio-below hidden={composing}><FirstSteps /></div>
        <div data-inicio-below hidden={composing}><NeedsYou day={day} caseNames={caseNames} /></div>
      </div>
      {/* Com clientes renders its own wrapper, and none at all when the portal has nothing. */}
      <WithClients hidden={composing} />
      <div data-inicio-below hidden={composing} className="mx-auto w-full max-w-[720px]"><WeekSummary day={day} /></div>
    </div>
  );
}

