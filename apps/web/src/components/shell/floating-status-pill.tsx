'use client';

import { useState } from 'react';
import { CaretUpIcon, ChatTextIcon, FileTextIcon, PlusIcon, SidebarSimpleIcon } from '@/components/ui/icons';
import { LumeLogo } from '@/components/lume-logo';
import { useConversationBridge, useConversationList } from '@/components/lume/conversation-bridge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { PanelMode } from '@/lib/lume-workspace';
import { cn } from '@/lib/utils';
import type { LumeActivity } from './shell-context';
import { useShell } from './shell-context';
import { recentConversations } from './sidebar-items';

export type FloatingStatusPillProps = {
  panelMode: PanelMode;
  activity: LumeActivity;
  onToggleSig(): void;
  className?: string;
};

const MAX_DOCK_CONVERSATIONS = 7;

/**
 * Compact bottom-right floating status dock on desktop. Clicking opens an upward conversation
 * picker listing recent/active Justisia chats so the user can jump straight into any existing chat
 * in the side panel without accidentally spawning an empty chat.
 */
export function FloatingStatusPill({ panelMode, activity, onToggleSig, className }: FloatingStatusPillProps) {
  const shell = useShell();
  const bridge = useConversationBridge();
  const { conversations, selectedId, loading } = useConversationList();
  const [open, setOpen] = useState(false);

  if (panelMode !== 'collapsed') return null;

  const panelOpen = panelMode !== 'collapsed';
  const recent = recentConversations(conversations, MAX_DOCK_CONVERSATIONS);
  const count = conversations.length;
  const countLabel = count === 1 ? '1 conversa' : `${count} conversas`;

  const statusText =
    activity.state === 'working'
      ? 'Justisia trabalhando…'
      : activity.state === 'attention'
        ? 'Aguardando você'
        : count > 0
          ? countLabel
          : 'Justisia';

  function openConversation(id: string) {
    bridge?.select(id);
    if (panelMode === 'collapsed') shell?.setPanelMode('floating');
    setOpen(false);
  }

  function startNewConversation() {
    bridge?.create();
    if (panelMode === 'collapsed') shell?.setPanelMode('floating');
    setOpen(false);
  }

  function openFullHistory() {
    bridge?.showHistory();
    if (panelMode === 'collapsed') shell?.setPanelMode('floating');
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Conversas com a Justisia (${statusText})`}
          aria-expanded={open}
          className={cn(
            'horizon-hud-pill fixed right-4 bottom-4 z-30 hidden items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] font-medium text-foreground shadow-[var(--shadow-float)] outline-none focus-visible:ring-2 focus-visible:ring-ring md:inline-flex',
            activity.state === 'attention' && 'border-warning/50',
            activity.state === 'working' && 'border-brand/50',
            className,
          )}
        >
          {activity.state === 'working' ? (
            <span aria-hidden="true" className="relative flex size-2 shrink-0">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-brand" />
            </span>
          ) : activity.state === 'attention' ? (
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-warning" />
          ) : (
            <LumeLogo className="h-[14px] text-foreground/85" />
          )}

          <span className="whitespace-nowrap tabular-nums">{statusText}</span>

          <CaretUpIcon
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 ease-(--ease)',
              open && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </button>
      </PopoverTrigger>

      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        className="w-[310px] rounded-[10px] border-border bg-popover p-1.5 shadow-[var(--shadow-float)]"
      >
        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Conversas com a Justisia
          </span>
          <button
            type="button"
            onClick={() => {
              onToggleSig();
              setOpen(false);
            }}
            className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[11.5px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <SidebarSimpleIcon className="size-3" aria-hidden="true" />
            {panelOpen ? 'Ocultar painel' : 'Abrir painel'}
          </button>
        </div>

        <div className="max-h-[280px] overflow-y-auto [scrollbar-width:thin]">
          {loading && !recent.length ? (
            <p className="px-2.5 py-3 text-[12.5px] text-muted-foreground">Carregando conversas…</p>
          ) : recent.length > 0 ? (
            <ul className="flex flex-col gap-0.5">
              {recent.map((item) => {
                const current = panelOpen && item.id === selectedId;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => openConversation(item.id)}
                      className={cn(
                        'flex min-h-8 w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[13px] outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring',
                        current ? 'bg-selected font-medium text-foreground' : 'text-foreground/85 hover:bg-accent hover:text-foreground',
                      )}
                    >
                      {item.hasDocument ? (
                        <FileTextIcon className="size-3.5 shrink-0 text-brand-ink" aria-hidden="true" />
                      ) : (
                        <ChatTextIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      )}
                      <span className="min-w-0 flex-1 truncate">{item.title || 'Nova conversa'}</span>
                      {current && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-brand" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-2.5 py-3 text-[12.5px] text-muted-foreground">Nenhuma conversa aberta ainda.</p>
          )}
        </div>

        <div className="mt-1 flex items-center justify-between gap-2 border-t border-border/70 pt-1.5">
          <button
            type="button"
            onClick={startNewConversation}
            className="inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2 text-[12.5px] font-medium text-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            Nova conversa
          </button>
          {count > MAX_DOCK_CONVERSATIONS && (
            <button
              type="button"
              onClick={openFullHistory}
              className="rounded-[6px] px-2 py-1 text-[12px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              Ver todas ({count})
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
