'use client';

import { usePathname } from '@/components/lume/canvas-navigation';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { FeedbackDialog } from '@/components/feedback-dialog';
import { NotificationPanel } from '@/components/notification-panel';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import type { Person } from './account-menu';
import { OfficeSidebar, SIDEBAR_ID, useSidebarCollapsed } from './office-sidebar';
import type { LauncherAccess } from './launcher';
import { usePanelMotion, type PanelMotionRefs } from './panel-motion';
import { PhoneDock, PhoneHeader } from './phone-canvas';
import { SearchDialog } from './search-dialog';
import { ResizeHandle, useStoredWidth } from '@/components/ui/resize-handle';
import { Hint, TooltipProvider } from '@/components/ui/tooltip';
import { SidebarSimpleIcon } from '@/components/ui/icons';
import { lumeProfilePages } from '@/lib/navigation';
import { ShellContext } from './shell-context';
import { useLogout, useQueryOpener, useSessionWatch, useUnreadNotifications } from './use-office-chrome';
import { useRedesignShellState } from '@/components/lume/redesign-shell-state';
import { canonicalCanvasHref } from '@/lib/lume-workspace';
import { useLumeWorkspace } from '@/components/lume/workspace-context';
import { useLumeState } from '@/components/lume/workspace-context';

type Feedback = { open: boolean; view: 'form' | 'history' };

export type OfficeShellProps = LauncherAccess & {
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
 * module page or a full-page document takes the window (`collapsed`). On a phone the bottom bar takes
 * the sidebar's place. The chrome shares the workspace controller and keeps the chat mounted.
 */
export function OfficeShell({ person, platformAdmin, whatsappEnabled, adsEnabled, lume, canvasBar, children }: OfficeShellProps) {
  const pathname = usePathname();
  const access = useMemo<LauncherAccess>(() => ({ platformAdmin, whatsappEnabled, adsEnabled }), [platformAdmin, whatsappEnabled, adsEnabled]);
  const { shell } = useRedesignShellState();
  const [sidebarCollapsed, setSidebarCollapsed] = useSidebarCollapsed();
  const reopen = useRef<HTMLButtonElement>(null), collapse = useRef<HTMLButtonElement | null>(null);
  const state = useLumeState();
  const mobile = useSyncExternalStore(subscribeMobile, () => window.matchMedia('(max-width: 767px)').matches, () => false);
  const row = useRef<HTMLDivElement>(null), slot = useRef<HTMLDivElement>(null), aside = useRef<HTMLElement>(null), toggle = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLElement>(null);
  const motion = useMemo<PanelMotionRefs>(() => ({ row, slot, panel: aside, toggle, canvas }), []);
  usePanelMotion(state.mode, mobile, motion);
  // The document panel's width on a computer, once the person drags the line between it and the conversation.
  const [documentWidth, setDocumentWidth] = useStoredWidth('lume-document');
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
  useSessionWatch();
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
  function openNotifications(from: HTMLElement) { opener.current = from; setNotifications(true); }
  function openFeedback(from: HTMLElement) { opener.current = from; setFeedback({ open: true, view: 'form' }); }

  return (
    <ShellContext value={shell}>
      <TooltipProvider>
      <div onClickCapture={interceptLink} data-lume-shell data-mode={state.mode} data-mobile-surface={state.mobile} className="lume-workspace relative flex h-dvh min-h-0 flex-col overflow-hidden bg-background text-foreground"
        style={documentWidth ? { ['--lume-document-width' as string]: `${documentWidth}px` } : undefined}>
        <a href="#main-content" onClick={event => {
          event.preventDefault();
          // The conversation alone in the centre is the content; otherwise the canvas is.
          const focused = controller.getSnapshot().mode === 'focused';
          if (!focused) controller.dispatch({ type: 'mobile', mobile: 'canvas' });
          requestAnimationFrame(() => (focused ? document.querySelector<HTMLElement>('#lume-panel textarea') ?? document.getElementById('lume-panel') : document.getElementById('main-content'))?.focus());
        }} className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:border focus:border-border focus:bg-popover focus:px-4 focus:py-2">Ir para o conteúdo</a>
        <div className="flex min-h-0 flex-1">
        <OfficeSidebar access={access} person={person} unread={unread} pending={pending} collapsed={sidebarCollapsed}
          panel={state.mode === 'collapsed' ? 'collapsed' : 'open'} activity={shell.activity} onPanel={setPanel}
          onCollapse={() => { setSidebarCollapsed(true); requestAnimationFrame(() => reopen.current?.focus()); }}
          onSearch={() => setSearch(true)} onNotifications={openNotifications} onFeedback={openFeedback} onLogout={() => void logout()}
          toggleRef={toggle} collapseRef={collapse} />
        {sidebarCollapsed && <div className="hidden flex-none pt-2.5 pl-2.5 md:block">
          <Hint label="Mostra a barra lateral, com a navegação e as conversas recentes." side="right">
            <button ref={reopen} type="button" aria-label="Mostrar a barra lateral" aria-expanded="false" aria-controls={SIDEBAR_ID}
              onClick={() => { setSidebarCollapsed(false); requestAnimationFrame(() => collapse.current?.focus()); }}
              className="grid size-8 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              <SidebarSimpleIcon className="size-4" aria-hidden="true" />
            </button>
          </Hint>
        </div>}
        <div ref={row} className="relative flex min-h-0 flex-1 md:pt-2.5 md:pb-2.5">
          <div ref={slot} className="lume-panel-slot relative z-[2] flex h-full w-full flex-none md:ml-2.5">
            <aside ref={aside} id="lume-panel" aria-label="Lume" tabIndex={-1} inert={shell.panel === 'collapsed'}
              onKeyDown={event => {
                // Esc folds the phone's composer back into the bar; menus opened from it close on their own.
                if (event.key !== 'Escape' || event.defaultPrevented || shell.panel !== 'prompt' || !event.currentTarget.contains(event.target as Node)) return;
                event.preventDefault(); setPanel('collapsed');
              }}
              className="lume-panel relative flex h-full w-full flex-none flex-col overflow-hidden bg-background outline-none md:glass md:rounded-4xl">
              {lume}
            </aside>
          </div>
          <ResizeHandle label="Largura do painel do documento" className="lume-panel-resize hidden w-2.5 md:flex" resizes="after"
            min={400} max={Math.max(420, rowWidth - 400)} value={documentWidth}
            measure={() => canvas.current?.getBoundingClientRect().width ?? 0} onResize={setDocumentWidth} onReset={() => setDocumentWidth(null)} />
          <section ref={canvas} tabIndex={-1} aria-label="Canvas do escritório"
            className="lume-canvas relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-background outline-none md:glass md:mr-2.5 md:rounded-4xl">
            {canvasBar}
            <PhoneHeader />
            {error && <p role="alert" className="border-b border-border px-4 py-2 text-[13px] text-destructive">{error}</p>}
            <main id="main-content" tabIndex={-1} className="lume-canvas-content canvas-scroll flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-color:var(--border-strong)_transparent] [scrollbar-width:thin]">
              {children}
            </main>
            <PhoneDock access={access} person={person} unread={unread} pending={pending} onSearch={() => setSearch(true)}
              onNotifications={openNotifications} onFeedback={openFeedback} onLogout={() => void logout()} />
          </section>
        </div>
        </div>
      </div>
      </TooltipProvider>
      <SearchDialog open={search} onOpenChange={setSearch} access={access} places={state.tabs} />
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
