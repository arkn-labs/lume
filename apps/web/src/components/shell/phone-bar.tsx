'use client';

import { useRef, useState } from 'react';
import { ArrowLeftIcon, BellIcon, ListIcon, NotePencilIcon } from '@/components/ui/icons';
import { useConversationList } from '@/components/lume/conversation-bridge';
import { useLumeState, useLumeWorkspace } from '@/components/lume/workspace-context';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { isDocumentHref } from '@/lib/lume-workspace';
import { cn } from '@/lib/utils';
import type { Person } from './account-menu';
import type { ShellAccess } from './modules';
import { OfficeSidebar, useNewRequest } from './office-sidebar';
import { placeOf } from './places';
import { useShell } from './shell-context';

/** A 44px icon button of the phone's top bar, its glyph at 18px. */
const barButton =
  'relative grid size-11 shrink-0 place-items-center rounded-[7px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-[var(--chrome-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-[var(--chrome-hover)]';

export type PhoneBarProps = {
  access: ShellAccess;
  person: Person;
  unread: number;
  pending: boolean;
  onSearch(): void;
  onNotifications(opener: HTMLElement): void;
  onFeedback(opener: HTMLElement): void;
  onLogout(): void;
};

/**
 * The phone's top bar: the menu opens the sidebar in a sheet from the left;
 * the center shows the current mode/view or conversation title; the right holds "Novo pedido" and
 * the notification bell with a compact amber unread badge. A place the conversation opened beside
 * it trades the menu for the way back to the conversation. A document brings its own header, so the
 * bar steps aside while one fills the screen.
 */
export function PhoneBar({ access, person, unread, pending, onSearch, onNotifications, onFeedback, onLogout }: PhoneBarProps) {
  const shell = useShell();
  const state = useLumeState();
  const { closeCanvas } = useLumeWorkspace();
  const { conversations, selectedId } = useConversationList();
  const newRequest = useNewRequest();
  const [menu, setMenu] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const chat = state.mobile === 'chat';
  const showsDocument = !chat && isDocumentHref(state.href);
  const beside = !chat && !showsDocument && state.mode === 'floating';
  const place = placeOf(state.href);
  const title = chat
    ? (selectedId ? conversations.find((item) => item.id === selectedId)?.title || 'Nova conversa' : 'Justisia')
    : state.resource?.title || place.title;
  const bellLabel = unread > 0 ? `Notificações, ${unread} não ${unread === 1 ? 'lida' : 'lidas'}` : 'Notificações';
  const unreadBadge = unread > 99 ? '99+' : String(unread);

  return (
    <>
      <header
        aria-label="Barra da Justisia"
        className={cn(
          'lume-phone-bar relative z-20 grid h-14 flex-none grid-cols-[88px_minmax(0,1fr)_88px] items-center border-b border-border/70 bg-background/85 px-1.5 backdrop-blur-md md:hidden',
          showsDocument && 'hidden',
        )}
      >
        {beside ? (
          <button type="button" aria-label="Voltar à conversa" onClick={() => void closeCanvas()} className={barButton}>
            <ArrowLeftIcon className="size-[18px]" aria-hidden="true" />
          </button>
        ) : (
          <button
            ref={opener}
            type="button"
            aria-label="Abrir o menu"
            aria-haspopup="dialog"
            aria-expanded={menu}
            data-tutorial="navigation account"
            onClick={() => setMenu(true)}
            className={barButton}
          >
            <ListIcon className="size-[18px]" aria-hidden="true" />
            {!chat && shell && shell.activity.state !== 'idle' && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-2.5 right-2.5 size-1.5 rounded-full',
                  shell.activity.state === 'attention' ? 'bg-warning' : 'bg-brand',
                )}
              />
            )}
          </button>
        )}

        <div className="flex min-w-0 justify-center px-1">
          <p className="inline-flex max-w-full items-center truncate rounded-[7px] border border-border/60 bg-[var(--chrome-bg)] px-3 py-1 text-[13.5px] font-medium text-foreground">
            <span className="truncate">{title}</span>
          </p>
        </div>

        <div className="flex items-center justify-end">
          <button type="button" aria-label="Novo pedido" onClick={() => newRequest()} className={barButton}>
            <NotePencilIcon className="size-[18px]" aria-hidden="true" />
          </button>
          <button type="button" aria-label={bellLabel} onClick={(event) => onNotifications(event.currentTarget)} className={barButton}>
            <BellIcon className="size-[18px]" aria-hidden="true" />
            {unread > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-1 font-mono text-[10px] font-semibold tabular-nums leading-none text-[#131417]"
              >
                {unreadBadge}
              </span>
            )}
          </button>
        </div>
      </header>
      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent
          side="left"
          className="w-[min(320px,86vw)] gap-0 bg-canvas p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
          // Esc in a conversation's name being edited (Recentes) cancels the edit, not the menu.
          onEscapeKeyDown={(event) => {
            if (event.target instanceof Element && event.target.closest('[data-inline-rename]')) event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            // Another dialog opened from the menu (Procurar, feedback) keeps the focus; otherwise the menu button takes it back.
            event.preventDefault();
            if (!document.querySelector('[role="dialog"][data-state="open"]') && opener.current?.isConnected) opener.current.focus();
          }}
        >
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <OfficeSidebar
            variant="sheet"
            access={access}
            person={person}
            pending={pending}
            panel={shell?.panel ?? 'open'}
            onPanel={(next) => shell?.setPanel(next)}
            onDone={() => setMenu(false)}
            onSearch={onSearch}
            onLogout={onLogout}
            onFeedback={() => {
              setMenu(false);
              onFeedback(opener.current ?? document.body);
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
