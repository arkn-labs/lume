'use client';

import { usePathname } from '@/components/lume/canvas-navigation';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { FeedbackDialog } from '@/components/feedback-dialog';
import { NotificationPanel } from '@/components/notification-panel';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import type { Person } from './account-menu';
import { OfficeSidebar, useSidebarCollapsed } from './office-sidebar';
import type { ShellAccess } from './modules';
import { usePanelMotion, type PanelMotionRefs } from './panel-motion';
import { PhoneBar } from './phone-bar';
import { SearchDialog } from './search-dialog';
import { ResizeHandle, useStoredWidth } from '@/components/ui/resize-handle';
import { TooltipProvider } from '@/components/ui/tooltip';
import { lumeProfilePages } from '@/lib/navigation';
import { ShellContext } from './shell-context';
import { useLogout, useQueryOpener, useUnreadNotifications } from './use-office-chrome';
import { useRedesignShellState } from '@/components/lume/redesign-shell-state';
import { OfficeTopbar, type RightSurface } from './office-topbar';
import { InboxPanel } from './inbox-panel';
import { cn } from '@/lib/utils';
import { canonicalCanvasHref } from '@/lib/lume-workspace';
import { useLumeWorkspace } from '@/components/lume/workspace-context';
import { useLumeState } from '@/components/lume/workspace-context';

type Feedback = { open: boolean; view: 'form' | 'history' };

export type OfficeShellProps = ShellAccess & {
  userId: string;
  officeId: string;
  officeName: string;
  person: Person;
  /** The Lume's panel, mounted once and kept while it is collapsed. */
  lume: ReactNode;
  /** A computer's header for a place the conversation opened in the right panel (documents bring their own). */
  canvasBar?: ReactNode;
  children: ReactNode;
};

const subscribeMobile = (listener: () => void) => {
  const media = window.matchMedia('(max-width: 767px)');
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
};

/**
 * On a computer the sidebar runs down the left. Beside it the conversation fills the window
 * (`focused`), shares it with a document in a panel on its right (`floating`), or folds away while a
 * module page or a full-page document takes the window (`collapsed`). On a phone a top bar takes the
 * sidebar's place: its menu opens the same sidebar in a sheet, and the conversation or the canvas
 * fills the screen under it. The chrome shares the workspace controller and keeps the chat mounted.
 */
