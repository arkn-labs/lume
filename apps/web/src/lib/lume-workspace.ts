import { documentKey, type DocumentRef } from './document-ref';
import type { ChatMention, ChatMentionScopeItem } from './chat-mention-contract';
import { CALENDAR_PATH, OFFICE_PATH, defaultCalendarView, defaultOfficeView, legacyAgendaHref } from './office-routes';
import { adminNavigation, appNavigation, profileNavigation, tutorialNavigation, type NavSlug } from './navigation';

/**
 * How the conversation and the canvas share a computer's window. `focused`: the conversation alone in
 * the centre. `floating`: the conversation beside the canvas at a dragged width. `split`: the canvas
 * and the conversation share the row evenly, for reviewing a document beside the thread. `collapsed`:
 * the canvas alone, a module page or a document at full width.
 */
export type PanelMode = 'floating' | 'split' | 'focused' | 'collapsed';
/** On a phone one surface fills the screen: the conversation or the canvas. */
export type MobileSurface = 'chat' | 'canvas';
export type CanvasResource = { href: string; title: string } & (
  | { kind: 'module'; slug: NavSlug | 'admin' | 'profile' | 'tutorial' }
  | { kind: 'case'; caseId: string; folderId: string | null }
  | { kind: 'document'; document: DocumentRef }
  | { kind: 'file'; documentId: string; caseId: string | null }
);
export type SourceSelection = { caseId: string | null; caseLabel?: string; documentIds: string[]; researchReferenceIds: string[] };
export type MessageScope = {
  canvasHref?: string;
  caseId?: string;
  documentIds: string[];
  researchReferenceIds: string[];
  document?: DocumentRef;
  selection?: { document: DocumentRef; excerpt: string };
  mentions?: ChatMentionScopeItem[];
};
export type StoredMessageScope = Omit<MessageScope, 'mentions'> & { version: 2; label: string; mentions?: ChatMention[] };
export type WorkspaceState = {
  tabs: CanvasResource[];
  href: string;
  resource: CanvasResource | null;
  revokedHref: string | null;
  mode: PanelMode;
  mobile: MobileSurface;
  navigation: number;
  sources: SourceSelection;
  revisions: Readonly<Record<string, number>>;
};
export class CanvasResourceReadError extends Error {
  constructor(readonly status: number) { super('Não foi possível abrir este recurso. Confira seu acesso e tente novamente.'); }
}
export type ResourceAccess = { resource: CanvasResource; authorization: number };
type ResourceResolution =
  | { status: 'authorized'; resource: CanvasResource }
  | { status: 'revoked'; resource: CanvasResource | null }
  | { status: 'stale' };
const emptySources = (): SourceSelection => ({ caseId: null, documentIds: [], researchReferenceIds: [] });

