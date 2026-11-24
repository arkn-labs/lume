'use client';

import { useSyncExternalStore, type Ref } from 'react';
import { BellIcon, CaretLeftIcon, CaretRightIcon, MagnifyingGlassIcon, MoonIcon, PlusIcon, SidebarSimpleIcon, SunIcon } from '@/components/ui/icons';
import { LumeLogo } from '@/components/lume-logo';
import { Hint } from '@/components/ui/tooltip';
import { useThemeToggle } from '@/components/theme-provider';
import { cn } from '@/lib/utils';
import type { PanelMode } from '@/lib/lume-workspace';
import type { LumeActivity } from './shell-context';
import { useNewRequest } from './office-sidebar';

const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);
const noSubscription = () => () => {};
function useShortcut(key: string) {
  return useSyncExternalStore(noSubscription, () => `${isMac() ? '⌘' : 'Ctrl'} ${key}`, () => `Ctrl ${key}`);
}

type NavigationApi = { canGoBack: boolean; canGoForward: boolean; addEventListener(type: string, listener: () => void): void; removeEventListener(type: string, listener: () => void): void };
const navigationApi = () => (typeof window === 'undefined' ? undefined : (window as unknown as { navigation?: NavigationApi }).navigation);
function subscribeHistory(listener: () => void) {
  const api = navigationApi();
  api?.addEventListener('currententrychange', listener);
  window.addEventListener('popstate', listener);
  return () => { api?.removeEventListener('currententrychange', listener); window.removeEventListener('popstate', listener); };
}
function useHistoryButtons() {
  const state = useSyncExternalStore(subscribeHistory, () => {
    const api = navigationApi();
    return api ? `${api.canGoBack ? 1 : 0}${api.canGoForward ? 1 : 0}` : '11';
  }, () => '11');
  return { back: state[0] === '1', forward: state[1] === '1' };
}

const iconButton = 'relative grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-[var(--chrome-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40';

export type OfficeTopbarProps = {
  sidebarCollapsed: boolean;
  collapseRef: Ref<HTMLButtonElement>;
  expandRef: Ref<HTMLButtonElement>;
  onCollapse(): void;
  onExpand(): void;
  panelMode: PanelMode;
  activity: LumeActivity;
  unread: number;
  onSearch(): void;
  onNotifications(opener: HTMLElement): void;
  onToggleSig(): void;
  sigRef?: Ref<HTMLButtonElement>;
};

export function OfficeTopbar({ sidebarCollapsed, collapseRef, expandRef, onCollapse, onExpand, panelMode, activity, unread, onSearch, onNotifications, onToggleSig, sigRef }: OfficeTopbarProps) {
  const newRequest = useNewRequest();
  const history = useHistoryButtons();
  const theme = useThemeToggle();
  const searchKey = useShortcut('K');
  const sigKey = useShortcut('J');
  const open = panelMode !== 'collapsed';
  const bellLabel = unread > 0 ? `Notificações, ${unread} não ${unread === 1 ? 'lida' : 'lidas'}` : 'Notificações';
  const working = activity.state === 'working' ? ', o Sig está trabalhando' : activity.state === 'attention' ? ', precisa de você' : '';

  return (
    <header className="hidden h-12 flex-none items-center gap-2 px-3 md:flex" aria-label="Barra utilitária">
      <div className="flex shrink-0 items-center gap-0.5">
        <Hint label={sidebarCollapsed ? 'Mostra a barra lateral.' : 'Esconde a barra lateral.'} side="bottom">
          <button ref={sidebarCollapsed ? expandRef : collapseRef} type="button"
            aria-label={sidebarCollapsed ? 'Mostrar a barra lateral' : 'Recolher barra lateral'}
            aria-expanded={!sidebarCollapsed} aria-controls="office-sidebar"
            onClick={sidebarCollapsed ? onExpand : onCollapse} className={iconButton}>
            <SidebarSimpleIcon className="size-4" aria-hidden="true" />
          </button>
        </Hint>
        <Hint label="Nova tarefa ou pedido" side="bottom">
          <button type="button" aria-label="Nova tarefa ou pedido" onClick={() => newRequest()} className={iconButton}>
            <PlusIcon className="size-4" aria-hidden="true" />
          </button>
        </Hint>
        <Hint label="Voltar" side="bottom">
          <button type="button" aria-label="Voltar" disabled={!history.back} onClick={() => window.history.back()} className={iconButton}>
            <CaretLeftIcon className="size-4" aria-hidden="true" />
          </button>
        </Hint>
        <Hint label="Avançar" side="bottom">
          <button type="button" aria-label="Avançar" disabled={!history.forward} onClick={() => window.history.forward()} className={iconButton}>
            <CaretRightIcon className="size-4" aria-hidden="true" />
          </button>
        </Hint>
      </div>

      <div className="flex min-w-0 flex-1 justify-center px-2">
        <button type="button" onClick={onSearch} aria-keyshortcuts="Control+K Meta+K"
          aria-label="Buscar casos, prazos ou perguntar ao Sig"
          className="flex h-9 w-full max-w-xl items-center gap-2.5 rounded-full border border-border bg-[var(--chrome-bg)] px-4 text-left text-[13.5px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-[var(--chrome-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <MagnifyingGlassIcon className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">Buscar casos, prazos ou perguntar ao Sig...</span>
          <kbd aria-hidden="true" className="shrink-0 rounded-sm bg-muted px-1.5 font-sans text-[11px] leading-[18px] text-muted-foreground">{searchKey}</kbd>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Hint label={open ? `Ocultar o Sig (${sigKey})` : `Abrir o Sig (${sigKey})`} side="bottom" align="end">
          <button ref={sigRef} type="button" aria-pressed={open} aria-expanded={open} aria-controls="lume-panel"
            aria-keyshortcuts="Control+J Meta+J"
            aria-label={open ? 'Ocultar o Sig' : `Abrir o Sig${working}`}
            onClick={onToggleSig}
            className={cn(
              'relative flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring',
              open
                ? 'border-primary bg-primary font-medium text-primary-foreground'
                : 'border-border bg-[var(--chrome-bg)] text-muted-foreground hover:bg-[var(--chrome-hover)] hover:text-foreground',
            )}>
            <LumeLogo className="h-3.5 shrink-0" />
            <span>Sig</span>
            {activity.state !== 'idle' && <span aria-hidden="true" className="size-1.5 rounded-full bg-brand" />}
          </button>
        </Hint>
        <Hint label="Notificações: atribuições, lembretes e alertas do escritório." side="bottom" align="end">
          <button type="button" aria-label={bellLabel} onClick={(event) => onNotifications(event.currentTarget)} className={iconButton}>
            <BellIcon className="size-4" aria-hidden="true" />
            {unread > 0 && <span aria-hidden="true" className="absolute top-[7px] right-2 size-1.5 rounded-full bg-brand" />}
          </button>
        </Hint>
        <Hint label={theme.dark ? 'Dia' : 'Noite'} side="bottom" align="end">
          <button type="button" aria-label={theme.label} disabled={!theme.mounted} onClick={theme.toggle} className={iconButton}>
            {theme.dark ? <SunIcon className="size-4" aria-hidden="true" /> : <MoonIcon className="size-4" aria-hidden="true" />}
          </button>
        </Hint>
      </div>
    </header>
  );
}
