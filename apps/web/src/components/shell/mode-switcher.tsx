'use client';

import { useState, useSyncExternalStore, type MouseEvent } from 'react';
import {
  CaretDownIcon,
  CheckIcon,
  HouseIcon,
  LockIcon,
  PlusIcon,
  QuestionIcon,
  ShieldIcon,
  SlidersHorizontalIcon,
} from '@/components/ui/icons';
import { BetaLabel } from '@/components/ads/beta-label';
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
import { Hint } from '@/components/ui/tooltip';
import { isHomeHref, type PanelMode } from '@/lib/lume-workspace';
import { adminNavigation, lumeProfilePages, tutorialNavigation } from '@/lib/navigation';
import { useWorkspacePrefetch } from '@/lib/query/prefetch';
import { cn } from '@/lib/utils';
import { opensInCanvas, type ShellAccess } from './modules';
import { useNewRequest } from './office-sidebar';
import {
  readPinnedTabsSnapshot,
  resolveSwitcherAnchor,
  serverPinnedTabsSnapshot,
  subscribePinnedTabs,
  type SwitcherAnchor,
} from './pinned-tabs';
import { placeOf } from './places';
import { useShell } from './shell-context';
import {
  activeSidebarLink,
  experimentalModules,
  HOME_HREF,
  sectionOf,
  sidebarLinks,
} from './sidebar-items';

export type ModeSwitcherProps = {
  access: ShellAccess;
  panelMode: PanelMode;
  attentionCount: number;
  className?: string;
};

const HOME_ANCHOR: SwitcherAnchor = { href: HOME_HREF, label: 'Início' };

/**
 * Top-left Horizon HUD mode switcher (`[🏠 Início 3 ⌄]`).
 * Stays anchored on the last non-pinned destination (defaulting to Início) when the user clicks a
 * pinned module tab so one click on the label returns straight there, while the caret opens the
 * unified navigation menu.
 */
