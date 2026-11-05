'use client';

import { useId, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode, type Ref } from 'react';
import {
  BellIcon, BugIcon, CaretDownIcon, ChatCircleIcon, CaretLeftIcon, CaretRightIcon, CaretUpDownIcon, CreditCardIcon, DownloadSimpleIcon,
  FilesIcon, FileTextIcon, FlaskIcon, LightbulbIcon, LockIcon, MagnifyingGlassIcon, MoonIcon, NotePencilIcon, PencilSimpleIcon, PlugIcon,
  QuestionIcon, ShieldIcon, SidebarSimpleIcon, SignOutIcon, SlidersHorizontalIcon, SunIcon, TrashIcon, UserCircleIcon,
} from '@/components/ui/icons';
import { LumeLogo } from '@/components/lume-logo';
import { Avatar } from '@/components/profile/avatar';
import { BetaLabel } from '@/components/ads/beta-label';
import { useLockedModules } from '@/components/module-access';
import { useTutorial } from '@/components/onboarding-tour';
import { InstallHelp, useInstallApp } from '@/components/pwa-provider';
import { useThemeToggle } from '@/components/theme-provider';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Hint } from '@/components/ui/tooltip';
import { useStoredLayout } from '@/components/ui/resize-handle';
import { useConversationBridge, useConversationList } from '@/components/lume/conversation-bridge';
import { RenameField, useInlineRename } from '@/components/lume-panel/rename-field';
import { useLumeState } from '@/components/lume/workspace-context';
import { PLAN_NAME } from '@/lib/billing/plan-copy';
import { adminNavigation, lumeProfilePages, profileNavigation } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import type { Person } from './account-menu';
import { opensInCanvas, type ShellAccess } from './modules';
import { activeSidebarLink, experimentalModules, HOME_HREF as HOME, recentConversations, sectionOf, sidebarLinks } from './sidebar-items';
import { requestNewRequest } from '@/components/inicio/new-request';
import { useShell, type LumeActivity, type PanelState } from './shell-context';

export const SIDEBAR_ID = 'office-sidebar';

/** The person's choice to hide the sidebar, kept in this browser. */
export function useSidebarCollapsed() {
  const [stored, store] = useStoredLayout('sidebar-collapsed');
  return [stored === '1', (collapsed: boolean) => store(collapsed ? '1' : null)] as const;
}

const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);
const noSubscription = () => () => {};

/** A shortcut as the platform names its key: `Ctrl K`, or `⌘ K` on a Mac. */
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
/**
 * Whether the browser can go back or forward. The Navigation API knows; a browser without it leaves
 * both buttons on, and a press with nowhere to go does nothing.
 */
function useHistoryButtons() {
  const state = useSyncExternalStore(subscribeHistory, () => {
    const api = navigationApi();
    return api ? `${api.canGoBack ? 1 : 0}${api.canGoForward ? 1 : 0}` : '11';
  }, () => '11');
  return { back: state[0] === '1', forward: state[1] === '1' };
}

/** The 32px icon buttons of the header row. */
const headerButton = 'relative grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40';

/** A 36px row: a 16px icon and the label in 13.5px (44px and 15px in the phone's sheet). The place on screen takes the muted fill. */
const rowClass = (active = false) => cn(
  'group/row flex h-9 w-full min-w-0 items-center gap-2.5 rounded-md px-2.5 text-left text-[13.5px] outline-none max-md:h-11 max-md:text-[15px] transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring',
  active ? 'bg-selected font-medium text-foreground' : 'text-foreground/85 hover:bg-accent hover:text-foreground',
);
const rowIcon = 'size-4 shrink-0 text-muted-foreground';
/** A 40px icon button of the collapsed sidebar; the place on screen takes the muted fill. */
const railButton = (active = false) => cn(
  'relative grid size-10 shrink-0 place-items-center rounded-lg outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring',
  active ? 'bg-selected text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
);

