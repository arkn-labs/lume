'use client';

import { useSyncExternalStore, type MouseEvent } from 'react';
import { LockIcon, PlusIcon, PushPinIcon, XIcon } from '@/components/ui/icons';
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
import { isHomeHref } from '@/lib/lume-workspace';
import { useWorkspacePrefetch } from '@/lib/query/prefetch';
import { cn } from '@/lib/utils';
import { opensInCanvas, type ShellAccess } from './modules';
import { placeOf } from './places';
import {
  closeTab,
  isTabPinned,
  openTab,
  readOpenedTabsSnapshot,
  readPinnedTabsSnapshot,
  serverPinnedTabsSnapshot,
  subscribeOpenedTabs,
  subscribePinnedTabs,
  togglePinnedTab,
  type PinnedTab,
} from './pinned-tabs';
import { useShell } from './shell-context';
import { experimentalModules, HOME_HREF, sameModule, sidebarLinks } from './sidebar-items';

type TabEntry = PinnedTab & {
  pinned: boolean;
  active: boolean;
};

/**
 * Browser-style module tabs and the "+" launcher beside the top-left ModeSwitcher. A tab exists
 * only because the person asked for it: pinned (kept across sessions) or opened from "+" (kept
 * until closed). Moving between modules any other way opens no tab, and the ModeSwitcher names
 * the place instead.
 */
