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
import { useShell } from './shell-context';

/** A 44px icon button of the phone's top bar, its glyph at 18px. */
const barButton = 'relative grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-accent';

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
 * The phone's top bar, as in Claude's app: the menu, which opens the sidebar in a sheet from the left;
 * the title of the conversation or the place on screen; then "Novo pedido" and the bell. A place the
 * conversation opened beside it trades the menu for the way back to the conversation. A document has
 * its own header and way back, so the bar steps aside while one fills the screen.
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
  const title = chat
    ? (selectedId ? conversations.find((item) => item.id === selectedId)?.title || 'Nova conversa' : 'Justisia')
    : state.resource?.title ?? '';
  const bellLabel = unread > 0 ? `Notificações, ${unread} não ${unread === 1 ? 'lida' : 'lidas'}` : 'Notificações';

  return (
    <>
      <header aria-label="Barra da Justisia" className={cn('lume-phone-bar grid h-14 flex-none grid-cols-[88px_minmax(0,1fr)_88px] items-center border-b border-border bg-background px-1.5 md:hidden', showsDocument && 'hidden')}>
        {beside ? (
          <button type="button" aria-label="Voltar à conversa" onClick={() => void closeCanvas()} className={barButton}>
            <ArrowLeftIcon className="size-[18px]" aria-hidden="true" />
          </button>
        ) : (
          <button ref={opener} type="button" aria-label="Abrir o menu" aria-haspopup="dialog" aria-expanded={menu} data-tutorial="navigation account"
            onClick={() => setMenu(true)} className={barButton}>
            <ListIcon className="size-[18px]" aria-hidden="true" />
            {!chat && shell && shell.activity.state !== 'idle' && <span aria-hidden="true" className="absolute top-2.5 right-2.5 size-1.5 rounded-full bg-brand" />}
          </button>
        )}
        <p className="min-w-0 truncate text-center text-[15px] font-medium">{title}</p>
        <div className="flex items-center justify-end">
          <button type="button" aria-label="Novo pedido" onClick={() => newRequest()} className={barButton}>
            <NotePencilIcon className="size-[18px]" aria-hidden="true" />
          </button>
          <button type="button" aria-label={bellLabel} onClick={(event) => onNotifications(event.currentTarget)} className={barButton}>
            <BellIcon className="size-[18px]" aria-hidden="true" />
            {unread > 0 && <span aria-hidden="true" className="absolute top-2.5 right-2.5 size-1.5 rounded-full bg-brand" />}
          </button>
        </div>
      </header>
      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent side="left" className="w-[min(320px,86vw)] gap-0 bg-canvas p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
          // Esc in a conversation's name being edited (Recentes) cancels the edit, not the menu.
          onEscapeKeyDown={(event) => { if (event.target instanceof Element && event.target.closest('[data-inline-rename]')) event.preventDefault(); }}
          onCloseAutoFocus={(event) => {
            // Another dialog opened from the menu (Procurar, feedback) keeps the focus; otherwise the menu button takes it back.
            event.preventDefault();
            if (!document.querySelector('[role="dialog"][data-state="open"]') && opener.current?.isConnected) opener.current.focus();
          }}>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <OfficeSidebar variant="sheet" access={access} person={person} pending={pending}
            panel={shell?.panel ?? 'open'} onPanel={(next) => shell?.setPanel(next)} onDone={() => setMenu(false)}
            onSearch={onSearch} onLogout={onLogout}
            onFeedback={() => { setMenu(false); onFeedback(opener.current ?? document.body); }} />
        </SheetContent>
      </Sheet>
    </>
  );
}
