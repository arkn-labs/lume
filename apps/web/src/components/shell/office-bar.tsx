'use client';

import { BarClock } from './bar-clock';
import { BellIcon, MagnifyingGlassIcon, MoonIcon, SidebarSimpleIcon, SunIcon, XIcon } from '@/components/ui/icons';
import { useEffect, useRef, useState, useSyncExternalStore, type Ref } from 'react';
import { BetaLabel } from '@/components/ads/beta-label';
import { LumeLogo } from '@/components/lume-logo';
import { useThemeToggle } from '@/components/theme-provider';
import { Hint } from '@/components/ui/tooltip';
import type { StripTab } from '@/components/lume/redesign-shell-state';
import { cn } from '@/lib/utils';
import { Launcher, type LauncherAccess } from './launcher';
import { moduleHint } from './module-hints';
import { opensInCanvas } from './modules';
import type { PinnedModules } from './pinned-modules';
import type { LumeActivity, PanelState } from './shell-context';

/** The search's key cap names the platform's key; a computer that is not a Mac reads Ctrl. */
const platformSearchKey = () => /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘ K' : 'Ctrl K';
const noSubscription = () => () => {};

/** Search: the icon and its key cap, a 32px pill. */
const searchButton = 'flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring';

/** The bar's 32px icon buttons: quiet until hovered. */
export const stripButton = 'relative grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring';