function SidebarLinkRow({ href, icon: Icon, label, active, onOpen, children }: { href: string; icon: typeof FileTextIcon; label: string; active: boolean; onOpen(href: string, label: string): void; children?: ReactNode }) {
  return (
    <a href={href} aria-current={active ? 'page' : undefined} className={rowClass(active)}
      onClick={(event: MouseEvent) => { if (!opensInCanvas(event)) return; event.preventDefault(); onOpen(href, label); }}>
      <Icon className={rowIcon} aria-hidden="true" />
      <span className="min-w-0 truncate">{label}</span>
      {children}
    </a>
  );
}

function ExperimentalMenu({ access, here, sheet, compact = false, onOpen }: { access: ShellAccess; here: string; sheet: boolean; compact?: boolean; onOpen(href: string, label: string): void }) {
  const locked = useLockedModules();
  const modules = experimentalModules({ ...access, locked });
  const active = modules.some((item) => item.slug === here);
  const listId = useId();
  // In the phone's sheet a menu to the side has no room: the modules unfold under the row instead.
  const [unfolded, setUnfolded] = useState(active);
  if (!modules.length) return null;
  if (sheet) return (
    <>
      <button type="button" aria-expanded={unfolded} aria-controls={listId} onClick={() => setUnfolded(!unfolded)} className={rowClass(active && !unfolded)}>
        <FlaskIcon className={rowIcon} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">Experimental</span>
        <CaretDownIcon className={cn('size-3.5 shrink-0 text-muted-foreground', !unfolded && '-rotate-90')} aria-hidden="true" />
      </button>
      <div id={listId} hidden={!unfolded} className="pl-4">
        <p className="px-2.5 pt-1 pb-1.5 text-xs text-muted-foreground">Em teste. Podem mudar ou sair.</p>
        <ul className="flex flex-col gap-px">
          {modules.map(({ slug, href, label, icon, locked: closed }) => (
            <li key={slug}>
              <SidebarLinkRow href={href} icon={icon} label={label} active={slug === here} onOpen={onOpen}>
                <span className="ml-auto flex shrink-0 items-center">
                  {closed ? <><LockIcon className="size-3.5 text-muted-foreground" aria-hidden="true" /><span className="sr-only">, não contratado</span></> : <BetaLabel />}
                </span>
              </SidebarLinkRow>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
  return (
    <DropdownMenu>
      {compact ? (
        <Hint label="Experimental" side="right">
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Experimental" className={cn(railButton(active), 'data-[state=open]:bg-selected')}>
              <FlaskIcon className="size-[18px]" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
        </Hint>
      ) : (
        <DropdownMenuTrigger asChild>
          <button type="button" className={cn(rowClass(active), 'data-[state=open]:bg-selected')}>
            <FlaskIcon className={rowIcon} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">Experimental</span>
            <CaretRightIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent side="right" align="start" sideOffset={8} className="w-64">
        <DropdownMenuLabel>Em teste. Podem mudar ou sair.</DropdownMenuLabel>
        {modules.map(({ slug, href, label, icon: Icon, locked: closed }) => (
          <DropdownMenuItem key={slug} asChild>
            <a href={href} aria-current={slug === here ? 'page' : undefined} className={cn(slug === here && 'bg-selected font-medium')}
              onClick={(event) => { if (!opensInCanvas(event)) return; event.preventDefault(); onOpen(href, label); }}>
              <Icon aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {closed ? <><LockIcon aria-hidden="true" /><span className="sr-only">, não contratado</span></> : <BetaLabel />}
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A row's 28px action (44px on a phone) in Recentes. */
const recentAction = 'grid size-7 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:size-11';

/**
 * The latest conversations. Each is a link to its address, so it also opens in another tab; the one on
 * screen is marked while the conversation shows. The pencil renames a conversation in place, the bin
 * asks the chat to delete it.
 */
function Recents({ chatOpen, onSelected }: { chatOpen: boolean; onSelected(): void }) {
  const bridge = useConversationBridge();
  const { conversations, selectedId, loading } = useConversationList();
  const rename = useInlineRename((conversationId, title) => bridge?.rename(conversationId, title));
  const [stored, store] = useStoredLayout('sidebar-recents');
  const open = stored !== '0';
  const recent = recentConversations(conversations);
  // The rail and the phone's sheet can both be in the page, so the ids are their own.
  const id = useId();
  return (
    <section aria-labelledby={`${id}-title`} className="flex min-h-0 flex-col">
      <button type="button" id={`${id}-title`} aria-expanded={open} aria-controls={`${id}-list`} onClick={() => store(open ? '0' : null)}
        className="flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        Recentes
        <CaretDownIcon className={cn('size-3 shrink-0', !open && '-rotate-90')} aria-hidden="true" />
      </button>
      <div id={`${id}-list`} hidden={!open} className="flex flex-col gap-px">
        {loading && !recent.length && <p role="status" className="px-2.5 py-1.5 text-[13px] text-muted-foreground">Carregando conversas…</p>}
        {!loading && !recent.length && <p className="px-2.5 py-1.5 text-[13px] text-muted-foreground">Nenhuma conversa ainda.</p>}
        <ul className="flex flex-col gap-px">
          {recent.map((conversation) => {
            const current = chatOpen && conversation.id === selectedId;
            const title = conversation.title || 'Nova conversa';
            if (rename.editing === conversation.id) return (
              <li key={conversation.id} className="flex h-9 items-center max-md:h-11">
                <RenameField title={title} className="h-9 text-[13.5px] max-md:h-11" onDone={(next, refocus) => rename.finish(conversation.id, title, next, refocus)} />
              </li>
            );
            return (
              <li key={conversation.id} className="group/recent relative">
                <a ref={rename.rowRef(conversation.id)} href={`${HOME}?conversationId=${encodeURIComponent(conversation.id)}`} aria-current={current ? 'page' : undefined} className={cn(rowClass(current), conversation.hasDocument ? 'pr-24' : 'pr-16 max-md:pr-24')}
                  onClick={(event: MouseEvent) => { if (!opensInCanvas(event)) return; event.preventDefault(); bridge?.select(conversation.id); onSelected(); }}>
                  <span className="min-w-0 flex-1 truncate font-normal">{title}</span>
                  {conversation.hasDocument && <><FileTextIcon className="size-3.5 shrink-0 text-muted-foreground group-hover/recent:hidden group-focus-within/recent:hidden" aria-hidden="true" /><span className="sr-only">, gerou documento</span></>}
                </a>
                {/* Shown on hover or focus on a computer, always on a phone; the chat asks before deleting. A
                    conversation that produced documents opens with "Arquivos desta conversa" from its first button. */}
                <span className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center opacity-0 transition-opacity duration-150 ease-(--ease) group-focus-within/recent:opacity-100 group-hover/recent:opacity-100 max-md:opacity-100">
                  {conversation.hasDocument && (
                    <button type="button" onClick={() => { bridge?.showFiles(conversation.id); onSelected(); }} aria-label={`Arquivos de ${title}`} className={cn(recentAction, 'max-md:hidden')}>
                      <FilesIcon className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button type="button" onClick={() => rename.start(conversation.id)} aria-label={`Renomear ${title}`} className={recentAction}>
                    <PencilSimpleIcon className="size-3.5" aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => bridge?.remove(conversation.id)} aria-label={`Excluir ${title}`} className={recentAction}>
                    <TrashIcon className="size-3.5" aria-hidden="true" />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
        {recent.length > 0 && (
          <button type="button" onClick={() => { bridge?.showHistory(); onSelected(); }} className={cn(rowClass(), 'text-muted-foreground')}>Ver todas</button>
        )}
      </div>
    </section>
  );
}

function UserMenu({ person, platformAdmin, pending, compact = false, onFeedback, onLogout, onOpen, onDone }: {
  person: Person; platformAdmin: boolean; pending: boolean; compact?: boolean; onFeedback(opener: HTMLElement): void; onLogout(): void; onOpen(href: string, label: string): void;
  /** Closes the phone's sheet before a panel of the shell opens over it. */
  onDone(): void;
}) {
  const theme = useThemeToggle();
  const openTutorial = useTutorial();
  const { installed, install } = useInstallApp();
  const [help, setHelp] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const settingsKey = useShortcut(',');
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {compact ? (
            <button ref={trigger} type="button" data-tutorial="account" aria-label={`Conta de ${person.name}`}
              className="grid size-10 place-items-center rounded-full outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent">
              <Avatar name={person.name} src={person.avatarUrl} className="size-8 text-xs font-medium" />
            </button>
          ) : (
            <button ref={trigger} type="button" data-tutorial="account" aria-label={`Conta de ${person.name}`}
              className="flex h-12 w-full min-w-0 items-center gap-2.5 rounded-md px-2 text-left outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent">
              <Avatar name={person.name} src={person.avatarUrl} className="size-8 text-xs font-medium" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13.5px] font-medium">{person.name}</span>
                <span className="truncate text-xs text-muted-foreground">{PLAN_NAME}</span>
              </span>
              <CaretUpDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent side={compact ? 'right' : 'top'} align={compact ? 'end' : 'start'} sideOffset={6} className={compact ? 'w-64' : 'w-[var(--radix-dropdown-menu-trigger-width)] min-w-60'}>
          {person.email && <DropdownMenuLabel className="truncate">{person.email}</DropdownMenuLabel>}
          <DropdownMenuItem onSelect={() => onOpen(profileNavigation.href, profileNavigation.label)}><UserCircleIcon aria-hidden="true" />{profileNavigation.label}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onOpen(lumeProfilePages.settings.href, lumeProfilePages.settings.label)}>
            <SlidersHorizontalIcon aria-hidden="true" /><span className="flex-1">{lumeProfilePages.settings.label}</span>
            <kbd aria-hidden="true" className="font-sans text-[11px] text-muted-foreground">{settingsKey}</kbd>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onOpen(lumeProfilePages.memory.href, lumeProfilePages.memory.label)}><LightbulbIcon aria-hidden="true" />{lumeProfilePages.memory.label}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onOpen('/app/integrations', 'Integrações')}><PlugIcon aria-hidden="true" />Integrações</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onOpen('/app/billing', 'Plano')}><CreditCardIcon aria-hidden="true" />Plano e uso</DropdownMenuItem>
          <DropdownMenuItem disabled={!theme.mounted} onSelect={(event) => { event.preventDefault(); theme.toggle(); }}>
            {theme.dark ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}{theme.label}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onFeedback(trigger.current!)}><BugIcon aria-hidden="true" />Enviar feedback</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => { onDone(); openTutorial(); }}><QuestionIcon aria-hidden="true" />Tutorial</DropdownMenuItem>
          {!installed && <DropdownMenuItem onSelect={() => { void install().then(setHelp); }}><DownloadSimpleIcon aria-hidden="true" />Instalar o app</DropdownMenuItem>}
          {platformAdmin && <DropdownMenuItem onSelect={() => onOpen(adminNavigation.href, adminNavigation.label)}><ShieldIcon aria-hidden="true" />{adminNavigation.label}</DropdownMenuItem>}
          <DropdownMenuSeparator />
          <Hint label="Encerra a sessão em todos os dispositivos." side="right">
            <DropdownMenuItem disabled={pending} onSelect={onLogout}><SignOutIcon aria-hidden="true" />{pending ? 'Saindo…' : 'Sair'}</DropdownMenuItem>
          </Hint>
        </DropdownMenuContent>
      </DropdownMenu>
      <InstallHelp open={help} onOpenChange={setHelp} onCloseFocus={() => trigger.current?.focus()} />
    </>
  );
}

type SidebarCommon = {
  access: ShellAccess;
  person: Person;
  pending: boolean;
  panel: PanelState;
  onPanel(next: PanelState): void;
  onSearch(): void;
  onFeedback(opener: HTMLElement): void;
  onLogout(): void;
};

type RailProps = SidebarCommon & {
  variant?: 'rail';
  unread: number;
  activity: LumeActivity;
  onCollapse(): void;
  onNotifications(opener: HTMLElement): void;
  /** Hidden by the person; the shell then shows a button to bring it back. */
  collapsed: boolean;
  /** The Lume's button, which the panel folds into. */
  toggleRef: Ref<HTMLButtonElement>;
  /** The collapse button, which takes the focus back when the sidebar returns. */
  collapseRef: Ref<HTMLButtonElement>;
  /** Collapsed, the button that brings the full sidebar back; it takes the focus on collapsing. */
  expandRef: Ref<HTMLButtonElement>;
  onExpand(): void;
};

type SheetProps = SidebarCommon & {
  /** The phone's menu: the same sidebar in a sheet, without the panel, history and bell buttons (the top bar has the bell). */
  variant: 'sheet';
  /** Closes the sheet once the person picks something. */
  onDone(): void;
};

export type OfficeSidebarProps = RailProps | SheetProps;

/**
 * "Novo pedido": Início with a clean, focused composer; the conversation starts only when the person
 * sends. Already on Início behind the conversation, the conversation folds away first.
 */
export function useNewRequest() {
  const shell = useShell();
  const { href } = useLumeState();
  return (draft = '') => {
    if (sectionOf(href) !== 'command-center') { requestNewRequest(draft); shell?.open(HOME, 'Início'); return; }
    if (!shell || shell.panel === 'collapsed') { requestNewRequest(draft); return; }
    shell.setPanel('collapsed');
    // After the fold has focused the canvas, so the composer takes the focus last.
    requestAnimationFrame(() => requestNewRequest(draft));
  };
}

/**
 * The computer's left sidebar: the logo, which leads to Início, the panel's button, the way back and
 * forward and the bell; then a new request (Início with a fresh composer), search and the office's
 * places; the modules in test; the recent conversations; and the person's menu at the foot. On a phone
 * the same list fills the menu's sheet (`variant="sheet"`), with the logo alone in its header.
 */
export function OfficeSidebar(props: OfficeSidebarProps) {
  const { access, person, pending, panel, onPanel, onSearch, onFeedback, onLogout } = props;
  const sheet = props.variant === 'sheet';
  const shell = useShell();
  const { href } = useLumeState();
  const active = activeSidebarLink(href);
  const here = sectionOf(href);
  const newRequest = useNewRequest();
  const searchKey = useShortcut('K');
  const open = panel !== 'collapsed';
  const done = () => { if (props.variant === 'sheet') props.onDone(); };
  const go = (target: string, label: string) => { done(); shell?.open(target, label); };
  const showPanel = () => { done(); if (!open) onPanel('open'); };

  if (props.variant !== 'sheet' && props.collapsed) return <CollapsedRail {...props} open={open} here={here} active={active} go={go} newRequest={newRequest} />;

  return (
    <aside id={sheet ? undefined : SIDEBAR_ID} aria-label="Barra lateral"
      className={cn('lume-sidebar h-full flex-col bg-canvas', sheet ? 'flex w-full min-w-0' : 'hidden w-[272px] flex-none border-r border-border md:flex')}>
      <div className={cn('flex flex-none items-center gap-1 pr-1.5 pl-2', sheet ? 'h-14' : 'h-[52px]')}>
        <a href={HOME} aria-label="Tensor Jud, Início" aria-current={here === 'command-center' ? 'page' : undefined}
          onClick={(event: MouseEvent) => { if (!opensInCanvas(event)) return; event.preventDefault(); go(HOME, 'Início'); }}
          className={cn('flex shrink-0 items-center gap-1.5 rounded-full pr-1.5 pl-1 text-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring', sheet ? 'h-11' : 'h-8')}>
          <LumeLogo className="h-[20px]" />
          <span className="text-[15px] font-medium">Tensor Jud</span>
        </a>
        <span className="flex-1" />
        {props.variant !== 'sheet' && <RailButtons {...props} open={open} />}
      </div>
      <nav aria-label="Navegação" data-tutorial="navigation" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pt-1 pb-2 [scrollbar-width:thin]">
        <ul className="flex flex-col gap-px">
          <li>
            <button type="button" className={rowClass()} onClick={() => { done(); newRequest(); }}>
              <NotePencilIcon className={rowIcon} aria-hidden="true" />Novo pedido
            </button>
          </li>
          <li>
            <button type="button" aria-keyshortcuts={sheet ? undefined : 'Control+K Meta+K'} className={rowClass()} onClick={() => { done(); onSearch(); }}>
              <MagnifyingGlassIcon className={rowIcon} aria-hidden="true" />
              <span className="flex-1">Procurar</span>
              {!sheet && <kbd aria-hidden="true" className="rounded-sm bg-muted px-1.5 font-sans text-[11px] leading-[18px] text-muted-foreground opacity-0 transition-opacity duration-150 group-hover/row:opacity-100 group-focus-visible/row:opacity-100">{searchKey}</kbd>}
            </button>
          </li>
          {sidebarLinks.map((link) => (
            <li key={link.id}><SidebarLinkRow href={link.href} icon={link.icon} label={link.label} active={active === link.id} onOpen={go} /></li>
          ))}
          <li><ExperimentalMenu access={access} here={here} sheet={sheet} onOpen={go} /></li>
        </ul>
        <Recents chatOpen={open} onSelected={showPanel} />
      </nav>
      <div className="flex-none px-2 pb-2">
        <UserMenu person={person} platformAdmin={access.platformAdmin} pending={pending} onFeedback={onFeedback} onLogout={onLogout} onOpen={go} onDone={done} />
      </div>
    </aside>
  );
}

/** The rail's header buttons: the panel, hiding the sidebar, back and forward, and the bell. */
function RailButtons({ unread, activity, open, onPanel, onCollapse, onNotifications, toggleRef, collapseRef }: RailProps & { open: boolean }) {
  const history = useHistoryButtons();
  const bellLabel = unread > 0 ? `Notificações, ${unread} não ${unread === 1 ? 'lida' : 'lidas'}` : 'Notificações';
  const working = activity.state === 'working' ? ', o Jud está trabalhando' : activity.state === 'attention' ? ', precisa de você' : '';
  return (
    // Five 32px buttons share the row with the logo, so they sit edge to edge.
    <div className="flex shrink-0 items-center">
      <Hint label={open ? 'Recolhe a conversa e mostra a tela por trás. Atalho: Ctrl J.' : 'Mostra a conversa com o Jud. Atalho: Ctrl J.'} side="bottom">
        <button ref={toggleRef} type="button" aria-label={open ? 'Recolher a conversa' : `Abrir a conversa${working}`} aria-keyshortcuts="Control+J" aria-expanded={open} aria-controls="lume-panel"
          onClick={() => onPanel(open ? 'collapsed' : 'open')} className={headerButton}>
          <ChatCircleIcon className="size-4" aria-hidden="true" />
          {!open && activity.state !== 'idle' && <span aria-hidden="true" className="absolute top-[7px] right-2 size-1.5 rounded-full bg-brand" />}
        </button>
      </Hint>
      <Hint label="Esconde a barra lateral." side="bottom">
        <button ref={collapseRef} type="button" aria-label="Recolher a barra lateral" aria-expanded="true" aria-controls={SIDEBAR_ID} onClick={onCollapse} className={headerButton}>
          <SidebarSimpleIcon className="size-4" aria-hidden="true" />
        </button>
      </Hint>
      <button type="button" aria-label="Voltar" disabled={!history.back} onClick={() => window.history.back()} className={headerButton}>
        <CaretLeftIcon className="size-4" aria-hidden="true" />
      </button>
      <button type="button" aria-label="Avançar" disabled={!history.forward} onClick={() => window.history.forward()} className={headerButton}>
        <CaretRightIcon className="size-4" aria-hidden="true" />
      </button>
      <Hint label="Notificações: atribuições, lembretes e alertas do escritório." side="bottom" align="end">
        <button type="button" aria-label={bellLabel} onClick={(event) => onNotifications(event.currentTarget)} className={headerButton}>
          <BellIcon className="size-4" aria-hidden="true" />
          {unread > 0 && <span aria-hidden="true" className="absolute top-[7px] right-2 size-1.5 rounded-full bg-brand" />}
        </button>
      </Hint>
    </div>
  );
}

/**
 * The sidebar hidden by the person: a 60px rail that keeps the logo (Início) and every place as an icon
 * with its name on hover, the way to bring the full sidebar back, and at the foot the conversation, the
 * bell and the person's menu. Recentes and back and forward wait for the full sidebar.
 */
function CollapsedRail(props: RailProps & { open: boolean; here: string; active: string | null; go(href: string, label: string): void; newRequest(): void }) {
  const { access, person, pending, unread, activity, open, here, active, go, newRequest, onPanel, onSearch, onFeedback, onLogout, onNotifications, onExpand, toggleRef, expandRef } = props;
  const searchKey = useShortcut('K');
  const bellLabel = unread > 0 ? `Notificações, ${unread} não ${unread === 1 ? 'lida' : 'lidas'}` : 'Notificações';
  const working = activity.state === 'working' ? ', o Jud está trabalhando' : activity.state === 'attention' ? ', precisa de você' : '';
  return (
    <aside id={SIDEBAR_ID} aria-label="Barra lateral" className="lume-sidebar hidden h-full w-[60px] flex-none flex-col items-center border-r border-border bg-canvas md:flex">
      <div className="flex flex-none flex-col items-center gap-1 pt-2.5">
        <Hint label="Início" side="right">
          <a href={HOME} aria-label="Tensor Jud, Início" aria-current={here === 'command-center' ? 'page' : undefined}
            onClick={(event: MouseEvent) => { if (!opensInCanvas(event)) return; event.preventDefault(); go(HOME, 'Início'); }}
            className="grid size-10 place-items-center rounded-lg text-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
            <LumeLogo className="h-[22px]" />
          </a>
        </Hint>
        <Hint label="Mostra a barra lateral, com as conversas recentes." side="right">
          <button ref={expandRef} type="button" aria-label="Mostrar a barra lateral" aria-expanded="false" aria-controls={SIDEBAR_ID} onClick={onExpand} className={railButton()}>
            <SidebarSimpleIcon className="size-[18px]" aria-hidden="true" />
          </button>
        </Hint>
      </div>
      <nav aria-label="Navegação" data-tutorial="navigation" className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto pt-3 pb-2 [scrollbar-width:none]">
        <Hint label="Novo pedido" side="right">
          <button type="button" aria-label="Novo pedido" onClick={newRequest} className={railButton()}><NotePencilIcon className="size-[18px]" aria-hidden="true" /></button>
        </Hint>
        <Hint label={`Procurar (${searchKey})`} side="right">
          <button type="button" aria-label="Procurar" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch} className={railButton()}><MagnifyingGlassIcon className="size-[18px]" aria-hidden="true" /></button>
        </Hint>
        {sidebarLinks.map(({ id, href, label, icon: Icon }) => (
          <Hint key={id} label={label} side="right">
            <a href={href} aria-label={label} aria-current={active === id ? 'page' : undefined} className={railButton(active === id)}
              onClick={(event: MouseEvent) => { if (!opensInCanvas(event)) return; event.preventDefault(); go(href, label); }}>
              <Icon className="size-[18px]" aria-hidden="true" />
            </a>
          </Hint>
        ))}
        <ExperimentalMenu access={access} here={here} sheet={false} compact onOpen={go} />
      </nav>
      <div className="flex flex-none flex-col items-center gap-1 pb-2.5">
        <Hint label={open ? 'Recolhe a conversa. Atalho: Ctrl J.' : 'Mostra a conversa com o Jud. Atalho: Ctrl J.'} side="right">
          <button ref={toggleRef} type="button" aria-label={open ? 'Recolher a conversa' : `Abrir a conversa${working}`} aria-keyshortcuts="Control+J" aria-expanded={open} aria-controls="lume-panel"
            onClick={() => onPanel(open ? 'collapsed' : 'open')} className={railButton()}>
            <ChatCircleIcon className="size-[18px]" aria-hidden="true" />
            {!open && activity.state !== 'idle' && <span aria-hidden="true" className="absolute top-2 right-2 size-1.5 rounded-full bg-brand" />}
          </button>
        </Hint>
        <Hint label="Notificações" side="right">
          <button type="button" aria-label={bellLabel} onClick={(event) => onNotifications(event.currentTarget)} className={railButton()}>
            <BellIcon className="size-[18px]" aria-hidden="true" />
            {unread > 0 && <span aria-hidden="true" className="absolute top-2 right-2 size-1.5 rounded-full bg-brand" />}
          </button>
        </Hint>
        <UserMenu person={person} platformAdmin={access.platformAdmin} pending={pending} compact onFeedback={onFeedback} onLogout={onLogout} onOpen={go} onDone={() => {}} />
      </div>
    </aside>
  );
}
