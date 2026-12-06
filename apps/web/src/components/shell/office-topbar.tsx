'use client';

import { useRef, useState, useSyncExternalStore, type Ref } from 'react';
import {
  BellIcon,
  BugIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CreditCardIcon,
  DownloadSimpleIcon,
  LightbulbIcon,
  MagnifyingGlassIcon,
  MoonIcon,
  PlugIcon,
  PlusIcon,
  QuestionIcon,
  ShieldIcon,
  SignOutIcon,
  SlidersHorizontalIcon,
  SunIcon,
  UserCircleIcon,
} from '@/components/ui/icons';
import { LumeLogo } from '@/components/lume-logo';
import { useLumeState } from '@/components/lume/workspace-context';
import { Avatar } from '@/components/profile/avatar';
import { InstallHelp, useInstallApp } from '@/components/pwa-provider';
import { useThemeToggle } from '@/components/theme-provider';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Hint } from '@/components/ui/tooltip';
import { PLAN_NAME } from '@/lib/billing/plan-copy';
import { isHomeHref, type PanelMode } from '@/lib/lume-workspace';
import { adminNavigation, lumeProfilePages, profileNavigation, tutorialNavigation } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import type { Person } from './account-menu';
import { ModeSwitcher } from './mode-switcher';
import type { ShellAccess } from './modules';
import { useNewRequest } from './office-sidebar';
import { useShell, type LumeActivity } from './shell-context';

const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);
const noSubscription = () => () => {};
function useShortcut(key: string) {
  return useSyncExternalStore(noSubscription, () => `${isMac() ? '⌘' : 'Ctrl'} ${key}`, () => `Ctrl ${key}`);
}

type NavigationApi = {
  canGoBack: boolean;
  canGoForward: boolean;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
};
const navigationApi = () => (typeof window === 'undefined' ? undefined : (window as unknown as { navigation?: NavigationApi }).navigation);
function subscribeHistory(listener: () => void) {
  const api = navigationApi();
  api?.addEventListener('currententrychange', listener);
  window.addEventListener('popstate', listener);
  return () => {
    api?.removeEventListener('currententrychange', listener);
    window.removeEventListener('popstate', listener);
  };
}
function useHistoryButtons() {
  const state = useSyncExternalStore(
    subscribeHistory,
    () => {
      const api = navigationApi();
      return api ? `${api.canGoBack ? 1 : 0}${api.canGoForward ? 1 : 0}` : '11';
    },
    () => '11',
  );
  return { back: state[0] === '1', forward: state[1] === '1' };
}

const hudPill =
  'horizon-hud-pill relative inline-flex h-8 shrink-0 items-center justify-center rounded-full border border-border/80 bg-[var(--chrome-bg)] text-muted-foreground backdrop-blur-md outline-none transition-colors duration-150 ease-(--ease) hover:border-border-strong hover:bg-[var(--chrome-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40';

const historyButton =
  'grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35';

