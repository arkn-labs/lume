'use client';

import { useCanvasActive } from '@/components/lume/canvas-host';
import { BellIcon, BugIcon, DownloadSimpleIcon, ListIcon, MagnifyingGlassIcon, MoonIcon, SignOutIcon, SunIcon } from '@/components/ui/icons';
import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LumeLogo } from '@/components/lume-logo';
import { InstallHelp, useInstallApp } from '@/components/pwa-provider';
import { useThemeToggle } from '@/components/theme-provider';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { profileNavigation } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/profile/avatar';
import type { Person } from './account-menu';
import { focusFirstPlace, LauncherList, type LauncherAccess } from './launcher';
import { useShell, type CanvasSubject } from './shell-context';

const menuRow = 'flex min-h-11 items-center gap-2.5 rounded-md px-2.5 text-[15px] text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring';
const phoneButton = 'relative grid h-11 w-11 min-w-10 shrink place-items-center rounded-md text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring';

/** A view's way back on the phone (`CanvasPhoneBack`), as text beside an arrow. */
export const phoneBack = 'flex h-11 items-center gap-1.5 rounded-md px-2.5 text-[14.5px] text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring';

const PHONE_ACTIONS = 'canvas-phone-actions';
const PHONE_BACK = 'canvas-phone-back';
const noSubscription = () => () => {};

function PhoneSlot({ id, children }: { id: string; children: ReactNode }) {
  const target = useSyncExternalStore(noSubscription, () => document.getElementById(id), () => null);
  const active = useCanvasActive();
  return target && active ? createPortal(children, target) : null;
}

/**
 * A view's own actions for the phone header (the case's Compartilhar, for one). The header shows
 * only while a view puts something in it. Renders nothing outside the canvas shell.
 */
export function CanvasPhoneActions({ children }: { children: ReactNode }) {
  return <PhoneSlot id={PHONE_ACTIONS}>{children}</PhoneSlot>;
}

/** A view's own way back on the phone header: a case's page goes back to the case. */
export function CanvasPhoneBack({ children }: { children: ReactNode }) {
  return <PhoneSlot id={PHONE_BACK}><span data-phone-back className="contents">{children}</span></PhoneSlot>;
}

function agentLabel(subject: CanvasSubject, state: 'idle' | 'working' | 'attention') {
  // While the Lume works the logo stays still; the words say what it is doing.
  if (state === 'attention') return 'O Lume precisa de você';
  if (state === 'working') return 'O Lume está trabalhando…';
  if (subject.kind === 'case') return 'Pedir ao Lume sobre este caso';
  if (subject.kind === 'document') return 'Pedir ao Lume sobre esta página';
  return 'Pedir ao Lume';
}

/**
 * The phone canvas's header, only while a view puts its own way back or actions in it. The shell's
 * own buttons live in the bottom bar.
 */
export function PhoneHeader() {
  return (
    <div className="lume-phone-head h-14 flex-none items-center gap-1 border-b border-border px-1.5">
      <div id={PHONE_BACK} className="contents" />
      <span className="flex-1" />
      <div id={PHONE_ACTIONS} className="contents" />
    </div>
  );
}

export type PhoneDockProps = {
  access: LauncherAccess;
  person: Person;
  unread: number;
  pending: boolean;
  onSearch(): void;
  onNotifications(opener: HTMLElement): void;
  onFeedback(opener: HTMLElement): void;
  onLogout(): void;
};

/**
 * The phone's bottom bar, within the thumb's reach: the Lume's button, then Perfil, Sair, Buscar, the
 * theme, the menu of cases and modules, and Notificações. The Lume's button opens its composer over
 * the canvas.
 */