/** Only application destinations can become canvas tabs. Utility intents are not resource identity. */
export function canonicalCanvasHref(value: string): string | null {
  if (!value.startsWith('/app/') || /[\\\u0000-\u001f]/.test(value)) return null;
  const url = new URL(value, 'https://lume.invalid');
  if (url.origin !== 'https://lume.invalid') return null;
  // The old Escritório module (/app/agenda) lives on in Calendário and Escritório: its saved addresses resolve here.
  const moved = legacyAgendaHref(value);
  if (moved) return canonicalCanvasHref(moved);
  if (url.pathname === '/app/agents') {
    const document = url.searchParams.get('doc');
    const caseId = url.searchParams.get('caseId');
    url.pathname = document ? `/app/documents/${encodeURIComponent(document)}`
      : caseId ? `/app/vault/cases/${encodeURIComponent(caseId)}` : '/app/command-center';
    url.searchParams.delete('doc'); url.searchParams.delete('caseId');
  }
  // Administration pages that only redirect: the canvas waits for the destination's own leaf, and a
  // server redirect drops the navigation nonce, so the alias resolves here as /app/agents does above.
  if (url.pathname === '/app/admin/') { url.pathname = '/app/admin'; }
  else if (url.pathname === '/app/admin/ai' || url.pathname === '/app/admin/ai/' || /^\/app\/admin\/clients\/[^/]+\/ai\/?$/.test(url.pathname)) {
    url.pathname = '/app/admin/settings'; url.search = '';
  }
  else if (url.pathname === '/app/admin/typesafe' || url.pathname === '/app/admin/typesafe/') {
    url.pathname = '/app/admin/settings'; url.search = ''; url.searchParams.set('secao', 'typesafe');
  }
  else if (url.pathname === '/app/admin/credentials' || url.pathname === '/app/admin/credentials/') {
    url.pathname = '/app/admin/settings'; url.search = ''; url.searchParams.set('secao', 'credenciais');
  }
  else if (url.pathname === '/app/admin/audit' || url.pathname === '/app/admin/audit/') {
    const kept = (['group', 'office', 'before'] as const).flatMap(key => url.searchParams.has(key) ? [[key, url.searchParams.get(key)!] as const] : []);
    url.pathname = '/app/admin/settings'; url.search = '';
    url.searchParams.set('secao', 'auditoria');
    for (const [key, value] of kept) if (value) url.searchParams.set(key, value);
  }
  else if (url.pathname === '/app/admin/feedback/historico' || url.pathname === '/app/admin/feedback/historico/') {
    url.pathname = '/app/admin/settings'; url.search = ''; url.searchParams.set('secao', 'avaliacoes');
  }
  else if (url.pathname === '/app/admin/traces' || url.pathname === '/app/admin/traces/') {
    const status = url.searchParams.get('status');
    url.pathname = '/app/admin/usage'; url.search = '';
    url.searchParams.set('secao', 'execucoes');
    if (status) url.searchParams.set('status', status);
  }
  // The Drive became the Vault, and the Cofre's Biblioteca is its root. The Vault keeps its tab, folder and
  // Google import; a Cofre file named in `documentId` still opens the file.
  else if (/^\/app\/drive\/?$/.test(url.pathname) || (/^\/app\/vault\/?$/.test(url.pathname) && !url.searchParams.has('documentId')) || /^\/app\/vault\/library\/?$/.test(url.pathname)) {
    const kept = /^\/app\/vault\/library\/?$/.test(url.pathname) ? ['import'] : ['tab', 'folderId', 'import'];
    const values = kept.flatMap(key => url.searchParams.has(key) ? [[key, url.searchParams.get(key)!] as const] : []);
    url.pathname = '/app/vault'; url.search = '';
    for (const [key, value] of values) if (key !== 'import' || value === 'drive') url.searchParams.set(key, value);
  }
  // A module's default view is the module itself, so one place has one address.
  if (url.pathname === CALENDAR_PATH && url.searchParams.get('view') === defaultCalendarView) url.searchParams.delete('view');
  if (url.pathname === OFFICE_PATH && url.searchParams.get('view') === defaultOfficeView) url.searchParams.delete('view');
  const root = url.pathname.split('/')[2];
  if (!appNavigation.some(item => item.slug === root) && !['documents', 'admin', 'profile', 'tutorial'].includes(root)) return null;
  if (root === 'documents' && !/^\/app\/documents\/[^/]+$/.test(url.pathname)) return null;
  for (const key of ['conversationId', 'lume', 'feedback', 'notificacoes', '__canvas']) url.searchParams.delete(key);
  url.searchParams.sort();
  return url.pathname + (url.searchParams.size ? `?${url.searchParams}` : '');
}

/** A document's address: a private document or a case's page. */
export function isDocumentHref(href: string) {
  const path = new URL(href, 'https://lume.invalid').pathname;
  return /^\/app\/documents\/[^/]+$/.test(path) || /^\/app\/vault\/cases\/[^/]+\/pages\/[^/]+$/.test(path);
}

/** Início: the home with a composer of its own, the one place the conversation never sits beside. */
export function isHomeHref(href: string) {
  return new URL(href, 'https://lume.invalid').pathname === '/app/command-center';
}

/**
 * The conversation opens beside the place on screen (a module, a page, a document), and alone in the
 * centre over Início, whose own composer it would repeat.
 */
export function openPanelMode(href: string): PanelMode {
  return isHomeHref(href) ? 'focused' : 'floating';
}

/**
 * The layout a destination opens in. An address that names the conversation shows it. With the
 * conversation on screen, any place but Início opens beside it, so the person keeps talking while a
 * module, a page or a document shows; Início takes the window. With the conversation folded away,
 * the place is a full page. `beside` is a place the conversation itself opened, which behaves the same.
 */
export function destinationMode(current: PanelMode, href: string, options: { conversation?: boolean; beside?: boolean } = {}): PanelMode {
  if (options.conversation) return openPanelMode(href);
  if (current === 'split') {
    if (isHomeHref(href)) return 'collapsed';
    return isDocumentHref(href) ? 'split' : 'floating';
  }
  if (current !== 'collapsed' && !isHomeHref(href)) return 'floating';
  return 'collapsed';
}

