'use client';

import { FolderIcon, PushPinIcon, QuestionIcon, SquaresFourIcon, StackIcon } from '@/components/ui/icons';
import { usePathname, useSearchParams } from '@/components/lume/canvas-navigation';
import { useMemo, useState, type ReactNode } from 'react';
import { BetaLabel } from '@/components/ads/beta-label';
import { useTutorial } from '@/components/onboarding-tour';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { InfoHint } from '@/components/ui/info-hint';
import { Hint } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { adminEntry, caseHref, moduleEntries, opensInCanvas, profileEntry, useOfficeCases, type ModuleFlags, type ShellEntry } from './modules';
import { moduleHint } from './module-hints';
import { availableModuleTabs, moduleOf } from './module-tabs';
import type { PinnedModules } from './pinned-modules';
import type { PlaceIcon } from './places';
import { useShell } from './shell-context';

const RECENT_CASES = 3;

export type LauncherAccess = ModuleFlags & { platformAdmin: boolean };

const rowClass = 'flex min-h-11 min-w-0 items-center gap-2.5 rounded-md px-2.5 text-left text-[15px] outline-none md:text-[13.5px] transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring md:min-h-[34px]';
const headingClass = 'px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground';

/** The row for the page on screen: same path, and the same view where the address names one. */
function useIsCurrent(href: string) {
  const pathname = usePathname();
  const search = useSearchParams();
  const target = new URL(href, 'http://lume.invalid');
  return target.pathname === pathname && [...target.searchParams].every(([key, value]) => search.get(key) === value);
}

/** A module the row can pin to the bar: its tab's name and whether it is pinned. */
type RowPin = { module: string; id: string; pinned: boolean; onToggle(): void };

function Row({ href, icon: Icon, label, beta, note, pin, onPick }: { href: string; icon: PlaceIcon; label: string; beta?: boolean; note?: string; pin?: RowPin; onPick: (href: string, title?: string) => void }) {
  const current = useIsCurrent(href);
  const hint = pin ? moduleHint(pin.id) : undefined;
  const anchor = (
    <a href={href} aria-current={current ? 'page' : undefined} className={cn(rowClass, 'flex-1', current && 'bg-selected font-medium', pin && 'pr-9 md:pr-8')} onClick={(event) => { if (!opensInCanvas(event)) return; event.preventDefault(); onPick(href, label); }}>
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 truncate">{label}</span>
      {beta && <BetaLabel className="ml-auto" />}
      {note && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{note}</span>}
    </a>
  );
  const link = hint ? <Hint label={hint} side="right">{anchor}</Hint> : anchor;
  if (!pin) return link;
  const action = pin.pinned ? `Desafixar ${pin.module} da barra` : `Fixar ${pin.module} na barra`;
  return (
    <div className="group/pin relative flex min-w-0">
      {link}
      <Hint label={pin.pinned ? 'Tira a aba da barra. O módulo continua neste menu.' : 'Mantém a aba deste módulo sempre na barra, neste navegador.'} side="right">
        <button type="button" aria-pressed={pin.pinned} aria-label={action} onClick={pin.onToggle}
          className={cn('absolute top-1/2 right-1 grid size-7 -translate-y-1/2 place-items-center rounded-sm outline-none transition-[opacity,color,background-color] hover:bg-background/70 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring',
            pin.pinned ? 'text-foreground' : 'text-muted-foreground opacity-0 group-hover/pin:opacity-100 group-focus-within/pin:opacity-100 pointer-coarse:opacity-100')}>
          <PushPinIcon weight={pin.pinned ? 'fill' : 'regular'} className="size-3.5" aria-hidden="true" />
        </button>
      </Hint>
    </div>
  );
}

function Group({ label, children, grid, hint }: { label: string; children: ReactNode; grid?: boolean; hint?: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col">
      {hint ? <div className="flex items-center gap-1 pr-2.5"><span aria-hidden="true" className={headingClass}>{label}</span><InfoHint about={`a seção ${label}`} side="right" align="start">{hint}</InfoHint></div>
        : <span aria-hidden="true" className={headingClass}>{label}</span>}
      <div className={grid ? 'grid grid-cols-2 gap-x-0.5' : 'flex flex-col'}>{children}</div>
    </div>
  );
}