export function PhoneDock({ access, person, unread, pending, onSearch, onNotifications, onFeedback, onLogout }: PhoneDockProps) {
  const shell = useShell();
  const theme = useThemeToggle();
  const { installed, install } = useInstallApp();
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const bellLabel = unread > 0 ? `Notificações, ${unread} ${unread === 1 ? 'não lida' : 'não lidas'}` : 'Notificações';
  const state = shell?.activity.state ?? 'idle';
  // Panels opened from the menu return focus to the menu's button once the menu is gone.
  function fromMenu(action: (opener: HTMLElement) => void) { setMenu(false); if (opener.current) action(opener.current); }

  return (
    <>
      <div role="group" aria-label="Barra do Lume" className="lume-phone-dock flex flex-none items-center justify-between gap-0.5 border-t border-border bg-background px-2 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))] md:hidden">
        <button type="button" aria-label={agentLabel(shell?.subject ?? { kind: 'office' }, state)} onClick={() => shell?.setPanel('prompt')}
          className="relative mr-1 grid size-12 shrink-0 place-items-center rounded-full border border-border-strong bg-card text-foreground shadow-[var(--shadow-float)] outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <LumeLogo className="h-[22px]" />
          {state !== 'idle' && <span aria-hidden="true" className="absolute top-0.5 right-0.5 size-2.5 rounded-full bg-brand ring-2 ring-background" />}
        </button>
        <button type="button" data-tutorial="account" aria-label={profileNavigation.label} onClick={() => shell?.open(profileNavigation.href, profileNavigation.label)} className={phoneButton}>
          <Avatar name={person.name} src={person.avatarUrl} className="size-7 text-[10px]" />
        </button>
        <button type="button" aria-label={pending ? 'Saindo…' : 'Sair'} title="Encerrar sessão em todos os dispositivos" disabled={pending} onClick={() => void onLogout()} className={cn(phoneButton, 'disabled:opacity-60')}>
          <SignOutIcon className="size-[18px]" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Buscar" onClick={onSearch} className={phoneButton}><MagnifyingGlassIcon className="size-[18px]" aria-hidden="true" /></button>
        <button type="button" aria-label={theme.label} disabled={!theme.mounted} onClick={theme.toggle} className={phoneButton}>
          {theme.dark ? <SunIcon className="size-[18px]" aria-hidden="true" /> : <MoonIcon className="size-[18px]" aria-hidden="true" />}
        </button>
        <span data-tutorial="trigger" className="flex">
          <button ref={opener} type="button" aria-label="Casos e módulos" aria-haspopup="dialog" aria-expanded={menu} data-tutorial="navigation" onClick={() => setMenu(true)} className={phoneButton}>
            <ListIcon className="size-[18px]" aria-hidden="true" />
          </button>
        </span>
        <button ref={bell} type="button" aria-label={bellLabel} onClick={() => { if (bell.current) onNotifications(bell.current); }} className={phoneButton}>
          <BellIcon className="size-[18px]" aria-hidden="true" />
          {unread > 0 && <span aria-hidden="true" className="absolute top-2.5 right-2.5 size-1.5 rounded-full bg-brand" />}
        </button>
      </div>
      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent side="left" className="w-[min(320px,86vw)] gap-1 overflow-y-auto p-1.5 pt-[calc(6px+env(safe-area-inset-top))] pb-[calc(6px+env(safe-area-inset-bottom))]" onOpenAutoFocus={focusFirstPlace} onCloseAutoFocus={(event) => { event.preventDefault(); if (opener.current?.isConnected) opener.current.focus(); }}>
          <SheetTitle className="sr-only">Casos e módulos</SheetTitle>
          <LauncherList access={access} active={menu} onDone={() => setMenu(false)} />
          <span aria-hidden="true" className="mx-1 my-1 h-px bg-border" />
          <button type="button" onClick={() => fromMenu(onFeedback)} className={menuRow}><BugIcon className="size-[18px]" aria-hidden="true" />Enviar feedback</button>
          {!installed && <button type="button" onClick={() => { void install().then(setHelp); }} className={menuRow}><DownloadSimpleIcon className="size-[18px]" aria-hidden="true" />Instalar Lume</button>}
        </SheetContent>
      </Sheet>
      <InstallHelp open={help} onOpenChange={setHelp} onCloseFocus={() => opener.current?.focus()} />
    </>
  );
}
