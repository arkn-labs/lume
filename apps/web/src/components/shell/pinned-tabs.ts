export const PINNED_TABS_STORAGE_KEY = 'k5.shell.pinned-tabs.v1';

export type PinnedTab = {
  href: string;
  label: string;
};

const EMPTY_TABS: readonly PinnedTab[] = Object.freeze([]);
const MAX_PINNED_TABS = 8;

export function normalizePinnedHref(href: string): string {
  try {
    const url = new URL(href, 'https://justisia.invalid');
    return url.pathname + url.search;
  } catch {
    return href;
  }
}

export function parsePinnedTabs(raw: string | null | undefined): PinnedTab[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: PinnedTab[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const record = item as { href?: unknown; label?: unknown };
      if (typeof record.href !== 'string' || typeof record.label !== 'string') continue;
      const href = normalizePinnedHref(record.href.trim());
      const label = record.label.trim().slice(0, 60);
      if (!href.startsWith('/app/') || !label || seen.has(href)) continue;
      seen.add(href);
      result.push({ href, label });
      if (result.length >= MAX_PINNED_TABS) break;
    }
    return result;
  } catch {
    return [];
  }
}

export function serializePinnedTabs(tabs: readonly PinnedTab[]): string {
  return JSON.stringify(tabs.slice(0, MAX_PINNED_TABS));
}

export function isTabPinned(tabs: readonly PinnedTab[], href: string): boolean {
  const normalized = normalizePinnedHref(href);
  return tabs.some((tab) => normalizePinnedHref(tab.href) === normalized);
}

export function togglePinnedTabList(tabs: readonly PinnedTab[], candidate: PinnedTab): PinnedTab[] {
  const normalized = normalizePinnedHref(candidate.href);
  if (tabs.some((tab) => normalizePinnedHref(tab.href) === normalized)) {
    return tabs.filter((tab) => normalizePinnedHref(tab.href) !== normalized);
  }
  return [...tabs, { href: normalized, label: candidate.label.trim().slice(0, 60) }].slice(0, MAX_PINNED_TABS);
}

function defaultStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedSnapshot: readonly PinnedTab[] = EMPTY_TABS;

function emit() {
  for (const listener of listeners) listener();
}

export function readPinnedTabsSnapshot(): readonly PinnedTab[] {
  const store = defaultStorage();
  if (!store) return EMPTY_TABS;
  try {
    const raw = store.getItem(PINNED_TABS_STORAGE_KEY);
    if (raw === cachedRaw) return cachedSnapshot;
    cachedRaw = raw;
    const parsed = parsePinnedTabs(raw);
    cachedSnapshot = parsed.length ? parsed : EMPTY_TABS;
    return cachedSnapshot;
  } catch {
    return EMPTY_TABS;
  }
}

export function serverPinnedTabsSnapshot(): readonly PinnedTab[] {
  return EMPTY_TABS;
}

export function subscribePinnedTabs(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === 'undefined') return () => { listeners.delete(listener); };
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === PINNED_TABS_STORAGE_KEY) {
      cachedRaw = undefined;
      emit();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function writePinnedTabs(tabs: readonly PinnedTab[]): void {
  const store = defaultStorage();
  const serialized = serializePinnedTabs(tabs);
  cachedRaw = serialized;
  cachedSnapshot = tabs.length ? [...tabs] : EMPTY_TABS;
  try {
    store?.setItem(PINNED_TABS_STORAGE_KEY, serialized);
  } catch {
    // Ignore storage quota or private-mode errors.
  }
  emit();
}

export function togglePinnedTab(candidate: PinnedTab): readonly PinnedTab[] {
  const next = togglePinnedTabList(readPinnedTabsSnapshot(), candidate);
  writePinnedTabs(next);
  return next;
}