export function ModeSwitcher({ access, panelMode, attentionCount, className }: ModeSwitcherProps) {
  const shell = useShell();
  const { href, resource } = useLumeState();
  const locked = useLockedModules();
  const prefetch = useWorkspacePrefetch();
  const newRequest = useNewRequest();
  const pinned = useSyncExternalStore(subscribePinnedTabs, readPinnedTabsSnapshot, serverPinnedTabsSnapshot);

  const here = sectionOf(href);
  const activeLink = activeSidebarLink(href);
  const place = placeOf(href);
  const experimental = experimentalModules({ ...access, locked });

  const isFocusedChat = panelMode === 'focused';
  const isHomeActive = !isFocusedChat && isHomeHref(href);

  const matchesPinned = (targetHref: string) => {
    if (isHomeHref(targetHref)) return false;
    const targetSection = sectionOf(targetHref);
    const targetLink = activeSidebarLink(targetHref);
    return pinned.some((tab) => {
      const tabSection = sectionOf(tab.href);
      const tabLink = activeSidebarLink(tab.href);
      return tabLink ? tabLink === targetLink : tabSection === targetSection;
    });
  };

  const currentDestination: SwitcherAnchor = isHomeHref(href)
    ? HOME_ANCHOR
    : {
        href,
        label:
          resource?.title && (resource.kind === 'case' || resource.kind === 'document')
            ? resource.title
            : place.title,
      };
  const currentIsPinned = matchesPinned(href);

  const [savedAnchor, setSavedAnchor] = useState<SwitcherAnchor>(() =>
    currentIsPinned ? HOME_ANCHOR : currentDestination,
  );
  const anchor = resolveSwitcherAnchor({
    previous: savedAnchor,
    current: currentDestination,
    currentIsPinned,
    previousIsPinned: matchesPinned(savedAnchor.href),
    home: HOME_ANCHOR,
  });
  if (savedAnchor.href !== anchor.href || savedAnchor.label !== anchor.label) {
    setSavedAnchor(anchor);
  }

  const anchorSection = sectionOf(anchor.href);
  const anchorLink = activeSidebarLink(anchor.href);
  const isAnchorActive =
    !isFocusedChat &&
    (isHomeHref(anchor.href)
      ? isHomeHref(href)
      : anchorLink
        ? anchorLink === activeLink
        : anchorSection === here);

  const AnchorIcon = placeOf(anchor.href).icon;
  const currentLabel = anchor.label;

  const openHome = () => {
    if (panelMode === 'focused') shell?.setPanelMode('floating');
    if (!isHomeHref(href)) shell?.open(HOME_HREF, 'Início');
  };

  const openAnchor = () => {
    if (panelMode === 'focused') shell?.setPanelMode('floating');
    if (isHomeHref(anchor.href)) {
      if (!isHomeHref(href)) shell?.open(HOME_HREF, 'Início');
      return;
    }
    shell?.open(anchor.href, anchor.label);
  };

  const openModule = (target: string, label: string) => {
    if (panelMode === 'focused') shell?.setPanelMode('floating');
    shell?.open(target, label);
  };

  const handleLinkClick = (event: MouseEvent, target: string, label: string) => {
    if (!opensInCanvas(event)) return;
    event.preventDefault();
    openModule(target, label);
  };

  const badgeLabel = attentionCount > 99 ? '99+' : String(attentionCount);

  return (
    <DropdownMenu>
      {isAnchorActive ? (
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-tutorial="navigation"
            aria-label={`Alternar modo ou módulo, atual: ${currentLabel}${attentionCount > 0 ? `, ${attentionCount} ${attentionCount === 1 ? 'alerta' : 'alertas'}` : ''}`}
            className={cn(
              'horizon-hud-pill inline-flex h-8 max-w-[232px] items-center gap-2 rounded-[7px] border-border-strong px-2.5 text-[13px] font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:border-border-strong',
              className,
            )}
          >
            <AnchorIcon className="size-3.5 shrink-0 text-foreground/80" aria-hidden="true" />
            <span className="min-w-0 truncate">{currentLabel}</span>
            {attentionCount > 0 && (
              <span
                aria-hidden="true"
                className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-[5px] bg-warning/15 px-1.5 font-mono text-[11px] font-semibold tabular-nums leading-none text-warning-ink"
              >
                {badgeLabel}
              </span>
            )}
            <CaretDownIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
      ) : (
        <div
          data-tutorial="navigation"
          className={cn(
            'horizon-hud-pill inline-flex h-8 max-w-[244px] items-center rounded-[7px] p-0.5 text-[13px] text-muted-foreground',
            className,
          )}
        >
          <Hint label={`Voltar para ${currentLabel}`} side="bottom" align="start">
            <button
              type="button"
              onClick={openAnchor}
              onMouseEnter={() => prefetch(anchor.href)}
              onFocus={() => prefetch(anchor.href)}
              aria-label={`Voltar para ${currentLabel}${attentionCount > 0 ? `, ${attentionCount} ${attentionCount === 1 ? 'alerta' : 'alertas'}` : ''}`}
              className="inline-flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-[5px] px-2 font-medium text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <AnchorIcon className="size-3.5 shrink-0 opacity-85" aria-hidden="true" />
              <span className="min-w-0 truncate">{currentLabel}</span>
              {attentionCount > 0 && (
                <span
                  aria-hidden="true"
                  className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-[5px] bg-warning/15 px-1.5 font-mono text-[11px] font-semibold tabular-nums leading-none text-warning-ink"
                >
                  {badgeLabel}
                </span>
              )}
            </button>
          </Hint>
          <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-border/70" />
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Abrir menu de módulos"
              className="grid size-7 shrink-0 place-items-center rounded-[5px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent data-[state=open]:text-foreground"
            >
              <CaretDownIcon className="size-3" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
        </div>
      )}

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
