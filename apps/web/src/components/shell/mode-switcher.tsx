'use client';

import { type MouseEvent } from 'react';
import {
  CaretDownIcon,
  ChatCircleIcon,
  CheckIcon,
  FileTextIcon,
  HouseIcon,
  LockIcon,
  PlusIcon,
  QuestionIcon,
  ShieldIcon,
  SlidersHorizontalIcon,
} from '@/components/ui/icons';
import { BetaLabel } from '@/components/ads/beta-label';
import { LumeLogo } from '@/components/lume-logo';
import { useConversationBridge, useConversationList } from '@/components/lume/conversation-bridge';
import { useLumeState } from '@/components/lume/workspace-context';
import { useLockedModules } from '@/components/module-access';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { isHomeHref, type PanelMode } from '@/lib/lume-workspace';
import { adminNavigation, lumeProfilePages, tutorialNavigation } from '@/lib/navigation';
import { useWorkspacePrefetch } from '@/lib/query/prefetch';
import { cn } from '@/lib/utils';
import { opensInCanvas, type ShellAccess } from './modules';
import { useNewRequest } from './office-sidebar';
import { placeOf } from './places';
import { useShell, type LumeActivity } from './shell-context';
import {
  activeSidebarLink,
  experimentalModules,
  HOME_HREF,
  recentConversations,
  sectionOf,
  sidebarLinks,
} from './sidebar-items';

export type ModeSwitcherProps = {
  access: ShellAccess;
  panelMode: PanelMode;
  activity: LumeActivity;
  attentionCount: number;
  className?: string;
};

const MAX_RECENT_IN_MENU = 5;

/**
 * Top-left floating Horizon HUD mode switcher (`[🏠 Início 3 ⌄]`).
 * Displays the active view or mode with a compact amber badge when there are pending alerts,
 * and opens a unified navigation menu for primary modes, office modules, experimental modules,
 * recent Justisia conversations, and workspace shortcuts.
 */