function TopbarAccountMenu({
  person,
  officeName,
  platformAdmin,
  pending,
  onFeedback,
  onLogout,
}: {
  person: Person;
  officeName: string;
  platformAdmin: boolean;
  pending: boolean;
  onFeedback(opener: HTMLElement): void;
  onLogout(): void;
}) {
  const shell = useShell();
  const { installed, install } = useInstallApp();
  const [help, setHelp] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const settingsKey = useShortcut(',');

  const open = (href: string, label: string) => {
    shell?.open(href, label);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            ref={trigger}
            type="button"
            data-tutorial="account"
            aria-label={`Conta de ${person.name}`}
            className="horizon-hud-pill relative grid size-8 shrink-0 place-items-center rounded-full border border-border/80 bg-[var(--chrome-bg)] p-0.5 backdrop-blur-md outline-none transition-colors duration-150 ease-(--ease) hover:border-border-strong hover:bg-[var(--chrome-hover)] focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:border-border-strong data-[state=open]:bg-[var(--chrome-hover)]"
          >
            <Avatar name={person.name} src={person.avatarUrl} className="size-[26px] text-[11px] font-medium" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="w-64 p-1.5">
          <div className="px-2.5 py-2">
            <p className="truncate text-[13.5px] font-medium text-foreground">{person.name}</p>
            <p className="truncate text-xs text-muted-foreground">{officeName}</p>
            <div className="mt-1 flex items-center gap-1.5">
              {person.email && <span className="min-w-0 flex-1 truncate text-[11px] text-subtle-foreground">{person.email}</span>}
              <span className="shrink-0 rounded-full border border-border bg-muted/70 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                {PLAN_NAME}
              </span>
            </div>
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => open(profileNavigation.href, profileNavigation.label)}>
            <UserCircleIcon aria-hidden="true" />
            <span className="flex-1 truncate">{profileNavigation.label}</span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => open(lumeProfilePages.settings.href, lumeProfilePages.settings.label)}>
            <SlidersHorizontalIcon aria-hidden="true" />
            <span className="flex-1 truncate">Preferências da Justisia</span>
            <kbd aria-hidden="true" className="font-sans text-[11px] text-muted-foreground">{settingsKey}</kbd>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => open(lumeProfilePages.memory.href, lumeProfilePages.memory.label)}>
            <LightbulbIcon aria-hidden="true" />
            <span className="flex-1 truncate">{lumeProfilePages.memory.label}</span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => open('/app/integrations', 'Integrações')}>
            <PlugIcon aria-hidden="true" />
            <span className="flex-1 truncate">Integrações</span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => open('/app/billing', 'Plano')}>
            <CreditCardIcon aria-hidden="true" />
            <span className="flex-1 truncate">Plano</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => open(tutorialNavigation.href, tutorialNavigation.label)}>
            <QuestionIcon aria-hidden="true" />
            <span className="flex-1 truncate">Tutoriais</span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onFeedback(trigger.current!)}>
            <BugIcon aria-hidden="true" />
            <span className="flex-1 truncate">Enviar feedback</span>
          </DropdownMenuItem>
          {!installed && (
            <DropdownMenuItem onSelect={() => { void install().then(setHelp); }}>
              <DownloadSimpleIcon aria-hidden="true" />
              <span className="flex-1 truncate">Instalar o app</span>
            </DropdownMenuItem>
          )}
          {platformAdmin && (
            <DropdownMenuItem onSelect={() => open(adminNavigation.href, adminNavigation.label)}>
              <ShieldIcon aria-hidden="true" />
              <span className="flex-1 truncate">{adminNavigation.label}</span>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <Hint label="Encerra a sessão em todos os dispositivos." side="left">
            <DropdownMenuItem disabled={pending} onSelect={onLogout}>
              <SignOutIcon aria-hidden="true" />
              <span className="flex-1 truncate">{pending ? 'Saindo…' : 'Sair'}</span>
            </DropdownMenuItem>
          </Hint>
        </DropdownMenuContent>
      </DropdownMenu>
      <InstallHelp open={help} onOpenChange={setHelp} onCloseFocus={() => trigger.current?.focus()} />
    </>
  );
}

export type OfficeTopbarProps = {
  access: ShellAccess;
  person: Person;
  officeName: string;
  pending: boolean;
  panelMode: PanelMode;
  activity: LumeActivity;
  unread: number;
  isOverlayHero?: boolean;
  onSearch(): void;
  onNotifications(opener: HTMLElement): void;
  onToggleSig(): void;
  onFeedback(opener: HTMLElement): void;
  onLogout(): void;
  sigRef?: Ref<HTMLButtonElement>;
};

