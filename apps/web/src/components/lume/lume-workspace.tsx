'use client';

import { SIGN_IN_PATH } from "@/lib/access-paths";
import { documentKey } from '@/lib/document-ref';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AiDataNotice } from '@/components/legal-gate';
import { LumeLogo } from '@/components/lume-logo';
import { CanvasLoading } from './canvas-loading';
import { useDocumentDrafts } from '@/components/document/document-drafts-provider';
import { authClient } from '@/lib/auth-client';
import type { Modalities } from '@/lib/ai-modalities';
import { CanvasResourceReadError, canonicalCanvasHref, destinationMode, isDocumentHref, localModuleResource, LumeWorkspaceController, MAX_PLACES, openPanelMode, resourceKey, restoreTabHrefs, tabStorageKey, withConversation, type CanvasResource, type PanelMode, type ResourceAccess } from '@/lib/lume-workspace';
import { isExtraModule } from '@/lib/navigation';
import { recordSessionVerified, resetSessionVerification, shouldVerifySession } from '@/lib/query/session-activity';
import { WorkspaceContext, type CanvasLayout, type WorkspaceActions } from './workspace-context';
import type { WorkspaceMenuProps } from './workspace-menu';
import { OfficeShell } from '@/components/shell/office-shell';
import { CanvasHost, CanvasRegistry, CanvasFailure, canvasViewKey, type CanvasLeaf } from './canvas-host';
import { registerWorkspaceNavigator } from './canvas-navigation';
import { ConversationBridge, ConversationBridgeContext } from './conversation-bridge';

const subscribeMobile = (listener: () => void) => {
  const media = window.matchMedia('(max-width: 767px)');
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
};
const isMobile = () => window.matchMedia('(max-width: 767px)').matches;

const PRUNE_COOLDOWN_MS = 15_000;
const MESSAGE_CACHE_PREFIX = 'k5.conversation.messages.';

let clearLoadedChatCache: ((identityKey: string) => void) | null = null;

function clearIdentityChatCache(identityKey: string) {
  if (clearLoadedChatCache) {
    clearLoadedChatCache(identityKey);
    return;
  }
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(MESSAGE_CACHE_PREFIX + identityKey + ':')) sessionStorage.removeItem(key);
    }
  } catch {}
}

const AgentChat = dynamic(
  () => import('@/components/agent-chat').then(m => {
    clearLoadedChatCache = m.clearIdentityChatCache;
    return m.AgentChat;
  }),
  {
    ssr: false,
    loading: () => (
      <div className="grid flex-1 place-items-center text-sm text-muted-foreground" role="status" aria-live="polite" aria-busy="true">
        Carregando conversa…
      </div>
    ),
  },
);

function useNavigationSession(href: string) {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    const verify = () => {
      if (!shouldVerifySession()) return;
      void authClient.getSession().then(({ data, error }) => {
        if (!live || error) return;
        if (data) { recordSessionVerified(); return; }
        resetSessionVerification();
        window.dispatchEvent(new Event('lume:session-ended'));
        router.replace(SIGN_IN_PATH);
        router.refresh();
      }).catch(() => {});
    };
    verify();
    const onVisible = () => { if (document.visibilityState === 'visible') verify(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { live = false; document.removeEventListener('visibilitychange', onVisible); };
  }, [href, router]);
}