export function OfficeShell({ person, platformAdmin, whatsappEnabled, adsEnabled, lume, canvasBar, children }: OfficeShellProps) {
  const pathname = usePathname();
  const access = useMemo<ShellAccess>(() => ({ platformAdmin, whatsappEnabled, adsEnabled }), [platformAdmin, whatsappEnabled, adsEnabled]);
  const { shell } = useRedesignShellState();
  const [sidebarCollapsed, setSidebarCollapsed] = useSidebarCollapsed();
  const reopen = useRef<HTMLButtonElement>(null), collapse = useRef<HTMLButtonElement | null>(null);
  const state = useLumeState();
  const mobile = useSyncExternalStore(subscribeMobile, () => window.matchMedia('(max-width: 767px)').matches, () => false);
  const row = useRef<HTMLDivElement>(null), slot = useRef<HTMLDivElement>(null), aside = useRef<HTMLElement>(null), toggle = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLElement>(null);
  const motion = useMemo<PanelMotionRefs>(() => ({ row, slot, panel: aside, toggle, canvas }), []);
  usePanelMotion(state.mode, mobile, motion);
  const [rightSurface, setRightSurface] = useState<RightSurface>('sig');
  const previousMode = useRef(state.mode);
  useEffect(() => {
    const from = previousMode.current;
    previousMode.current = state.mode;
    if (from === 'collapsed' && state.mode !== 'collapsed') setRightSurface('sig');
  }, [state.mode]);
  // The right sheet's width on a computer, once the person drags the line between it and the workspace.
  const [panelWidth, setPanelWidth] = useStoredWidth('lume-panel');
  const [rowWidth, setRowWidth] = useState(1280);
  useEffect(() => {
    const node = row.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setRowWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const { navigate, controller } = useLumeWorkspace();
  function interceptLink(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const anchor = event.target instanceof Element ? event.target.closest('a') : null;
    if (!anchor || !anchor.closest('#main-content') || anchor.hasAttribute('download') || anchor.target && anchor.target !== '_self') return;
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin || url.hash) return;
    const href = canonicalCanvasHref(url.pathname + url.search);
    if (!href) return;
    event.preventDefault(); event.stopPropagation();
    void navigate(url.pathname + url.search);
  }
  const unread = useUnreadNotifications();
  const { logout, pending, error, confirmDiscard, setConfirmDiscard } = useLogout();
  const [search, setSearch] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>({ open: false, view: 'form' });
  const opener = useRef<HTMLElement | null>(null);
  useQueryOpener('feedback', 'relatos', () => setFeedback({ open: true, view: 'history' }));
  useQueryOpener('notificacoes', '1', () => setNotifications(true));

  const { panel, setPanel, open } = shell;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      const key = event.key.toLowerCase();
      if (key === 'k') { event.preventDefault(); setSearch((value) => !value); }
      if (key === 'j') { event.preventDefault(); setPanel(panel === 'collapsed' ? 'open' : 'collapsed'); }
      if (key === ',') { event.preventDefault(); open(lumeProfilePages.settings.href, lumeProfilePages.settings.label); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panel, setPanel, open]);

  const restoreFocus = () => {
    const from = opener.current;
    if (from?.isConnected && from.offsetParent !== null) from.focus();
    else document.getElementById('main-content')?.focus();
  };
  const showSurface = (surface: RightSurface) => { setRightSurface(surface); if (state.mode === 'collapsed') shell.setPanelMode('floating'); };
  const hidePanel = () => shell.setPanelMode('collapsed');
  function openNotifications(from: HTMLElement) { opener.current = from; setNotifications(true); }
  function openFeedback(from: HTMLElement) { opener.current = from; setFeedback({ open: true, view: 'form' }); }

  return (
    <ShellContext value={shell}>
      <TooltipProvider>
      <div onClickCapture={interceptLink} data-lume-shell data-mode={state.mode} data-mobile-surface={state.mobile} className="lume-workspace relative flex h-dvh min-h-0 flex-col overflow-hidden bg-background text-foreground"
        style={panelWidth ? { ['--lume-panel-width' as string]: `${panelWidth}px` } : undefined}>
        <a href="#main-content" onClick={event => {
          event.preventDefault();
          // The conversation alone in the centre is the content; otherwise the canvas is.
          const focused = controller.getSnapshot().mode === 'focused';
          if (!focused) controller.dispatch({ type: 'mobile', mobile: 'canvas' });
          requestAnimationFrame(() => (focused ? document.querySelector<HTMLElement>('#lume-panel textarea') ?? document.getElementById('lume-panel') : document.getElementById('main-content'))?.focus());
        }} className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:border focus:border-border focus:bg-popover focus:px-4 focus:py-2">Ir para o conteúdo</a>
        <PhoneBar access={access} person={person} unread={unread} pending={pending} onSearch={() => setSearch(true)}
          onNotifications={openNotifications} onFeedback={openFeedback} onLogout={() => void logout()} />
        <OfficeTopbar sidebarCollapsed={sidebarCollapsed} collapseRef={collapse} expandRef={reopen}
          onCollapse={() => { setSidebarCollapsed(true); requestAnimationFrame(() => reopen.current?.focus()); }}
          onExpand={() => { setSidebarCollapsed(false); requestAnimationFrame(() => collapse.current?.focus()); }}
          rightSurface={rightSurface} panelMode={state.mode} activity={shell.activity} unread={unread}
          onSearch={() => setSearch(true)} onNotifications={openNotifications}
          onShowSurface={showSurface} onHidePanel={hidePanel} sigRef={toggle} />
        <div className="flex min-h-0 flex-1">
        <OfficeSidebar access={access} person={person} unread={unread} pending={pending} collapsed={sidebarCollapsed}
          panel={state.mode === 'collapsed' ? 'collapsed' : 'open'} activity={shell.activity} onPanel={setPanel}
          onCollapse={() => { setSidebarCollapsed(true); requestAnimationFrame(() => reopen.current?.focus()); }}
          onSearch={() => setSearch(true)} onNotifications={openNotifications} onFeedback={openFeedback} onLogout={() => void logout()}
          toggleRef={toggle} collapseRef={collapse} expandRef={reopen}
          onExpand={() => { setSidebarCollapsed(false); requestAnimationFrame(() => collapse.current?.focus()); }} />
        <div ref={row} className="relative flex min-h-0 min-w-0 flex-1">
          <section ref={canvas} tabIndex={-1} aria-label="Canvas do escritório"
            className="lume-canvas relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-background outline-none">
            {canvasBar}
            {error && <p role="alert" className="border-b border-border px-4 py-2 text-[13px] text-destructive">{error}</p>}
            <main id="main-content" tabIndex={-1} className="lume-canvas-content canvas-scroll flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-color:var(--border-strong)_transparent] [scrollbar-width:thin]">
              {children}
            </main>
          </section>
          <ResizeHandle label="Largura do painel do Sig" className="lume-panel-resize hidden w-2.5 md:flex" resizes="before"
            min={360} max={Math.max(360, Math.round(rowWidth * 0.55))} value={panelWidth}
            measure={() => aside.current?.getBoundingClientRect().width ?? slot.current?.getBoundingClientRect().width ?? 0} onResize={setPanelWidth} onReset={() => setPanelWidth(null)} />
          <div ref={slot} className="lume-panel-slot relative z-[2] flex h-full w-full flex-none">
            <aside ref={aside} id="lume-panel" aria-label={rightSurface === 'inbox' ? 'Entrada' : 'Sig'} tabIndex={-1} inert={shell.panel === 'collapsed'}
              className="lume-panel relative flex h-full w-full flex-none flex-col overflow-hidden bg-background outline-none">
              <div className={cn('flex min-h-0 flex-1 flex-col', rightSurface !== 'sig' && 'hidden')}>
                {lume}
              </div>
              {rightSurface === 'inbox' && (
                <InboxPanel active={rightSurface === 'inbox' && state.mode !== 'collapsed'} onSwitchToSig={() => setRightSurface('sig')} />
              )}
            </aside>
          </div>
        </div>
        </div>
      </div>
      </TooltipProvider>
      <SearchDialog open={search} onOpenChange={setSearch} access={access} />
      <NotificationPanel open={notifications} onOpenChange={setNotifications} onCloseFocus={restoreFocus} />
      <FeedbackDialog open={feedback.open} initialView={feedback.view} pathname={pathname}
        onOpenChange={(open) => setFeedback((current) => ({ ...current, open }))} onCloseFocus={restoreFocus} />
      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sair sem salvar?</AlertDialogTitle>
            <AlertDialogDescription>Não foi possível salvar suas alterações. Se sair agora, os rascunhos não salvos serão descartados e sua conta sairá de todos os dispositivos.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Continuar editando</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" variant="destructive" onClick={() => void logout(true)}>Sair sem salvar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ShellContext>
  );
}