export function OfficeTopbar({
  access,
  person,
  officeName,
  pending,
  panelMode,
  activity,
  unread,
  isOverlayHero = false,
  onSearch,
  onNotifications,
  onToggleSig,
  onFeedback,
  onLogout,
  sigRef,
}: OfficeTopbarProps) {
  const { href } = useLumeState();
  const newRequest = useNewRequest();
  const history = useHistoryButtons();
  const theme = useThemeToggle();
  const searchKey = useShortcut('K');
  const sigKey = useShortcut('J');

  const open = panelMode !== 'collapsed';
  const onHome = panelMode === 'collapsed' && isHomeHref(href);
  const bellLabel = unread > 0 ? `Notificações, ${unread} não ${unread === 1 ? 'lida' : 'lidas'}` : 'Notificações';
  const working =
    activity.state === 'working'
      ? ', a Justisia está trabalhando'
      : activity.state === 'attention'
        ? ', precisa de você'
        : '';

  return (
    <header
      aria-label="Barra superior da Justisia"
      className={cn(
        'hidden h-12 flex-none items-center justify-between gap-3 px-3.5 md:flex',
        isOverlayHero
          ? 'pointer-events-none absolute inset-x-0 top-0 z-30 bg-transparent'
          : 'relative z-20 border-b border-border/70 bg-background/85 backdrop-blur-md',
      )}
    >
      {/* Left HUD cluster: Mode switcher + contextual history & quick new request */}
      <div className="pointer-events-auto flex min-w-0 shrink-0 items-center gap-1.5">
        <ModeSwitcher
          access={access}
          panelMode={panelMode}
          activity={activity}
          attentionCount={unread}
        />

        {!onHome && (
          <div
            role="group"
            aria-label="Histórico de navegação"
            className="horizon-hud-pill inline-flex h-8 shrink-0 items-center rounded-full border border-border/80 bg-[var(--chrome-bg)] p-0.5 backdrop-blur-md"
          >
            <Hint label="Voltar" side="bottom">
              <button
                type="button"
                aria-label="Voltar"
                disabled={!history.back}
                onClick={() => window.history.back()}
                className={historyButton}
              >
                <CaretLeftIcon className="size-3.5" aria-hidden="true" />
              </button>
            </Hint>
            <Hint label="Avançar" side="bottom">
              <button
                type="button"
                aria-label="Avançar"
                disabled={!history.forward}
                onClick={() => window.history.forward()}
                className={historyButton}
              >
                <CaretRightIcon className="size-3.5" aria-hidden="true" />
              </button>
            </Hint>
          </div>
        )}

        <Hint label="Novo pedido para a Justisia" side="bottom">
          <button
            type="button"
            aria-label="Novo pedido"
            onClick={() => newRequest()}
            className={cn(hudPill, 'size-8')}
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
          </button>
        </Hint>
      </div>

      {/* Right HUD cluster: Search ⌘K, Justisia toggle, Notifications, Theme, Account */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onSearch}
          aria-keyshortcuts="Control+K Meta+K"
          aria-label="Buscar casos, prazos ou perguntar à Justisia"
          className={cn(hudPill, 'gap-2 pr-2 pl-3 text-[12.5px] font-medium')}
        >
          <MagnifyingGlassIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Buscar</span>
          <kbd
            aria-hidden="true"
            className="rounded-md border border-border/70 bg-background/45 px-1.5 py-0.5 font-sans text-[10.5px] leading-none text-muted-foreground"
          >
            {searchKey}
          </kbd>
        </button>

        <Hint label={open ? `Ocultar a Justisia (${sigKey})` : `Abrir a Justisia (${sigKey})`} side="bottom" align="end">
          <button
            ref={sigRef}
            type="button"
            aria-pressed={open}
            aria-expanded={open}
            aria-controls="lume-panel"
            aria-keyshortcuts="Control+J Meta+J"
            aria-label={open ? 'Ocultar a Justisia' : `Abrir a Justisia${working}`}
            onClick={onToggleSig}
            className={cn(
              hudPill,
              'gap-1.5 px-2.5',
              open ? 'border-border-strong text-foreground' : 'text-foreground/80 hover:text-foreground',
            )}
          >
            <LumeLogo className="h-[16px]" />
            {activity.state !== 'idle' && (
              <span
                aria-hidden="true"
                className={cn(
                  'size-1.5 rounded-full',
                  activity.state === 'attention' ? 'bg-warning' : 'bg-brand',
                )}
              />
            )}
          </button>
        </Hint>

        <Hint label="Notificações: atribuições, lembretes e alertas do escritório." side="bottom" align="end">
          <button
            type="button"
            aria-label={bellLabel}
            onClick={(event) => onNotifications(event.currentTarget)}
            className={cn(hudPill, unread > 0 ? 'gap-1.5 px-2.5 text-foreground' : 'size-8')}
          >
            <BellIcon className="size-3.5 shrink-0" aria-hidden="true" />
            {unread > 0 && (
              <span
                aria-hidden="true"
                className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-warning/15 px-1.5 font-mono text-[11px] font-semibold tabular-nums leading-none text-warning-ink"
              >
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </button>
        </Hint>

        <Hint label={theme.dark ? 'Usar tema claro' : 'Usar tema escuro'} side="bottom" align="end">
          <button
            type="button"
            aria-label={theme.label}
            disabled={!theme.mounted}
            onClick={theme.toggle}
            className={cn(hudPill, 'size-8')}
          >
            {theme.dark ? (
              <SunIcon className="size-3.5" aria-hidden="true" />
            ) : (
              <MoonIcon className="size-3.5" aria-hidden="true" />
            )}
          </button>
        </Hint>

        <TopbarAccountMenu
          person={person}
          officeName={officeName}
          platformAdmin={access.platformAdmin}
          pending={pending}
          onFeedback={onFeedback}
          onLogout={onLogout}
        />
      </div>
    </header>
  );
}