export function ModeSwitcher({ access, panelMode, activity, attentionCount, className }: ModeSwitcherProps) {
  const shell = useShell();
  const { href, resource } = useLumeState();
  const bridge = useConversationBridge();
  const { conversations, selectedId, loading } = useConversationList();
  const locked = useLockedModules();
  const prefetch = useWorkspacePrefetch();
  const newRequest = useNewRequest();

  const here = sectionOf(href);
  const activeLink = activeSidebarLink(href);
  const place = placeOf(href);
  const experimental = experimentalModules({ ...access, locked });
  const recent = recentConversations(conversations, MAX_RECENT_IN_MENU);

  const isFocusedChat = panelMode === 'focused';
  const isHomeActive = !isFocusedChat && isHomeHref(href);

  const CurrentIcon = place.icon;
  const currentLabel = isFocusedChat
    ? 'Justisia'
    : isHomeActive
      ? 'Início'
      : resource?.title && (resource.kind === 'case' || resource.kind === 'document')
        ? resource.title
        : place.title;

  const openHome = () => {
    if (panelMode !== 'collapsed') shell?.setPanel('collapsed');
    if (!isHomeHref(href)) shell?.open(HOME_HREF, 'Início');
  };

  const openFocusedChat = () => {
    shell?.setPanelMode('focused');
  };

  const openModule = (target: string, label: string) => {
    shell?.open(target, label);
  };

  const selectConversation = (id: string) => {
    bridge?.select(id);
    if (panelMode === 'collapsed') shell?.setPanel('open');
  };

  const showHistory = () => {
    bridge?.showHistory();
    if (panelMode === 'collapsed') shell?.setPanel('open');
  };

  const handleLinkClick = (event: MouseEvent, target: string, label: string) => {
    if (!opensInCanvas(event)) return;
    event.preventDefault();
    openModule(target, label);
  };

  const badgeLabel = attentionCount > 99 ? '99+' : String(attentionCount);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-tutorial="navigation"
          aria-label={`Alternar modo ou módulo, atual: ${currentLabel}${attentionCount > 0 ? `, ${attentionCount} ${attentionCount === 1 ? 'alerta' : 'alertas'}` : ''}`}
          className={cn(
            'horizon-hud-pill inline-flex h-8 max-w-[248px] items-center gap-2 rounded-full border border-border/80 bg-[var(--chrome-bg)] px-2.5 text-[13px] font-medium text-foreground backdrop-blur-md outline-none transition-colors duration-150 ease-(--ease) hover:border-border-strong hover:bg-[var(--chrome-hover)] focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:border-border-strong data-[state=open]:bg-[var(--chrome-hover)]',
            className,
          )}
        >
          {isFocusedChat ? (
            <LumeLogo className="h-[14px] text-foreground" />
          ) : (
            <CurrentIcon className="size-3.5 shrink-0 text-foreground/80" aria-hidden="true" />
          )}
          <span className="min-w-0 truncate">{currentLabel}</span>
          {attentionCount > 0 && (
            <span
              aria-hidden="true"
              className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-warning/15 px-1.5 font-mono text-[11px] font-semibold tabular-nums leading-none text-warning-ink"
            >
              {badgeLabel}
            </span>
          )}
          <CaretDownIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="start"
        sideOffset={8}
        className="max-h-[min(78dvh,640px)] w-[304px] overflow-y-auto p-1.5 [scrollbar-width:thin]"
      >
        <DropdownMenuLabel className="px-2.5 py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Modos principais
        </DropdownMenuLabel>

        <DropdownMenuItem
          onSelect={openHome}
          onMouseEnter={() => prefetch(HOME_HREF)}
          onFocus={() => prefetch(HOME_HREF)}
          className={cn(isHomeActive && 'bg-selected font-medium')}
        >
          <HouseIcon aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">Início</span>
          {isHomeActive && <CheckIcon className="ml-auto size-3.5 text-foreground" aria-hidden="true" />}
        </DropdownMenuItem>

        <DropdownMenuItem
          onSelect={openFocusedChat}
          className={cn(isFocusedChat && 'bg-selected font-medium')}
        >
          <span className="grid size-4 shrink-0 place-items-center">
            <LumeLogo className="h-[14px] text-muted-foreground" />
          </span>
          <span className="min-w-0 flex-1 truncate">Conversa com a Justisia</span>
          {activity.state !== 'idle' && (
            <span
              aria-hidden="true"
              className={cn(
                'size-1.5 shrink-0 rounded-full',
                activity.state === 'attention' ? 'bg-warning' : 'bg-brand',
              )}
            />
          )}
          {isFocusedChat && <CheckIcon className="size-3.5 text-foreground" aria-hidden="true" />}
        </DropdownMenuItem>

        <DropdownMenuItem onSelect={() => newRequest()}>
          <PlusIcon aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">Novo pedido</span>
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuLabel className="px-2.5 py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Módulos do escritório
        </DropdownMenuLabel>

        {sidebarLinks.map((link) => {
          const Icon = link.icon;
          const active = !isFocusedChat && activeLink === link.id;
          return (
            <DropdownMenuItem key={link.id} asChild>
              <a
                href={link.href}
                aria-current={active ? 'page' : undefined}
                onMouseEnter={() => prefetch(link.href)}
                onFocus={() => prefetch(link.href)}
                onClick={(event) => handleLinkClick(event, link.href, link.label)}
                className={cn(active && 'bg-selected font-medium')}
              >
                <Icon aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{link.label}</span>
                {active && <CheckIcon className="ml-auto size-3.5 text-foreground" aria-hidden="true" />}
              </a>
            </DropdownMenuItem>
          );
        })}

        {experimental.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="px-2.5 py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              Experimental
            </DropdownMenuLabel>
            {experimental.map(({ slug, href: itemHref, label, icon: Icon, locked: closed }) => {
              const active = !isFocusedChat && here === slug;
              return (
                <DropdownMenuItem key={slug} asChild>
                  <a
                    href={itemHref}
                    aria-current={active ? 'page' : undefined}
                    onMouseEnter={() => prefetch(itemHref)}
                    onFocus={() => prefetch(itemHref)}
                    onClick={(event) => handleLinkClick(event, itemHref, label)}
                    className={cn(active && 'bg-selected font-medium')}
                  >
                    <Icon aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {closed ? (
                      <>
                        <LockIcon className="ml-auto size-3.5 text-muted-foreground" aria-hidden="true" />
                        <span className="sr-only">, não contratado</span>
                      </>
                    ) : (
                      <BetaLabel className="ml-auto" />
                    )}
                  </a>
                </DropdownMenuItem>
              );
            })}
          </>
        )}

        <DropdownMenuSeparator />

        <DropdownMenuLabel className="px-2.5 py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Conversas recentes
        </DropdownMenuLabel>

        {loading && recent.length === 0 && (
          <p role="status" className="px-3 py-1.5 text-xs text-muted-foreground">
            Carregando conversas…
          </p>
        )}
        {!loading && recent.length === 0 && (
          <p className="px-3 py-1.5 text-xs text-muted-foreground">
            Nenhuma conversa ainda.
          </p>
        )}
        {recent.map((conversation) => {
          const title = conversation.title || 'Nova conversa';
          const current = panelMode !== 'collapsed' && conversation.id === selectedId;
          return (
            <DropdownMenuItem
              key={conversation.id}
              onSelect={() => selectConversation(conversation.id)}
              className={cn(current && 'bg-selected font-medium')}
            >
              {conversation.hasDocument ? (
                <FileTextIcon aria-hidden="true" />
              ) : (
                <ChatCircleIcon aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1 truncate">{title}</span>
              {current && <CheckIcon className="ml-auto size-3.5 text-foreground" aria-hidden="true" />}
            </DropdownMenuItem>
          );
        })}
        {conversations.length > MAX_RECENT_IN_MENU && (
          <DropdownMenuItem onSelect={showHistory} className="text-muted-foreground">
            <span className="min-w-0 flex-1 truncate pl-6 text-xs">Ver todas as conversas</span>
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator />

        <DropdownMenuLabel className="px-2.5 py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Atalhos
        </DropdownMenuLabel>

        <DropdownMenuItem onSelect={() => openModule(lumeProfilePages.settings.href, lumeProfilePages.settings.label)}>
          <SlidersHorizontalIcon aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">Perfil e Justisia</span>
        </DropdownMenuItem>

        <DropdownMenuItem onSelect={() => openModule(tutorialNavigation.href, tutorialNavigation.label)}>
          <QuestionIcon aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">Tutoriais</span>
        </DropdownMenuItem>

        {access.platformAdmin && (
          <DropdownMenuItem onSelect={() => openModule(adminNavigation.href, adminNavigation.label)}>
            <ShieldIcon aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{adminNavigation.label}</span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