/**
 * The address with the conversation on screen named in `conversationId`, or without it while the
 * conversation is hidden. The other parameters stay as they are.
 */
export function withConversation(href: string, conversationId: string | null) {
  const url = new URL(href, 'https://lume.invalid');
  if (conversationId) url.searchParams.set('conversationId', conversationId);
  else url.searchParams.delete('conversationId');
  return url.pathname + url.search + url.hash;
}

export function moduleResource(href: string): CanvasResource | null {
  const canonical = canonicalCanvasHref(href);
  if (!canonical) return null;
  const url = new URL(canonical, 'https://lume.invalid');
  if (url.pathname.startsWith('/app/documents/') || url.pathname.startsWith('/app/vault/cases/') || url.pathname.startsWith('/app/vault/files/') || url.searchParams.has('documentId')) return null;
  const slug = url.pathname.split('/')[2];
  const item = appNavigation.find(item => item.slug === slug);
  if (item) return { kind: 'module', slug: item.slug, href: canonical, title: item.label };
  const utility = [adminNavigation, profileNavigation, tutorialNavigation].find(item => item.href === `/app/${slug}`);
  return utility ? { kind: 'module', slug: slug as 'admin' | 'profile' | 'tutorial', href: canonical, title: utility.label } : null;
}

const SERVER_GATED_MODULES = new Set<string>(['admin', 'whatsapp', 'ads']);

/**
 * Deterministic canvas metadata for standard office modules whose visibility does not depend on
 * dynamic entity ACLs or feature-flag rollouts. Server RSC routes and API endpoints still enforce
 * session, terms, plan, and extra-module access on every request.
 */
export function localModuleResource(href: string): CanvasResource | null {
  const resource = moduleResource(href);
  if (!resource || resource.kind !== 'module') return null;
  return SERVER_GATED_MODULES.has(resource.slug) ? null : resource;
}

/** A canvas view: the pathname and the query parameters that change what the screen shows. */
export function canvasViewKey(href: string) {
  const url = new URL(href, 'https://lume.invalid');
  const structural = new URLSearchParams();
  for (const key of ['view', 'folder', 'mode']) { const value = url.searchParams.get(key); if (value) structural.set(key, value); }
  return url.pathname + (structural.size ? `?${structural}` : '');
}

/** Places each module keeps mounted, so going back to one of them is instant and keeps its state. */
export const PLACES_PER_MODULE = 3;
/**
 * The open places the workspace holds: enough for every module, and the extra tab, to keep its
 * `PLACES_PER_MODULE`, plus the one that opens before the shell closes the oldest of its module.
 */
export const MAX_PLACES = PLACES_PER_MODULE * (appNavigation.length + 1) + 1;

export function resourceKey(resource: CanvasResource): string {
  switch (resource.kind) {
    case 'case': return `case:${resource.caseId}:${resource.folderId ?? ''}`;
    case 'document': return documentKey(resource.document);
    case 'file': return `file:${resource.documentId}`;
    case 'module': return `module:${canvasViewKey(resource.href)}`;
  }
}

function resourceCase(resource: CanvasResource | null) {
  return resource?.kind === 'case' || resource?.kind === 'file' ? resource.caseId : resource?.kind === 'document' && resource.document.kind === 'case-page' ? resource.document.caseId : null;
}

export function copyMessageScope(resource: CanvasResource | null, sources: SourceSelection, selection?: MessageScope['selection']): MessageScope {
  if (!resource) throw new Error('Aguarde o contexto do canvas carregar antes de enviar.');
  const caseId = resourceCase(resource) ?? sources.caseId ?? undefined;
  return {
    canvasHref: resource.href,
    caseId,
    documentIds: [...new Set([...sources.documentIds, ...(resource.kind === 'file' ? [resource.documentId] : [])])],
    researchReferenceIds: [...sources.researchReferenceIds],
    ...(resource.kind === 'document' ? { document: { ...resource.document } } : {}),
    ...(selection ? { selection: { ...selection, document: { ...selection.document } } } : {}),
  };
}