export function LumeWorkspace({ identity, aiNoticeAccepted, modalities, children, ...menu }: WorkspaceMenuProps & {
  identity: { userId: string; officeId: string };
  aiNoticeAccepted: boolean;
  modalities: Modalities;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const href = canonicalCanvasHref(pathname + (params.size ? `?${params}` : '')) ?? '/app/command-center';
  // An address that names the conversation (`?conversationId=`, or the old `?lume=1`) opens with it on
  // screen: alone in the centre, or beside a document. Any other address, Início included, opens its page.
  const [controller] = useState(() => {
    const chat = params.has('conversationId') || params.get('lume') === '1';
    return new LumeWorkspaceController(href, chat && !isDocumentHref(href) ? 'chat' : 'canvas',
      chat ? openPanelMode(href) : 'collapsed');
  });
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  // The panel's conversations, shared with the sidebar's Recentes.
  const [conversations] = useState(() => new ConversationBridge(aiNoticeAccepted));
  useEffect(() => { conversations.setAccepting(aiNoticeAccepted); }, [conversations, aiNoticeAccepted]);
  const conversationList = useSyncExternalStore(conversations.subscribe, conversations.getSnapshot, conversations.getSnapshot);
  const mobile = useSyncExternalStore(subscribeMobile, isMobile, () => false);
  const [conversationIntent, setConversationIntent] = useState<WorkspaceActions['conversationIntent']>(() => {
    const id = params.get('conversationId');
    return id ? { id, serial: 1 } : null;
  });
  // The conversation the address asked for, until the chat selects it (or settles on another).
  const awaited = useRef<{ id: string; from: string | null } | null>(conversationIntent ? { id: conversationIntent.id, from: null } : null);
  const requestConversation = useCallback((id: string) => {
    awaited.current = { id, from: conversations.getSnapshot().selectedId };
    setConversationIntent(value => ({ id, serial: (value?.serial ?? 0) + 1 }));
  }, [conversations]);
  // The last place that is not a document: closing a document's panel returns the conversation over it.
  const lastPlace = useRef(isDocumentHref(href) ? '/app/command-center' : href);
  useEffect(() => { if (!isDocumentHref(state.href)) lastPlace.current = state.href; }, [state.href]);
  // The document the person widened from the right panel to the whole area.
  const [maximized, setMaximized] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [restored, setRestored] = useState(false);
  const { saveOpen, drafts, invalidate: invalidateDraft } = useDocumentDrafts();
  const [leaves, setLeaves] = useState<CanvasLeaf[]>([]);
  const [activeView, setActiveView] = useState<string | null>(null);
  const leavesRef = useRef(leaves);
  // A quiet intent refreshes a canvas already on screen: no loading line, and a failure keeps it as it is.
  const intent = useRef<{ href: string; nonce: string; serial: number; access?: ResourceAccess; quiet?: boolean } | null>(null);
  const serial = useRef(0);
  const completion = useRef<((success: boolean) => void) | null>(null);
  const finishNavigation = useCallback((success: boolean) => {
    const resolve = completion.current;
    completion.current = null;
    resolve?.(success);
  }, []);
  // The destination being opened. Until it is authorized and the open document saved, the view
  // being left stays usable under a quiet "Abrindo…"; then its skeleton takes the canvas. A
  // destination `inPlace` is the screen on view with other filters or another page: it stays on
  // screen and only its pending region dims until the new content replaces it.
  const [loading, setLoading] = useState<{ href: string; opening: boolean; inPlace?: boolean } | false>(false);
  const [expired, setExpired] = useState(false);
  const expiredRef = useRef(false);
  const sender = useRef<((text: string) => void) | null>(null);
  const senderWaiters = useRef<Array<() => void>>([]);
  // The route's metadata titles the window only on a server navigation; a client switch restores it.
  const titles = useRef(new Map<string, string>());

  const storageKey = tabStorageKey(identity.userId, identity.officeId);

  useNavigationSession(href);
  useEffect(() => {
    const clear = () => {
      if (expiredRef.current) return;
      expiredRef.current = true; ++serial.current; intent.current = null;
      finishNavigation(false);
      leavesRef.current = []; setLeaves([]); setExpired(true); drafts.clear();
      clearIdentityChatCache(identity.userId + ':' + identity.officeId);
      router.replace(SIGN_IN_PATH); router.refresh();
    };
    window.addEventListener('lume:session-ended', clear);
    return () => { window.removeEventListener('lume:session-ended', clear); };
  }, [drafts,finishNavigation,identity.userId,identity.officeId,router]);
  useEffect(() => () => clearIdentityChatCache(identity.userId + ':' + identity.officeId), [identity.userId,identity.officeId]);

  const clearRevokedDrafts = useCallback((previousTabs: CanvasResource[], resource: CanvasResource | null) => {
    const retained = controller.getSnapshot().tabs;
    for (const tab of previousTabs) if (tab.kind === 'document' && !retained.some(current => resourceKey(current) === resourceKey(tab))) invalidateDraft(documentKey(tab.document));
    if (resource?.kind === 'document') invalidateDraft(documentKey(resource.document));
  }, [controller, invalidateDraft]);

  const invalidateResource = useCallback((access: ResourceAccess) => {
    const previousTabs = controller.getSnapshot().tabs;
    if (controller.invalidateResource(access)) clearRevokedDrafts(previousTabs, access.resource);
  }, [controller, clearRevokedDrafts]);

  const lastPrunedAt = useRef(0);

  const resolveResource = useCallback(async (requested: string, remember = true) => {
    const target = canonicalCanvasHref(requested);
    if (!target) throw new Error('Destino inválido para o canvas.');
    const previousTabs = controller.getSnapshot().tabs;
    const local = localModuleResource(target);
    const result = await controller.resolveResource(target, async () => {
      if (local) return local;
      const response = await fetch(`/api/canvas/resource?href=${encodeURIComponent(target)}`, { cache: 'no-store' });
      if (!response.ok) throw new CanvasResourceReadError(response.status);
      return ((await response.json()) as { resource: CanvasResource }).resource;
    }, remember).catch(cause => {
      if (cause instanceof CanvasResourceReadError && cause.status === 401) { resetSessionVerification(); window.dispatchEvent(new Event('lume:session-ended')); router.replace(SIGN_IN_PATH); router.refresh(); }
      throw cause;
    });
    if (result.status === 'revoked') {
      clearRevokedDrafts(previousTabs, result.resource);
      throw new CanvasResourceReadError(404);
    }
    return result.status === 'authorized' ? result.resource : null;
  }, [controller, clearRevokedDrafts, router]);

  /** Asks the server again about open dynamic tabs and selected sources, and drops what it now denies. */
  const pruneRevoked = useCallback(async (tabs: readonly { href: string }[]) => {
    const dynamicTabs = tabs.filter(tab => !localModuleResource(tab.href));
    const selected = controller.getSnapshot().sources;
    if (!dynamicTabs.length && !selected.documentIds.length && !(selected.caseId && selected.researchReferenceIds.length)) return;
    const now = Date.now();
    if (now - lastPrunedAt.current < PRUNE_COOLDOWN_MS) return;
    lastPrunedAt.current = now;
    const denied = (cause: unknown) => cause instanceof CanvasResourceReadError && (cause.status === 403 || cause.status === 404);
    try {
      await Promise.all(dynamicTabs.map(async tab => {
        try { await resolveResource(tab.href, false); }
        catch (cause) { if (!denied(cause)) throw cause; }
      }));
      const documents = await Promise.all(selected.documentIds.map(async id => {
        try { return await resolveResource(`/app/vault/files/${encodeURIComponent(id)}`, false) ? id : null; }
        catch (cause) { if (denied(cause)) return null; throw cause; }
      }));
      let references = selected.researchReferenceIds;
      if (selected.caseId && references.length) {
        const response = await fetch(`/api/research/cases/${encodeURIComponent(selected.caseId)}/references`, {cache:'no-store'});
        if (response.ok) {
          const body = await response.json() as {references:{id:string}[]};
          references = references.filter(id => body.references.some(item => item.id === id));
        } else if (response.status === 403 || response.status === 404) references = [];
        else return;
      }
      // Sources the person changed meanwhile are newer than this check and stay as they are.
      if (controller.getSnapshot().sources === selected) controller.dispatch({type:'sources',sources:{...selected,documentIds:documents.filter((id): id is string => id !== null),researchReferenceIds:references}});
    } catch {
      // A network or server failure keeps the tabs and sources; the next navigation checks again.
    }
  }, [controller, resolveResource]);

  const activate = useCallback(async (requested: string, navigation?: number, replace = false, beside = false) => {
    finishNavigation(false);
    const requestSerial = ++serial.current;
    const origin = controller.getSnapshot();
    titles.current.set(canvasViewKey(origin.href), document.title);
    const canonical = canonicalCanvasHref(requested);
    const requestedUrl = new URL(requested, window.location.origin);
    // The layout the destination opens in (see `destinationMode`). Another view of the place on screen
    // keeps the layout; on a phone the conversation counts as on screen unless the canvas shows.
    const conversation = requestedUrl.searchParams.get('conversationId');
    const showChat = Boolean(conversation) || requestedUrl.searchParams.get('lume') === '1';
    const current: PanelMode = isMobile() ? (origin.mobile === 'canvas' ? 'collapsed' : openPanelMode(origin.href)) : origin.mode;
    const samePlace = Boolean(canonical) && new URL(canonical!, window.location.origin).pathname === new URL(origin.href, window.location.origin).pathname;
    const nextMode = samePlace && !showChat ? current : destinationMode(current, canonical ?? requested, { conversation: showChat, beside });
    controller.dispatch({ type: 'mode', mode: nextMode });
    // On a phone, a place the Lume opens while it works waits behind the conversation on screen.
    const waits = isMobile() && navigation !== undefined && origin.mobile !== 'canvas';
    // An address that names the conversation opens on it, unless it is a document's, which fills the screen.
    const surface = waits ? origin.mobile : nextMode === 'focused' || (showChat && !isDocumentHref(canonical ?? requested)) ? 'chat' : 'canvas';
    controller.dispatch({ type: 'mobile', mobile: surface });
    if (conversation) requestConversation(conversation);
    // The destination's address names the conversation that stays on screen.
    const chatShown = isMobile() ? surface !== 'canvas' : nextMode !== 'collapsed';
    const named = conversation ?? (chatShown ? conversations.getSnapshot().selectedId : null);
    // When the person moves to another place whose canvas is mounted, it shows at once, with no loading
    // state, and then refreshes in place from the server. A revoked place closes as before. Reloading the
    // place on screen and the places the Lume opens keep the navigation below.
    const retained = navigation === undefined && canonical && canonical !== origin.href && origin.revokedHref !== canonical
      && !['feedback', 'notificacoes'].some(key => requestedUrl.searchParams.has(key))
      ? leavesRef.current.find(leaf => leaf.href === canonical) : undefined;
    if (retained) {
      intent.current = null; setLoading(false);
      const localRetained = localModuleResource(retained.href);
      const instantModule = Boolean(localRetained && localRetained.kind === 'module' && !isExtraModule(localRetained.slug));
      // Dynamic resources (cases, documents, files) and gated/extra modules confirm access with the
      // server before showing again. Standard mounted modules switch immediately (< 16 ms) and rely
      // on TanStack Query for background data freshness without forcing an RSC layout roundtrip.
      if (!instantModule) {
        let checked: CanvasResource | null;
        try { checked = await resolveResource(retained.href, false); }
        catch (cause) {
          if (requestSerial === serial.current) setError(cause instanceof Error ? cause.message : 'Não foi possível abrir o recurso.');
          return false;
        }
        if (!checked || requestSerial !== serial.current || resourceKey(checked) !== resourceKey(retained.resource)) return false;
      }
      const access = controller.captureResourceAccess(retained.resource);
      if (!await saveOpen()) {
        if (requestSerial === serial.current) setError('Salve ou resolva o conflito do documento antes de abrir outro recurso.');
        return false;
      }
      if (requestSerial !== serial.current || !leavesRef.current.includes(retained) || !controller.isResourceAccessCurrent(access)) return false;
      setError('');
      setActiveView(canvasViewKey(retained.href));
      const title = titles.current.get(canvasViewKey(retained.href));
      if (title) document.title = title;
      // The open tab keeps the name its view gave it since the canvas was published.
      const resource = controller.getSnapshot().tabs.find(tab => tab.href === retained.href && resourceKey(tab) === resourceKey(retained.resource)) ?? retained.resource;
      controller.dispatch({ type: 'destination', href: retained.href, resource, mobile: controller.getSnapshot().mobile });
      controller.dispatch({ type: 'authorized', resource });
      // A null state lets Next and vinext sync usePathname/useSearchParams without a navigation.
      if (canonicalCanvasHref(window.location.pathname + window.location.search) !== retained.href) {
        const address = withConversation(retained.href, named);
        if (replace) window.history.replaceState(null, '', address);
        else window.history.pushState(null, '', address);
      }
      if (!instantModule) {
        const nonce = crypto.randomUUID();
        intent.current = { href: retained.href, nonce, serial: requestSerial, access: controller.captureResourceAccess(resource), quiet: true };
        const refresh = new URL(retained.href, window.location.origin);
        if (named) refresh.searchParams.set('conversationId', named);
        refresh.searchParams.set('__canvas', nonce);
        router.replace(refresh.pathname + refresh.search, { scroll: false });
      }
      return true;
    }
    const nonce = crypto.randomUUID();
    intent.current = { href: canonical ?? requested, nonce, serial: requestSerial };
    const inPlace = Boolean(canonical) && canvasViewKey(canonical!) === canvasViewKey(origin.href)
      && leavesRef.current.some(leaf => leaf.href === origin.href);
    setLoading({ href: canonical ?? requested, opening: false, inPlace });
    const started = navigation ?? origin.navigation;
    const canContinue = () => {
      const current = controller.getSnapshot();
      return controller.canPresentResult(started) || navigation === undefined && current.href === origin.href
        && current.revokedHref === origin.href;
    };
    try {
      const resource = await resolveResource(requested, false);
      if (!resource || requestSerial !== serial.current || !canContinue()) {
        if (requestSerial === serial.current) { intent.current = null; setLoading(false); }
        return false;
      }
      // The other tabs and the selected sources are checked again in the background: a denial still
      // closes its tab and drops its source (the controller ignores results older than a newer
      // authorization), but the destination no longer waits one round trip per tab before opening.
      void pruneRevoked(origin.tabs.filter(tab => resourceKey(tab) !== resourceKey(resource)));
      if (!await saveOpen()) throw new Error('Salve ou resolva o conflito do documento antes de abrir outro recurso.');
      if (requestSerial !== serial.current || !canContinue()) { if (requestSerial === serial.current) { intent.current = null; setLoading(false); } return false; }
      setError('');
      intent.current = { href: resource.href, nonce, serial: requestSerial, access: controller.captureResourceAccess(resource) };
      setLoading({ href: resource.href, opening: !inPlace, inPlace });
      const target = new URL(resource.href, window.location.origin);
      for (const key of ['conversationId', 'lume', 'feedback', 'notificacoes']) {
        const value = requestedUrl.searchParams.get(key);
        if (value !== null) target.searchParams.set(key, value);
      }
      if (named) target.searchParams.set('conversationId', named);
      if (requestedUrl.pathname === '/app/agents') target.searchParams.set('lume', '1');
      target.searchParams.set('__canvas', nonce);
      // Republishing a framework navigation must not pull the browser back once a newer one has started.
      if (replace && canonicalCanvasHref(window.location.pathname + window.location.search) !== canonicalCanvasHref(requested)) {
        intent.current = null; setLoading(false);
        return false;
      }
      const committed = new Promise<boolean>(resolve => { completion.current = resolve; });
      if (replace) router.replace(target.pathname + target.search, { scroll: false });
      else router.push(target.pathname + target.search, { scroll: false });
      return await committed;
    } catch (cause) {
      if (requestSerial === serial.current) {
        finishNavigation(false);
        intent.current = null;
        setLoading(false);
        setError(cause instanceof Error ? cause.message : 'Não foi possível abrir o recurso.');
        if (replace) router.replace(origin.href, { scroll: false });
      }
      return false;
    }
  }, [controller, conversations, finishNavigation, pruneRevoked, requestConversation, resolveResource, router, saveOpen]);
  const navigate = useCallback((requested: string) => activate(requested), [activate]);
  useEffect(() => registerWorkspaceNavigator(navigate), [navigate]);
  const loadFailed = useCallback(() => {
    if (!intent.current) return;
    const quiet = intent.current.quiet;
    ++serial.current; intent.current = null;
    finishNavigation(false);
    setLoading(false);
    if (!quiet) setError('Não foi possível abrir a tela. O conteúdo anterior foi preservado.');
    router.replace(controller.getSnapshot().href, { scroll: false });
  }, [controller, finishNavigation, router]);
  const openResource = useCallback(async (requested: string, navigation?: number, beside = false) => {
    if (navigation === undefined) { await activate(requested, undefined, false, beside); return; }
    try {
      const resource = await resolveResource(requested, false);
      if (!resource) return;
      const current = controller.getSnapshot();
      if (current.tabs.length >= 20 && drafts.hasUnsaved() && !current.tabs.some(tab => resourceKey(tab) === resourceKey(resource))) return;
      controller.dispatch({ type: 'tab', resource });
      if (controller.canPresentResult(navigation) && !intent.current) await activate(resource.href, navigation, false, beside);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível abrir o recurso.');
    }
  }, [activate, controller, drafts, resolveResource]);
  useLayoutEffect(() => {
    const pending = intent.current;
    if (leavesRef.current.length && href !== controller.getSnapshot().href
      && (!pending || pending.quiet && pending.href !== href)) {
      // The browser's own address, so a conversation named in it (back and forward) shows again.
      const address = window.location.pathname + window.location.search;
      void activate(canonicalCanvasHref(address) === href ? address : href, undefined, true);
    }
  }, [activate, controller, href]);
  const publish = useCallback((leaf: CanvasLeaf) => {
    if (expiredRef.current) return;
    const pending = intent.current;
    if (pending ? pending.href !== leaf.href || pending.nonce !== leaf.nonce
      : leaf.href !== canonicalCanvasHref(window.location.pathname + window.location.search)) return;
    if (pending?.access && !controller.isResourceAccessCurrent(pending.access)) { loadFailed(); return; }
    if (!pending && leavesRef.current.length && leaf.href !== controller.getSnapshot().href) {
      void activate(leaf.href, undefined, true);
      return;
    }
    const generation = serial.current;
    void (async () => {
      if (!await saveOpen()) {
        if (generation !== serial.current) return;
        setError('Não foi possível salvar o documento. Suas alterações continuam no editor.');
        intent.current = null; finishNavigation(false); setLoading(false);
        router.replace(controller.getSnapshot().href, { scroll: false });
        return;
      }
      if (generation !== serial.current || leaf.href !== canonicalCanvasHref(window.location.pathname + window.location.search)) return;
      if (pending?.access && !controller.isResourceAccessCurrent(pending.access)) { loadFailed(); return; }
      const key = canvasViewKey(leaf.href);
      let retained = leavesRef.current;
      if (!retained.some(entry => canvasViewKey(entry.href) === key) && retained.length >= MAX_PLACES) {
        if (drafts.hasUnsaved()) {
          setError('Salve seus documentos antes de abrir mais telas.');
          router.replace(controller.getSnapshot().href, { scroll: false });
          intent.current = null; finishNavigation(false);
          setLoading(false);
          return;
        }
        const currentResource = controller.getSnapshot().resource;
        const oldest = retained.find(entry => entry.href !== '/app/command-center' && (!currentResource || resourceKey(entry.resource) !== resourceKey(currentResource)));
        if (!oldest) {
          setError('Feche uma tela antes de abrir mais destinos.');
          intent.current = null; finishNavigation(false);
          setLoading(false); router.replace(controller.getSnapshot().href, {scroll:false}); return;
        }
        if (oldest) { retained = retained.filter(entry => entry !== oldest); controller.dispatch({ type: 'close', key: resourceKey(oldest.resource) }); }
      }
      const next = retained.some(entry => canvasViewKey(entry.href) === key)
        ? retained.map(entry => canvasViewKey(entry.href) === key ? leaf : entry) : [...retained, leaf];
      leavesRef.current = next;
      setLeaves(next);
      setActiveView(key);
      intent.current = null;
      setLoading(false);
      controller.dispatch({ type: 'destination', href: leaf.href, resource: leaf.resource, mobile: controller.getSnapshot().mobile });
      controller.dispatch({ type: 'authorized', resource: leaf.resource });
      finishNavigation(true);
      // The layout was chosen when the navigation started; `conversationId` stays as the conversation's address.
      const url = new URL(window.location.href);
      if (url.searchParams.has('__canvas') || url.searchParams.has('lume')) {
        for (const key of ['__canvas', 'lume']) url.searchParams.delete(key);
        // A null state lets Next and vinext sync usePathname/useSearchParams; their own state object is skipped.
        window.history.replaceState(null, '', url.pathname + url.search);
      }
    })();
  }, [activate, controller, drafts, finishNavigation, loadFailed, router, saveOpen]);


  useLayoutEffect(() => {
    const retained = leavesRef.current.filter(leaf => state.tabs.some(tab => resourceKey(tab) === resourceKey(leaf.resource)));
    for (const leaf of leavesRef.current) if (leaf.resource.kind === 'document' && !retained.some(entry => resourceKey(entry.resource) === resourceKey(leaf.resource))) invalidateDraft(documentKey(leaf.resource.document));
    leavesRef.current = retained;
    setLeaves(retained);
  }, [state.tabs, invalidateDraft]);

  useEffect(() => {
    let cancelled = false;
    let hrefs: string[] = [];
    try { hrefs = restoreTabHrefs(localStorage.getItem(storageKey)); } catch {}
    // The places resolve together but open in their saved order, which the module tabs read as recency.
    // One revoked or reopened while the others resolve keeps what happened to it.
    void Promise.allSettled(hrefs.map(async target => {
      const resource = await resolveResource(target, false);
      return resource ? controller.captureResourceAccess(resource) : null;
    })).then(results => {
      if (cancelled) return;
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value && controller.isResourceAccessCurrent(result.value)) controller.dispatch({ type: 'tab', resource: result.value.resource });
      }
      setRestored(true);
    });
    return () => { cancelled = true; };
  }, [controller, resolveResource, storageKey]);

  useEffect(() => {
    if (!restored) return;
    try { localStorage.setItem(storageKey, JSON.stringify(state.tabs.map(tab => tab.href))); } catch {}
  }, [restored, state.tabs, storageKey]);

  const canvasLayout: CanvasLayout = mobile
    ? (state.mobile === 'canvas' ? (state.mode === 'floating' ? 'panel' : 'page') : 'hidden')
    : state.mode === 'focused' ? 'hidden' : state.mode === 'floating' ? 'panel' : maximized === state.href ? 'maximized' : 'page';

  const closeCanvas = useCallback(async () => {
    const snapshot = controller.getSnapshot();
    // A place the conversation opened beside it stays where it is, behind the conversation.
    if (!isDocumentHref(snapshot.href)) {
      controller.dispatch({ type: 'mode', mode: 'focused' });
      controller.dispatch({ type: 'mobile', mobile: 'chat' });
      return;
    }
    // A document saves (the navigation saves first, and stops on a conflict), leaves the canvas and
    // closes; the conversation returns to the centre over the last place.
    const resource = snapshot.resource;
    const target = new URL(lastPlace.current, window.location.origin);
    const id = conversations.getSnapshot().selectedId;
    if (id) target.searchParams.set('conversationId', id);
    else target.searchParams.set('lume', '1');
    setMaximized(null);
    if (await activate(target.pathname + target.search) && resource?.kind === 'document') controller.dispatch({ type: 'close', key: resourceKey(resource) });
  }, [activate, controller, conversations]);
  const maximizeCanvas = useCallback((value: boolean) => {
    setMaximized(value ? controller.getSnapshot().href : null);
    controller.dispatch({ type: 'mode', mode: value ? 'collapsed' : 'floating' });
  }, [controller]);

  const actions = useMemo<WorkspaceActions>(() => ({
    controller, navigate, openResource, invalidateResource, conversationIntent, canvasLayout, closeCanvas, maximizeCanvas,
    registerSender(send) {
      sender.current = send;
      for (const resolve of senderWaiters.current.splice(0)) resolve();
      return () => { if (sender.current === send) sender.current = null; };
    },
    async ask(request) {
      const resource = controller.getSnapshot().resource;
      if (resource?.kind !== 'document' || documentKey(resource.document) !== documentKey(request.document)) throw new Error('Aguarde o documento carregar antes de pedir à Justisia.');
      if (!sender.current && aiNoticeAccepted) {
        controller.dispatch({ type: 'mode', mode: 'floating' });
        controller.dispatch({ type: 'mobile', mobile: 'chat' });
        await new Promise<void>(resolve => {
          const timer = window.setTimeout(resolve, 10_000);
          senderWaiters.current.push(() => { window.clearTimeout(timer); resolve(); });
        });
      }
      if (!sender.current) throw new Error('Abra uma conversa para pedir à Justisia.');
      // Replies to the comments speak for the whole document, so they carry no excerpt.
      controller.selectExcerpt(request.excerpt ? { document: request.document, excerpt: request.excerpt } : undefined);
      try {
        sender.current(request.instruction);
        controller.dispatch({ type: 'mode', mode: 'floating' });
        controller.dispatch({ type: 'mobile', mobile: 'chat' });
      } catch (cause) { controller.selectExcerpt(undefined); throw cause; }
    },
  }), [aiNoticeAccepted, controller, navigate, openResource, invalidateResource, conversationIntent, canvasLayout, closeCanvas, maximizeCanvas]);

  const chatHidden = mobile ? state.mobile === 'canvas' : state.mode === 'collapsed';
  const [chatOpened, setChatOpened] = useState(() => !chatHidden);
  if (!chatHidden && !chatOpened) setChatOpened(true);
  const canvasHidden = mobile ? state.mobile === 'chat' : state.mode === 'focused';

  // Before AgentChat mounts (e.g. landing on Início with the panel collapsed), load the existing
  // conversation summaries once so "Em andamento" and "Conversas" show real data or their empty
  // state instead of spinning a loading skeleton indefinitely.
  useEffect(() => {
    if (chatOpened) return;
    if (!aiNoticeAccepted) {
      conversations.publish({ conversations: [], selectedId: null, loading: false });
      return;
    }
    const abort = new AbortController();
    void fetch('/api/conversations', { signal: abort.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return [];
        const body = (await response.json()) as unknown;
        if (Array.isArray(body)) return body;
        if (body && typeof body === 'object' && Array.isArray((body as { conversations?: unknown }).conversations)) {
          return (body as { conversations: unknown[] }).conversations;
        }
        return [];
      })
      .then((list) => {
        if (abort.signal.aborted || conversations.ready()) return;
        conversations.publish({
          conversations: list as import('./conversation-bridge').ConversationSummary[],
          selectedId: null,
          loading: false,
        });
      })
      .catch(() => {
        if (abort.signal.aborted || conversations.ready()) return;
        conversations.publish({ conversations: [], selectedId: null, loading: false });
      });
    return () => abort.abort();
  }, [chatOpened, aiNoticeAccepted, conversations]);

  // The conversation's address: `?conversationId=` names the conversation on screen and leaves the
  // address while the conversation is hidden. Choosing another conversation adds a history entry, so
  // back and forward go through them; showing or hiding it only rewrites the current entry.
  const selectedConversation = conversationList.selectedId;
  const lastSelected = useRef<string | null>(null);
  const switched = useRef(false);
  useEffect(() => {
    if (selectedConversation !== lastSelected.current) {
      if (lastSelected.current !== null && !awaited.current) switched.current = true;
      lastSelected.current = selectedConversation;
    }
    if (awaited.current) {
      if (selectedConversation !== awaited.current.id && selectedConversation === awaited.current.from) return;
      awaited.current = null;
    }
    // A navigation on its way writes its own address; the place in the address must be the one on screen.
    if (loading || intent.current) return;
    const url = new URL(window.location.href);
    if (canonicalCanvasHref(url.pathname + url.search) !== state.href) return;
    const wanted = chatHidden ? null : selectedConversation;
    const named = url.searchParams.get('conversationId');
    const push = switched.current && wanted !== null && named !== wanted;
    if (wanted !== null) switched.current = false;
    if (named === wanted) return;
    // A null state lets Next and vinext sync usePathname/useSearchParams without a navigation.
    const address = withConversation(url.pathname + url.search + url.hash, wanted);
    if (push) window.history.pushState(null, '', address);
    else window.history.replaceState(null, '', address);
  }, [selectedConversation, chatHidden, state.href, state.navigation, loading, leaves]);
  // Back and forward within one place change only the conversation: show the one the address names,
  // or fold the conversation away. Another place goes through `activate`, which reads the address too.
  useEffect(() => {
    const onPop = () => {
      const url = new URL(window.location.href);
      const snapshot = controller.getSnapshot();
      if (canonicalCanvasHref(url.pathname + url.search) !== snapshot.href) return;
      const id = url.searchParams.get('conversationId');
      if (id) {
        requestConversation(id);
        controller.dispatch({ type: 'mode', mode: snapshot.mode === 'collapsed' ? openPanelMode(snapshot.href) : snapshot.mode });
        controller.dispatch({ type: 'mobile', mobile: isDocumentHref(snapshot.href) ? 'canvas' : 'chat' });
      } else if (snapshot.mode !== 'collapsed') controller.dispatch({ type: 'mode', mode: 'collapsed' });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [controller, requestConversation]);

  useLayoutEffect(() => {
    const active = document.activeElement;
    const panel = document.getElementById('lume-panel');
    const canvas = document.getElementById('main-content');
    if (chatHidden && panel?.contains(active)) canvas?.focus();
    if (canvasHidden && canvas?.contains(active)) panel?.focus();
  }, [chatHidden, canvasHidden]);

  if (expired) return null;
  return <WorkspaceContext value={actions}><ConversationBridgeContext value={conversations}><CanvasRegistry value={publish}><CanvasFailure value={loadFailed}>
    <OfficeShell userId={identity.userId} officeId={identity.officeId} {...menu}
      lume={<>
        {!aiNoticeAccepted && <header className="lume-panel-header"><LumeLogo className="h-[22px]" /></header>}
        {aiNoticeAccepted ? (chatOpened ? <AgentChat identityKey={`${identity.userId}:${identity.officeId}`} displayName={menu.person.name} modalities={modalities} /> : null) : <div className="min-h-0 flex-1 overflow-y-auto"><AiDataNotice /></div>}
      </>}>
      <div hidden={leaves.length > 0} aria-hidden={leaves.length > 0}>{children}</div>
      <CanvasHost leaves={leaves} active={state.revokedHref === state.href ? null : activeView}
        pending={loading && loading.inPlace ? canvasViewKey(loading.href) : null} />
      {state.revokedHref === state.href && <p className="px-5 py-4 text-sm">Este recurso não está mais disponível. Abra outro destino no canvas.</p>}
      {loading && (loading.inPlace ? <p role="status" className="sr-only">Atualizando…</p> : loading.opening ? <CanvasLoading href={loading.href} />
        : <p role="status" className="pointer-events-none absolute bottom-4 right-4 text-[13px] text-muted-foreground">Abrindo…</p>)}
    </OfficeShell>
    {error && <p className="fixed bottom-4 right-4 z-50 rounded-lg border bg-popover p-4 text-sm text-destructive" role="alert">{error}</p>}
  </CanvasFailure></CanvasRegistry></ConversationBridgeContext></WorkspaceContext>;
}
