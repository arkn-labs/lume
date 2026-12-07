'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import {
  ArrowsOutIcon,
  ChatTextIcon,
  FileTextIcon,
  FolderSimpleIcon,
  PlusIcon,
} from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Hint } from '@/components/ui/tooltip';
import { PermissionModeControl } from '@/components/lume-panel/permission-mode';
import { useCanvasActive } from '@/components/lume/canvas-host';
import { useConversationBridge, useConversationList } from '@/components/lume/conversation-bridge';
import { useLumeState, useLumeWorkspace } from '@/components/lume/workspace-context';
import { HorizonBackdrop } from '@/components/shell/horizon-backdrop';
import { CanvasMeta, useShell } from '@/components/shell/shell-context';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { localDate } from '@/lib/calendar-days';
import type { ChatMention } from '@/lib/chat-mention-contract';
import type { Modalities } from '@/lib/ai-modalities';
import { useCapabilityQuery } from '@/lib/query/workspace-query';
import { cn } from '@/lib/utils';
import { firstName, greeting, relativeWhen } from './drive-recents';
import { FirstSteps } from './first-steps';
import { HorizonBento } from './horizon-bento';
import { InicioComposer } from './inicio-composer';
import { newRequestSerial, serverNewRequestSerial, subscribeNewRequest } from './new-request';
import { dateLine, dayOf } from './today';
import { useNow } from './use-minute';

const NO_CASE = '__none';

