'use client';

import gsap from 'gsap';
import Link from 'next/link';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FolderSimpleIcon } from '@/components/ui/icons';
import { FileThumbnail } from '@/components/casos/file-thumbnail';
import { LumeLogo } from '@/components/lume-logo';
import { useModuleOpen } from '@/components/module-access';
import { PermissionModeControl } from '@/components/lume-panel/permission-mode';
import { MODULE_LABELS } from '@k5/contracts/chat-plan';
import { useCanvasActive } from '@/components/lume/canvas-host';
import { useConversationBridge, useConversationList } from '@/components/lume/conversation-bridge';
import { useLumeState, useLumeWorkspace } from '@/components/lume/workspace-context';
import { CanvasMeta, useShell } from '@/components/shell/shell-context';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { localDate } from '@/lib/calendar-days';
import type { ChatMention } from '@k5/contracts/chat-mention-contract';
import { toolModule } from '@k5/contracts/chat-status';
import type { HomeOverview } from '@/lib/home-overview';
import { CapabilityRequestError, useCapabilityQuery, useWorkspaceQuery } from '@/lib/query/workspace-query';
import { cn } from '@/lib/utils';
import { driveRecents, firstName, greeting, relativeWhen, type DriveItem, type RecentArtifact, type RecentFile } from './drive-recents';
import { FirstSteps } from './first-steps';
import { InicioComposer } from './inicio-composer';
import { needsYou, NEED_CARDS, type NeedCard, type PendingApproval } from './needs-you';
import { newRequestSerial, serverNewRequestSerial, subscribeNewRequest } from './new-request';
import { dayOf, type Day } from './today';
import { useNow } from './use-minute';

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

// What needs the person is the loudest thing under the composer: raised cards on paper, the reason in brand ink.
const cardClass = 'flex min-h-[96px] min-w-0 flex-col gap-1 rounded-xl border border-border-strong bg-card px-4 py-3.5 text-left shadow-(--shadow-float) outline-none transition-colors duration-150 ease-(--ease) hover:border-ring focus-visible:ring-2 focus-visible:ring-ring';

function NeedCardView({ card, onConversation }: { card: NeedCard; onConversation: (id: string | null) => void }) {
  const body = <>
    <span className="text-[12.5px] font-medium text-brand-ink">{card.label}</span>
    <span className="line-clamp-2 text-[14.5px] leading-snug font-medium text-foreground">{card.title}</span>
    {card.detail && <span className={cn('truncate text-muted-foreground', card.mono ? 'font-mono text-[12px]' : 'text-[12.5px]')}>{card.detail}</span>}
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
    <section aria-labelledby="inicio-needs" aria-busy={loading} className="flex flex-col gap-3">
      <h2 id="inicio-needs" className="flex items-center gap-2 font-heading text-[20px] leading-tight font-normal tracking-[-0.015em] text-foreground">
        Precisa de você
        {cards.length > 0 && <><span aria-hidden="true" className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 font-sans text-[11.5px] font-medium text-brand-foreground tabular-nums">{cards.length}</span><span className="sr-only">: {cards.length} {cards.length === 1 ? 'item' : 'itens'}</span></>}
      </h2>
      {loading && !cards.length ? (
        <div role="status" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <span className="sr-only">Carregando o que precisa de você…</span>
          {Array.from({ length: NEED_CARDS }, (_, index) => <span key={index} aria-hidden="true" className={cn('h-[96px] rounded-xl bg-muted/60', index === 2 && 'max-sm:hidden')} />)}
        </div>
      ) : cards.length ? (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {cards.map((card) => <li key={card.key} className="grid min-w-0"><NeedCardView card={card} onConversation={openConversation} /></li>)}
        </ul>
      ) : <p className="text-[13.5px] text-muted-foreground">{failed ? 'Não foi possível ver o que precisa de você agora.' : 'Nada pede você agora.'}</p>}
    </section>
  );
}

/** The 4:5 thumbnail: a paper sheet with the title for a Lume document, the type's glyph for a file. */
function Thumbnail({ item }: { item: DriveItem }) {
  return <FileThumbnail kind={item.kind} title={item.title} />;
}

/** Recentes no Cofre is a quiet shelf: six small sheets in the composer's column, three on a phone. */
const recentGrid = 'grid grid-cols-3 gap-x-2.5 gap-y-3 sm:grid-cols-6';