type WorkspaceAction =
  | { type: 'destination'; href: string; resource: CanvasResource | null; explicit?: boolean; mobile?: MobileSurface }
  | { type: 'authorized'; resource: CanvasResource }
  | { type: 'unavailable'; href: string }
  | { type: 'revoked'; href: string; resource: CanvasResource | null }
  | { type: 'tab'; resource: CanvasResource }
  | { type: 'close'; key: string }
  | { type: 'mode'; mode: PanelMode }
  | { type: 'mobile'; mobile: MobileSurface }
  | { type: 'sources'; sources: SourceSelection }
  | { type: 'changed'; key: string };

export function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case 'destination': {
      if (state.href === action.href && !action.explicit) return state;
      return { ...state, href: action.href, resource: action.resource, revokedHref: null, navigation: state.navigation + 1,
        sources: emptySources(), mobile: action.mobile ?? 'canvas' };
    }
    case 'authorized':
      if (action.resource.href !== state.href) return state;
      return { ...workspaceReducer(state, { type: 'tab', resource: action.resource }), resource: action.resource, revokedHref: null };
    case 'unavailable': return state.href === action.href ? { ...state, resource: null } : state;
    case 'revoked': {
      const denied = action.resource;
      const matches = (resource: CanvasResource) => denied?.kind === 'case' && !denied.folderId
        ? resourceCase(resource) === denied.caseId
        : denied ? resourceKey(resource) === resourceKey(denied) : resource.href === action.href;
      const active = state.href === action.href || !!state.resource && matches(state.resource);
      let sources = state.sources;
      if (active || action.resource?.kind === 'case' && !action.resource.folderId && sources.caseId === action.resource.caseId) sources = emptySources();
      else if (action.resource?.kind === 'file') {
        const documentId = action.resource.documentId;
        sources = { ...sources, documentIds: sources.documentIds.filter(id => id !== documentId) };
      }
      return { ...state, tabs: state.tabs.filter(tab => !matches(tab)), sources,
        ...(active ? { resource: null, revokedHref: state.href, navigation: state.navigation + 1 } : {}) };
    }
    case 'tab': {
      const key = resourceKey(action.resource);
      const index = state.tabs.findIndex(item => resourceKey(item) === key);
      const tabs = [...state.tabs];
      if (index < 0) tabs.push(action.resource);
      else tabs[index] = action.resource;
      if (tabs.length > MAX_PLACES) {
        const remove = tabs.findIndex(tab => tab.href !== '/app/command-center' && resourceKey(tab) !== key
          && (!state.resource || resourceKey(tab) !== resourceKey(state.resource)));
        if (remove >= 0) tabs.splice(remove, 1);
      }
      return { ...state, tabs };
    }
    case 'close': return { ...state, tabs: state.tabs.filter(item => resourceKey(item) !== action.key) };
    case 'mode': return { ...state, mode: action.mode, mobile: action.mode === 'collapsed' ? 'canvas' : 'chat' };
    case 'mobile': return { ...state, mobile: action.mobile };
    case 'sources': return { ...state, sources: { ...action.sources, documentIds: [...action.sources.documentIds], researchReferenceIds: [...action.sources.researchReferenceIds] } };
    case 'changed': return { ...state, revisions: { ...state.revisions, [action.key]: (state.revisions[action.key] ?? 0) + 1 } };
  }
}