/** "Caso ou pasta": the case the new conversation works on, kept as the panel's selected source. */
function CaseScope() {
  const { controller } = useLumeWorkspace();
  const { sources } = useLumeState();
  const cases = useCapabilityQuery('k5_vault_list_cases', {});
  const list = cases.data?.cases ?? [];
  function choose(value: string) {
    const picked = list.find((item) => item.id === value);
    controller.dispatch({
      type: 'sources',
      sources: { caseId: picked?.id ?? null, caseLabel: picked?.name, documentIds: [], researchReferenceIds: [] },
    });
  }
  return (
    <Select value={sources.caseId ?? NO_CASE} onValueChange={choose}>
      <SelectTrigger
        size="sm"
        aria-label="Caso ou pasta do pedido"
        className="h-[30px] max-w-[min(220px,100%)] gap-1 rounded-[6px] border-0 bg-transparent px-2 text-[12.5px] text-muted-foreground shadow-none hover:bg-accent hover:text-foreground data-[size=sm]:h-[30px] max-md:h-10 max-md:data-[size=sm]:h-10 [&>svg]:size-3"
      >
        <FolderSimpleIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <SelectValue placeholder="Caso ou pasta" />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        <SelectItem value={NO_CASE}>Caso ou pasta</SelectItem>
        {sources.caseId && !list.some((item) => item.id === sources.caseId) && (
          <SelectItem value={sources.caseId}>{sources.caseLabel ?? 'Caso selecionado'}</SelectItem>
        )}
        {list.map((item) => (
          <SelectItem key={item.id} value={item.id}>
            {item.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

type ComposerTab = 'new' | 'conversations';

/**
 * Início: full-bleed Horizon atmospheric hero with the tabbed Justisia composer and the
 * customizable 2-column Bento dashboard beneath it.
 */
export function Inicio({
  name,
  serverGreeting,
  modalities,
}: {
  name: string;
  serverGreeting: string;
  modalities: Modalities;
}) {
  const now = useNow();
  const dayKey = now ? localDate(now) : null;
  const day = useMemo(() => (dayKey ? dayOf(new Date(`${dayKey}T12:00:00`)) : null), [dayKey]);
  const bridge = useConversationBridge();
  const shell = useShell();
  const { sources } = useLumeState();
  const { conversations, loading: conversationsLoading } = useConversationList();
  const active = useCanvasActive();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [tab, setTab] = useState<ComposerTab>('new');

  // "Novo pedido" asks for a fresh composer; switch back to the new-conversation tab and honor it.
  const requested = useSyncExternalStore(subscribeNewRequest, newRequestSerial, serverNewRequestSerial);
  const [seenRequest, setSeenRequest] = useState(requested);
  if (active && requested > seenRequest) {
    setSeenRequest(requested);
    if (tab !== 'new') setTab('new');
  }

  // The conversation opens at once with the request in it, while the new conversation is created
  // behind it; a failure folds it back so the text and the reason show here.
  async function send(text: string, mentions: ChatMention[], files: File[]) {
    setBusy(true);
    setFailure('');
    shell?.setPanel('open');
    try {
      if (!(await bridge?.start({ text, mentions, files }))) {
        setFailure('Leia e aceite o aviso sobre os dados no painel da Justisia para começar.');
        return false;
      }
      return true;
    } catch (cause) {
      shell?.setPanel('collapsed');
      setFailure(cause instanceof Error ? cause.message : 'Não foi possível começar a conversa.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function openConversation(id: string) {
    bridge?.select(id);
    shell?.setPanel('open');
  }

  const first = firstName(name);
  // Until the browser's hour is known, the server's guess shows; both usually agree, so nothing moves.
  const hello = `${now ? greeting(now) : serverGreeting}${first ? `, ${first}` : ''}`;
  const todayLabel = now ? dateLine(now) : null;
  const recentConversations = conversations.slice(0, 6);

  const tabButton = (activeTab: boolean) =>
    cn(
      'inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] font-medium outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring',
      activeTab
        ? 'bg-selected text-foreground'
        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
    );

  const headerIconButton =
    'grid size-7 shrink-0 place-items-center rounded-[6px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring';

  const headerLeft = (
    <div role="tablist" aria-label="Modo do comando da Justisia" className="flex items-center gap-1">
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'new'}
        onClick={() => setTab('new')}
        className={tabButton(tab === 'new')}
      >
        Nova conversa
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'conversations'}
        onClick={() => setTab('conversations')}
        className={tabButton(tab === 'conversations')}
      >
        <span>Conversas</span>
        {conversations.length > 0 && (
          <span className="rounded-[5px] bg-muted px-1.5 py-0.25 text-[11px] text-muted-foreground tabular-nums">
            {conversations.length}
          </span>
        )}
      </button>
    </div>
  );

  const headerRight = (
    <Hint label="Abrir painel lateral da Justisia">
      <button
        type="button"
        aria-label="Abrir painel lateral da Justisia"
        className={headerIconButton}
        onClick={() => shell?.setPanelMode('floating')}
      >
        <ArrowsOutIcon className="size-3.5" aria-hidden="true" />
      </button>
    </Hint>
  );

  const conversationsPanel = (
    <div role="tabpanel" aria-label="Conversas recentes com a Justisia" className="flex flex-col">
      {conversationsLoading && !recentConversations.length ? (
        <div role="status" className="flex flex-col gap-1.5 p-3">
          <span className="sr-only">Carregando conversas…</span>
          <div aria-hidden="true" className="h-9 rounded-lg bg-muted/50" />
          <div aria-hidden="true" className="h-9 rounded-lg bg-muted/50" />
          <div aria-hidden="true" className="h-9 rounded-lg bg-muted/50" />
        </div>
      ) : recentConversations.length > 0 ? (
        <ul className="max-h-[248px] overflow-y-auto p-2">
          {recentConversations.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => openConversation(item.id)}
                className="flex min-h-10 w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {item.hasDocument ? (
                    <FileTextIcon className="size-4 shrink-0 text-brand-ink" aria-hidden="true" />
                  ) : (
                    <ChatTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                  <span className="truncate text-[13.5px] font-medium text-foreground">
                    {item.title}
                  </span>
                </span>
                <span className="shrink-0 text-[12px] text-subtle-foreground tabular-nums">
                  {now ? relativeWhen(item.updatedAt, now) : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-center text-[13.5px] text-muted-foreground">
          Você ainda não tem conversas com a Justisia.
        </p>
      )}
      <div className="flex items-center justify-between gap-2 border-t border-border/70 px-3 py-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 px-2.5 text-[12.5px] text-foreground"
          onClick={() => setTab('new')}
        >
          <PlusIcon className="size-3.5" aria-hidden="true" />
          Iniciar nova conversa
        </Button>
        {conversations.length > 0 && (
          <button
            type="button"
            onClick={() => {
              bridge?.showHistory();
              shell?.setPanel('open');
            }}
            className="rounded-md px-2 py-1 text-[12px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            Ver todas
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="relative min-h-full w-full">
      <CanvasMeta title="Início" subject={{ kind: 'office' }} />
      <HorizonBackdrop />

      <div className="relative z-10 flex flex-col gap-10 px-4 pt-24 pb-16 md:gap-12 md:px-8 md:pt-36">
        <section aria-labelledby="inicio-headline" className="mx-auto flex w-full max-w-[680px] flex-col gap-5">
          <div className="flex flex-col items-center gap-1.5 text-center">
            <p className="text-xs font-medium text-white/85 drop-shadow-[0_1px_6px_rgba(10,32,68,0.45)] dark:text-foreground/75 dark:drop-shadow-none">
              {hello}
              {todayLabel ? <span className="text-white/70 dark:text-foreground/55"> · {todayLabel}</span> : null}
            </p>
            <h1
              id="inicio-headline"
              className="text-center text-[24px] leading-[1.15] font-medium tracking-[-0.025em] text-balance text-white drop-shadow-[0_1px_12px_rgba(10,32,68,0.48)] dark:text-foreground dark:drop-shadow-[0_1px_10px_rgba(0,0,0,0.45)] md:text-[30px]"
            >
              Em que a Justisia pode ajudar hoje?
            </h1>
          </div>

          <div className="flex flex-col gap-2">
            <InicioComposer
              caseId={sources.caseId}
              busy={busy}
              onSend={send}
              fresh={requested}
              active={active}
              modalities={modalities}
              headerLeft={headerLeft}
              headerRight={headerRight}
              showWorkflowButton
              onBeforeWorkflow={() => setTab('new')}
              footerLeft={
                <>
                  <CaseScope />
                  <PermissionModeControl />
                </>
              }
              bodyOverride={tab === 'conversations' ? conversationsPanel : undefined}
            />
            {failure && (
              <p role="alert" className="px-1 text-[13px] text-destructive">
                {failure}
              </p>
            )}
          </div>
        </section>

        <div className="mx-auto flex w-full max-w-[980px] flex-col gap-8">
          <div className="mx-auto w-full max-w-[720px] empty:hidden">
            <FirstSteps />
          </div>
          <HorizonBento day={day} now={now} />
        </div>
      </div>
    </div>
  );
}