function DriveRecents({ now }: { now: Date | null }) {
  const artifacts = useWorkspaceQuery<{ artifacts: RecentArtifact[] }>(['inicio-artifacts'], '/api/artifacts?limit=6&everywhere=true');
  const files = useWorkspaceQuery<{ documents: RecentFile[] }>(['vault-documents', 'recent'], '/api/vault/documents?limit=6');
  const items = useMemo(() => driveRecents(artifacts.data?.artifacts ?? [], files.data?.documents ?? []), [artifacts.data, files.data]);
  const loading = (artifacts.isPending || files.isPending) && !items.length;
  const failed = !items.length && Boolean(artifacts.error && files.error);
  return (
    <section aria-labelledby="inicio-drive" className="mx-auto flex w-full max-w-[720px] flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="inicio-drive" className="text-[12.5px] font-normal text-subtle-foreground">Recentes no Cofre</h2>
        <Link href="/app/vault?tab=recentes" className="inline-flex h-7 items-center rounded-full px-2.5 text-[12.5px] text-muted-foreground outline-none hover:text-foreground transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">Ver todos</Link>
      </div>
      {loading ? (
        <div role="status" className={recentGrid}>
          <span className="sr-only">Carregando os recentes…</span>
          {Array.from({ length: 6 }, (_, index) => <span key={index} aria-hidden="true" className={cn('aspect-[4/5] rounded-lg bg-muted/60', index >= 3 && 'max-sm:hidden')} />)}
        </div>
      ) : items.length ? (
        <ul className={recentGrid}>
          {items.map((item, index) => (
            <li key={item.key} className={cn('min-w-0', index >= 3 && 'max-sm:hidden')}>
              <Link href={item.href} className="group flex flex-col gap-1.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                <span className="transition-opacity duration-150 ease-(--ease) group-hover:opacity-85"><Thumbnail item={item} /></span>
                <span className="flex min-w-0 flex-col px-0.5">
                  <span className="truncate text-[12px] text-foreground/85">{item.title}</span>
                  <span className="min-h-[1lh] truncate text-[11.5px] text-subtle-foreground">
                    {now && <time dateTime={item.at}>{relativeWhen(item.at, now)}</time>}{item.private && ' · só você'}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-[13.5px] text-muted-foreground">{failed ? 'Não foi possível carregar os recentes.' : 'Nada no Cofre ainda. Os documentos do Lume e os seus arquivos aparecem aqui.'}</p>}
    </section>
  );
}

/**
 * Início: a greeting, the composer that starts a new conversation in the panel, what needs the person
 * today and their newest documents. The day's figures, lists and calendar live in Agenda. Writing
 * clears the page down to the greeting and the composer.
 */
export function Inicio({ name, serverGreeting }: { name: string; serverGreeting: string }) {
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
  // fade back in under them; the tween clears its inline styles when it lands.
  useLayoutEffect(() => {
    const element = hero.current;
    const from = heroTop.current;
    heroTop.current = null;
    if (!element || from === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const shift = from - element.getBoundingClientRect().top;
    const context = gsap.context(() => {
      if (Math.abs(shift) > 1) gsap.fromTo(element, { y: shift }, { y: 0, duration: 0.5, ease: 'expo.out', clearProps: 'transform' });
      const below = page.current?.querySelectorAll('[data-inicio-below]');
      if (!composing && below?.length) gsap.fromTo(below, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.35, delay: 0.08, stagger: 0.04, ease: 'expo.out', clearProps: 'opacity,transform' });
    });
    return () => context.revert();
  }, [composing]);
  const cases = useCapabilityQuery('k5_vault_list_cases', {});
  const caseNames = useMemo(() => Object.fromEntries((cases.data?.cases ?? []).map((item) => [item.id, item.name])), [cases.data]);

  // "Novo pedido" asks for a fresh composer; only the Início on screen takes it.
  const requested = useSyncExternalStore(subscribeNewRequest, newRequestSerial, serverNewRequestSerial);

  // The conversation opens at once with the request in it, while the new conversation is created
  // behind it; a failure folds it back so the text and the reason show here.
  async function send(text: string, mentions: ChatMention[]) {
    setBusy(true); setFailure('');
    shell?.setPanel('open');
    try {
      if (!await bridge?.start({ text, mentions })) {
        setFailure('Leia e aceite o aviso sobre os dados no painel do Lume para começar.');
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
          <h1 className="flex items-center justify-center gap-3 text-center font-heading text-[30px] leading-[1.1] font-normal tracking-[-0.03em] text-balance md:gap-4 md:text-[46px]">
            <LumeLogo className="h-9 md:h-12" />
            <span>{hello}</span>
          </h1>
          <div className="flex flex-col gap-2">
            <InicioComposer caseId={sources.caseId} busy={busy} onSend={send} fresh={requested} active={active} onComposingChange={compose} />
            <div className="flex min-w-0 items-center justify-between gap-2 px-1">
              <CaseScope />
              <PermissionModeControl />
            </div>
            {failure && <p role="alert" className="px-1 text-[13px] text-destructive">{failure}</p>}
          </div>
        </div>
        <div data-inicio-below hidden={composing}><NeedsYou day={day} caseNames={caseNames} /></div>
      </div>
      <div data-inicio-below hidden={composing} className="w-full"><DriveRecents now={now} /></div>
      {/* Primeiros passos stays on Início until the person finishes or dismisses it. */}
      <div data-inicio-below hidden={composing} className="mx-auto w-full max-w-[720px]"><FirstSteps /></div>
    </div>
  );
}