/** One owner for navigation intent and synchronous send snapshots, independent of React's render scheduling. */
export class LumeWorkspaceController {
  private listeners = new Set<() => void>();
  private selection: MessageScope['selection'];
  private value: WorkspaceState;
  private resolutions = new Map<string, number>();
  private authorizations = new Map<string, number>();
  private resolutionSerial = 0;
  private revokedCases = new Map<string, number>();
  constructor(href: string, mobile: MobileSurface, mode: PanelMode = 'floating') {
    this.value = { href, resource: moduleResource(href), revokedHref: null, tabs: [], mode, mobile, navigation: 0, sources: emptySources(), revisions: {} };
  }
  getSnapshot = () => this.value;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  dispatch = (action: WorkspaceAction) => {
    const next = workspaceReducer(this.value, action);
    if (next === this.value) return;
    if (action.type === 'destination') this.selection = undefined;
    if (action.type === 'revoked' && (next.revokedHref === next.href || action.resource?.kind === 'document' && this.selection && documentKey(this.selection.document) === documentKey(action.resource.document))) this.selection = undefined;
    if (action.type === 'authorized' || action.type === 'tab') {
      for (const key of this.resolutionKeys(action.resource)) this.advanceResolution(key);
      this.authorizations.set(resourceKey(action.resource), this.resolutionSerial);
    }
    if (action.type === 'revoked') {
      if (action.resource) {
        for (const key of [resourceKey(action.resource), `href:${action.resource.href}`]) this.advanceResolution(key);
        this.authorizations.set(resourceKey(action.resource), this.resolutionSerial);
      }
      for (const tab of this.value.tabs) if (!next.tabs.includes(tab)) {
        this.advanceResolution(resourceKey(tab));
        this.advanceResolution(`href:${tab.href}`);
        this.authorizations.set(resourceKey(tab), this.resolutionSerial);
      }
      if (action.resource?.kind === 'case' && !action.resource.folderId) this.revokedCases.set(action.resource.caseId, ++this.resolutionSerial);
    }
    this.value = next;
    for (const listener of this.listeners) listener();
  };
  takeScope = (): MessageScope => {
    const snapshot = copyMessageScope(this.value.resource, this.value.sources, this.selection);
    this.selection = undefined;
    return snapshot;
  };
  selectExcerpt(selection: MessageScope['selection']) { this.selection = selection ? { ...selection, document: { ...selection.document } } : undefined; }
  canPresentResult(navigation: number) { return this.value.navigation === navigation; }
  captureResourceAccess(resource: CanvasResource): ResourceAccess {
    const caseId = resourceCase(resource);
    return { resource, authorization: Math.max(this.authorizations.get(resourceKey(resource)) ?? 0, caseId ? this.revokedCases.get(caseId) ?? 0 : 0) };
  }
  isResourceAccessCurrent(access: ResourceAccess) {
    return this.captureResourceAccess(access.resource).authorization === access.authorization;
  }
  invalidateResource(access: ResourceAccess) {
    if (!this.isResourceAccessCurrent(access)) return false;
    this.dispatch({ type: 'revoked', href: access.resource.href, resource: access.resource });
    return true;
  }
  private advanceResolution(key: string) {
    const version = ++this.resolutionSerial;
    this.resolutions.set(key, version);
    return version;
  }
  private resolutionKeys(resource: CanvasResource) {
    const caseId = resourceCase(resource);
    return [...new Set([resourceKey(resource), `href:${resource.href}`, ...(caseId ? [`case:${caseId}:`] : [])])];
  }
  async resolveResource(href: string, read: () => Promise<CanvasResource>, remember = true): Promise<ResourceResolution> {
    const destination = new URL(href, 'https://lume.invalid');
    const matches = (resource: CanvasResource) => {
      const fileId = destination.searchParams.get('documentId');
      if (fileId) return resource.kind === 'file' && resource.documentId === fileId;
      if (resource.kind === 'module') return canvasViewKey(resource.href) === canvasViewKey(href);
      return new URL(resource.href, 'https://lume.invalid').pathname === destination.pathname
        && (resource.kind !== 'case' || resource.folderId === destination.searchParams.get('folder'));
    };
    const known = this.value.tabs.find(matches) ?? (this.value.resource && matches(this.value.resource) ? this.value.resource : null);
    const targetModule = moduleResource(href);
    const key = known ? resourceKey(known) : targetModule ? resourceKey(targetModule) : `href:${href}`;
    const version = this.advanceResolution(key);
    try {
      const resource = await read();
      const caseId = resourceCase(resource);
      if (this.resolutions.get(key) !== version || (this.resolutions.get(resourceKey(resource)) ?? 0) > version || caseId && (this.revokedCases.get(caseId) ?? 0) > version) return { status: 'stale' };
      if (remember) this.dispatch({ type: 'tab', resource });
      return { status: 'authorized', resource };
    } catch (error) {
      if (this.resolutions.get(key) !== version) return { status: 'stale' };
      if (!(error instanceof CanvasResourceReadError) || error.status !== 403 && error.status !== 404) throw error;
      this.dispatch({ type: 'revoked', href, resource: known });
      return { status: 'revoked', resource: known };
    }
  }
}

export function tabStorageKey(userId: string, officeId: string) { return `lume:canvas:v1:${userId}:${officeId}`; }

export function restoreTabHrefs(raw: string | null): string[] {
  try {
    const values: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(values) ? [...new Set(values.flatMap(value => {
      const href = typeof value === 'string' ? canonicalCanvasHref(value) : null;
      return href ? [href] : [];
    }))].slice(-MAX_PLACES) : [];
  } catch { return []; }
}