export function ModuleTabBar({ access }: { access: ShellAccess }) {
  const shell = useShell();
  const { href } = useLumeState();
  const locked = useLockedModules();
  const prefetch = useWorkspacePrefetch();
  const pinned = useSyncExternalStore(subscribePinnedTabs, readPinnedTabsSnapshot, serverPinnedTabsSnapshot);
  const opened = useSyncExternalStore(subscribeOpenedTabs, readOpenedTabsSnapshot, serverPinnedTabsSnapshot);

  const experimental = experimentalModules({ ...access, locked });
  const onHome = isHomeHref(href);
  const entry = (tab: PinnedTab, isPinned: boolean): TabEntry => ({ ...tab, pinned: isPinned, active: !onHome && sameModule(tab.href, href) });

  const tabs: TabEntry[] = [
    ...pinned.map((tab) => entry(tab, true)),
    ...opened.filter((tab) => !isTabPinned(pinned, tab.href)).map((tab) => entry(tab, false)),
  ];

  const openModule = (target: string, label: string) => {
    shell?.open(target, label);
  };

  const openInTab = (target: string, label: string) => {
    openTab({ href: target, label });
    openModule(target, label);
  };

  // Unpinning the tab on screen leaves it open, to be closed by its own X.
  const togglePin = (tab: TabEntry) => {
    togglePinnedTab({ href: tab.href, label: tab.label });
    if (tab.pinned && tab.active) openTab({ href: tab.href, label: tab.label });
  };

  const close = (tab: TabEntry) => {
    closeTab(tab.href);
    if (tab.active) openModule(HOME_HREF, 'Início');
  };

  const handleLinkClick = (event: MouseEvent, target: string, label: string) => {
    if (!opensInCanvas(event)) return;
    event.preventDefault();
    openModule(target, label);
  };

  return (
    <div className="flex min-w-0 items-center gap-1">
      {tabs.length > 0 && (
        <nav
          aria-label="Abas de módulos"
          className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
        >
          {tabs.map((tab) => {
            const Icon = placeOf(tab.href).icon;
            return (
              <div
                key={tab.href}
                className={cn(
                  'horizon-hud-pill group/tab inline-flex h-8 max-w-[168px] shrink-0 items-center gap-1 rounded-[7px] pr-1 pl-2 text-[12.5px] transition-colors duration-150 ease-(--ease)',
                  tab.active
                    ? 'border-border-strong font-medium text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <a
                  href={tab.href}
                  aria-current={tab.active ? 'page' : undefined}
                  onMouseEnter={() => prefetch(tab.href)}
                  onFocus={() => prefetch(tab.href)}
                  onClick={(event) => handleLinkClick(event, tab.href, tab.label)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 rounded-[5px] py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Icon className="size-3.5 shrink-0 opacity-85" aria-hidden="true" />
                  <span className="truncate">{tab.label}</span>
                </a>
                <Hint label={tab.pinned ? `Desafixar ${tab.label}` : `Fixar ${tab.label} na barra`} side="bottom">
                  <button
                    type="button"
                    aria-label={tab.pinned ? `Desafixar aba ${tab.label}` : `Fixar aba ${tab.label}`}
                    aria-pressed={tab.pinned}
                    onClick={() => togglePin(tab)}
                    className={cn(
                      'grid size-5 shrink-0 place-items-center rounded-[5px] outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
                      tab.pinned
                        ? 'text-brand-ink'
                        : 'text-muted-foreground/75 opacity-0 group-focus-within/tab:opacity-100 group-hover/tab:opacity-100 hover:text-foreground',
                    )}
                  >
                    <PushPinIcon className="size-3" weight={tab.pinned ? 'fill' : 'regular'} aria-hidden="true" />
                  </button>
                </Hint>
                {!tab.pinned && (
                  <Hint label="Fechar aba" side="bottom">
                    <button
                      type="button"
                      aria-label={`Fechar aba ${tab.label}`}
                      onClick={() => close(tab)}
                      className="grid size-5 shrink-0 place-items-center rounded-[5px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <XIcon className="size-3" aria-hidden="true" />
                    </button>
                  </Hint>
                )}
              </div>
            );
          })}
        </nav>
      )}

      <DropdownMenu>
        <Hint label="Abrir ou fixar módulo" side="bottom">
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Abrir ou fixar módulo em aba"
              className="horizon-hud-pill grid size-8 shrink-0 place-items-center rounded-[7px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:border-border-strong data-[state=open]:text-foreground"
            >
              <PlusIcon className="size-3.5" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
        </Hint>

        <DropdownMenuContent
          align="start"
          sideOffset={8}
          className="max-h-[min(76dvh,560px)] w-[280px] overflow-y-auto rounded-[8px] p-1.5 [scrollbar-width:thin]"
        >
          <DropdownMenuLabel className="px-2.5 py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Abrir módulo em aba
          </DropdownMenuLabel>

          {sidebarLinks.map((link) => {
            const Icon = link.icon;
            const pinnedNow = isTabPinned(pinned, link.href);
            return (
              <div key={link.id} className="flex items-center gap-1">
                <DropdownMenuItem
                  onSelect={() => openInTab(link.href, link.label)}
                  onMouseEnter={() => prefetch(link.href)}
                  onFocus={() => prefetch(link.href)}
                  className="min-w-0 flex-1 rounded-[6px]"
                >
                  <Icon aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{link.label}</span>
                </DropdownMenuItem>
                <button
                  type="button"
                  aria-label={pinnedNow ? `Desafixar ${link.label}` : `Fixar ${link.label}`}
                  aria-pressed={pinnedNow}
                  onClick={(event) => {
                    event.stopPropagation();
                    togglePinnedTab({ href: link.href, label: link.label });
                  }}
                  className={cn(
                    'grid size-7 shrink-0 place-items-center rounded-[6px] outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
                    pinnedNow ? 'text-brand-ink' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <PushPinIcon className="size-3.5" weight={pinnedNow ? 'fill' : 'regular'} aria-hidden="true" />
                </button>
              </div>
            );
          })}

          {experimental.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="px-2.5 py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                Mais módulos
              </DropdownMenuLabel>
              {experimental.map(({ slug, href: itemHref, label, icon: Icon, locked: closed }) => {
                const pinnedNow = isTabPinned(pinned, itemHref);
                return (
                  <div key={slug} className="flex items-center gap-1">
                    <DropdownMenuItem
                      onSelect={() => (closed ? openModule(itemHref, label) : openInTab(itemHref, label))}
                      onMouseEnter={() => prefetch(itemHref)}
                      onFocus={() => prefetch(itemHref)}
                      className="min-w-0 flex-1 rounded-[6px]"
                    >
                      <Icon aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{label}</span>
                      {closed ? (
                        <LockIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      ) : (
                        <BetaLabel />
                      )}
                    </DropdownMenuItem>
                    {!closed && (
                      <button
                        type="button"
                        aria-label={pinnedNow ? `Desafixar ${label}` : `Fixar ${label}`}
                        aria-pressed={pinnedNow}
                        onClick={(event) => {
                          event.stopPropagation();
                          togglePinnedTab({ href: itemHref, label });
                        }}
                        className={cn(
                          'grid size-7 shrink-0 place-items-center rounded-[6px] outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
                          pinnedNow ? 'text-brand-ink' : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <PushPinIcon className="size-3.5" weight={pinnedNow ? 'fill' : 'regular'} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