function Tab({ tab, active, onGo, onClose }: { tab: StripTab; active: boolean; onGo(tab: StripTab): void; onClose(tab: StripTab): void }) {
  const Icon = tab.icon;
  // The tab names its module; the place it holds (a case, a document) is in the tooltip. A tab at its
  // module's start explains the module instead.
  const title = tab.place !== tab.title ? `${tab.title}: ${tab.place}` : moduleHint(tab.id);
  const work = tab.mark === 'attention' ? ', precisa de você' : tab.mark === 'working' ? ', o Lume está trabalhando' : '';
  return (
    <div data-tab={tab.id} className={cn('flex h-8 shrink-0 items-center rounded-full transition-colors duration-150 ease-(--ease)',
      active ? 'glass text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}>
      <Hint label={title} side="bottom">
        <a href={tab.href} aria-current={active ? 'page' : undefined}
          onClick={(event) => { if (!opensInCanvas(event)) return; event.preventDefault(); onGo(tab); }}
          className={cn('flex h-8 min-w-0 items-center gap-[7px] rounded-full pl-3 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', tab.closable ? 'pr-1' : 'pr-3')}>
          {/* While the Lume works on a place this tab holds, an 8px brand dot takes the icon's place. */}
          {tab.mark ? <span aria-hidden="true" className="grid size-3.5 shrink-0 place-items-center"><span className="size-2 rounded-full bg-brand" /></span>
            : <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
          <span className="max-w-[180px] truncate text-[13.5px]">{tab.title}{work && <span className="sr-only">{work}</span>}</span>
          {tab.beta && <BetaLabel />}
        </a>
      </Hint>
      {tab.closable && (
        <Hint label="Fecha a aba e os lugares abertos nela." side="bottom">
          <button type="button" aria-label={`Fechar aba ${tab.title}`} onClick={() => onClose(tab)}
            className="mr-1 grid size-[22px] shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
            <XIcon className="size-3" aria-hidden="true" />
          </button>
        </Hint>
      )}
    </div>
  );
}

export type OfficeBarProps = {
  access: LauncherAccess;
  /** The modules pinned to the bar, which the launcher edits. */
  pinning: PinnedModules;
  tabs: readonly StripTab[];
  active: string;
  unread: number;
  panel: PanelState;
  activity: LumeActivity;
  onPanel(next: PanelState): void;
  onGo(tab: StripTab): void;
  onClose(tab: StripTab): void;
  onSearch(): void;
  onNotifications(opener: HTMLElement): void;
  account: React.ReactNode;
  /** The Lume's side of the bar, as wide as the panel; the panel animation resizes it. */
  lumeRef: Ref<HTMLDivElement>;
  /** The button the panel folds into. */
  toggleRef: Ref<HTMLButtonElement>;
};

/**
 * The office bar runs across the top of the computer layout. Over the panel: the Lume's button, the
 * launcher, search, the bell, the theme and the account. Over the canvas: one tab per module.
 */
export function OfficeBar({ access, pinning, tabs, active, unread, panel, activity, onPanel, onGo, onClose, onSearch, onNotifications, account, lumeRef, toggleRef }: OfficeBarProps) {
  const theme = useThemeToggle();
  const bellLabel = unread > 0 ? `Notificações, ${unread} não ${unread === 1 ? 'lida' : 'lidas'}` : 'Notificações';
  const open = panel === 'open';
  const working = activity.state === 'working' ? ', o Lume está trabalhando' : activity.state === 'attention' ? ', precisa de você' : '';
  const toggleLabel = open ? 'Recolher o Lume' : `Abrir o Lume${working}`;
  const scroller = useRef<HTMLElement>(null);
  // Tabs that outgrow the bar scroll; the open one is always brought into view.
  useEffect(() => { scroller.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [tabs, active]);
  // While they overflow, the tabs fade out at whichever end has more of them, instead of being cut
  // under the Lume's side or the clock.
  const [fade, setFade] = useState({ start: false, end: false });
  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const measure = () => {
      const start = node.scrollLeft > 1;
      const end = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
      setFade(current => current.start === start && current.end === end ? current : { start, end });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    node.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => { observer.disconnect(); node.removeEventListener('scroll', measure); };
  }, [tabs]);
  const searchKey = useSyncExternalStore(noSubscription, platformSearchKey, () => 'Ctrl K');
  return (
    <header aria-label="Barra do escritório" className="lume-toolbar relative z-[3] hidden h-[52px] flex-none items-center md:flex">
      <div ref={lumeRef} data-bar-lume className="lume-bar-lume flex h-full flex-none items-center gap-1 overflow-hidden pl-1.5 pr-1 ml-2.5">
        <Hint label={open ? 'Recolhe o painel e dá o espaço todo ao canvas. Atalho: Ctrl J.' : 'Abre o painel do Lume, onde ficam a conversa e o plano. Atalho: Ctrl J.'} side="bottom" align="start">
          <button ref={toggleRef} type="button" aria-label={toggleLabel} aria-keyshortcuts="Control+J" aria-expanded={open} aria-controls="lume-panel"
            onClick={() => onPanel(open ? 'collapsed' : 'open')}
            className={cn(stripButton, !open && 'text-foreground')}>
            {open ? <SidebarSimpleIcon className="size-4" aria-hidden="true" /> : <LumeLogo className="size-[22px]" />}
            {!open && activity.state !== 'idle' && <span aria-hidden="true" className="absolute top-1 right-1 size-2 rounded-full bg-brand ring-2 ring-canvas" />}
          </button>
        </Hint>
        <span className="lume-bar-spacer min-w-1 flex-1" />
        <Launcher access={access} pinning={pinning} />
        <Hint label="Procura casos, módulos e abas abertas. Atalho: Ctrl K." side="bottom">
          <button type="button" aria-label="Buscar no escritório" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch} className={searchButton}>
            <MagnifyingGlassIcon className="size-4" aria-hidden="true" />
            <kbd aria-hidden="true" className="rounded-sm bg-muted px-1.5 font-sans text-[11px] leading-[18px] text-muted-foreground">{searchKey}</kbd>
          </button>
        </Hint>
        <Hint label="Notificações: atribuições, lembretes e alertas do escritório." side="bottom">
          <button type="button" aria-label={bellLabel} onClick={(event) => onNotifications(event.currentTarget)} className={stripButton}>
            <BellIcon className="size-4" aria-hidden="true" />
            {unread > 0 && <span aria-hidden="true" className="absolute top-[7px] right-2 size-1.5 rounded-full bg-brand" />}
          </button>
        </Hint>
        <Hint label={theme.label} side="bottom">
          <button type="button" aria-label={theme.label} disabled={!theme.mounted} onClick={theme.toggle} className={stripButton}>
            {theme.dark ? <SunIcon className="size-4" aria-hidden="true" /> : <MoonIcon className="size-4" aria-hidden="true" />}
          </button>
        </Hint>
        {account}
      </div>
      <nav ref={scroller} aria-label="Abas do canvas" data-fade-start={fade.start || undefined} data-fade-end={fade.end || undefined}
        className="lume-bar-tabs mr-2 flex h-full min-w-0 flex-1 scroll-px-12 items-center gap-0.5 overflow-x-auto px-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => <Tab key={tab.id} tab={tab} active={tab.id === active} onGo={onGo} onClose={onClose} />)}
      </nav>
      <BarClock />
    </header>
  );
}