/**
 * Everything the canvas can open: the platform for its team, recent cases, the office's modules,
 * and the person's own pages. The same list fills the desktop launcher and the phone's menu.
 */
export function LauncherList({ access, active, pinning, onDone }: { access: LauncherAccess; active: boolean; pinning?: PinnedModules; onDone: () => void }) {
  const shell = useShell();
  const openTutorial = useTutorial();
  const cases = useOfficeCases(active);
  const pick = (href: string, title?: string) => { onDone(); shell?.open(href, title); };
  const entries = moduleEntries(access).filter((item) => item.href !== '/app/vault');
  const modules = entries.filter((item) => !item.beta);
  const beta = entries.filter((item) => item.beta);
  const recent = cases.status === 'ready' ? cases.cases.slice(0, RECENT_CASES) : [];
  // On a computer, each module's row pins it to the bar.
  const tabs = useMemo(() => availableModuleTabs(access), [access]);
  const pinOf = (href: string): RowPin | undefined => {
    const tab = pinning && tabs.find((item) => item.id === moduleOf(href));
    return tab ? { module: tab.title, id: tab.id, pinned: pinning.pinned(tab.id), onToggle: () => pinning.toggle(tab.id) } : undefined;
  };
  const entryRow = (item: ShellEntry) => <Row key={item.href} {...item} pin={pinOf(item.href)} onPick={pick} />;

  return (
    <nav aria-label="Casos e módulos" className="flex flex-col">
      {access.platformAdmin && <Group label="Plataforma"><Row {...adminEntry} note="Só a equipe Lume" onPick={pick} /></Group>}
      <Group label="Casos">
        {recent.map((item) => <Row key={item.id} href={caseHref(item.id)} icon={FolderIcon} label={item.name} onPick={pick} />)}
        {cases.status === 'loading' && <span role="status" className="px-2.5 py-2 text-[13px] text-muted-foreground">Carregando casos…</span>}
        {cases.status === 'error' && <span role="status" className="px-2.5 py-2 text-[13px] text-muted-foreground">Não foi possível carregar os casos.</span>}
        <Row href="/app/vault" icon={StackIcon} label="Todos os casos" pin={pinOf('/app/vault')} onPick={pick} />
      </Group>
      <Group label="Módulos" grid>{modules.map(entryRow)}</Group>
      {beta.length > 0 && <Group label="BETA" hint="Módulos ainda em desenvolvimento: já funcionam, mas podem mudar e ter limitações. Você pode fixá-los na barra como os outros.">{beta.map(entryRow)}</Group>}
      <span aria-hidden="true" className="mx-1 my-1.5 h-px bg-border" />
      <div className="grid grid-cols-2 gap-x-0.5">
        <Row {...profileEntry} onPick={pick} />
        <button type="button" aria-label="Tutorial do Lume" className={rowClass} onClick={() => { onDone(); openTutorial(); }}>
          <QuestionIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />Tutorial
        </button>
      </div>
    </nav>
  );
}

/** Radix skips links when it focuses a menu on open; the launcher is mostly links, so its first place takes the focus. */
export function focusFirstPlace(event: Event) {
  event.preventDefault();
  (event.currentTarget as HTMLElement).querySelector<HTMLElement>('a, button')?.focus();
}

/** The grid button at the start of the canvas strip and the launcher it opens under it. */
export function Launcher({ access, pinning }: { access: LauncherAccess; pinning: PinnedModules }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <span data-tutorial="trigger" className="flex">
        <Hint label="Seus casos recentes e todos os módulos. Fixe na barra os que mais usa." side="bottom">
          <PopoverTrigger asChild>
            <button type="button" aria-label="Casos e módulos" data-tutorial="navigation"
              className={cn('grid size-8 shrink-0 place-items-center rounded-sm outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring', open ? 'bg-selected text-foreground' : 'text-muted-foreground')}>
              <SquaresFourIcon className="size-4" aria-hidden="true" />
            </button>
          </PopoverTrigger>
        </Hint>
      </span>
      <PopoverContent align="start" sideOffset={8} onOpenAutoFocus={focusFirstPlace} className="max-h-[calc(100dvh-4.5rem)] w-[360px] gap-0 overflow-y-auto rounded-lg border-border p-1.5">
        <LauncherList access={access} active={open} pinning={pinning} onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}
