export const PINNED_TABS_STORAGE_KEY = 'k5.shell.pinned-tabs.v1';
/** The tabs opened from "+" and not pinned. They last as long as the browser tab. */
export const OPENED_TABS_STORAGE_KEY = 'k5.shell.opened-tabs.v1';

export type PinnedTab = {
  href: string;
  label: string;
};

export type SwitcherAnchor = {
  href: string;
  label: string;
};

/**
 * Computes the destination displayed by the top-left ModeSwitcher. "Pinned" here means the place
 * has a tab on the bar, pinned or opened from "+":
 * - On a place that has a tab, keep the previous anchor (falling back to `home` if the previous
 *   anchor itself has a tab now), so the tab is the only thing carrying that title.
 * - On a place without a tab, the anchor is the current destination.
 */
export function resolveSwitcherAnchor(params: {
  previous: SwitcherAnchor;
  current: SwitcherAnchor;
  currentIsPinned: boolean;
  previousIsPinned: boolean;
  home: SwitcherAnchor;
}): SwitcherAnchor {
  if (params.currentIsPinned) {
    return params.previousIsPinned ? params.home : params.previous;
  }
  return params.current;
}

const EMPTY_TABS: readonly PinnedTab[] = Object.freeze([]);
const MAX_PINNED_TABS = 12;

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

type TabStore = {
  read(): readonly PinnedTab[];
  write(tabs: readonly PinnedTab[]): void;
  subscribe(listener: () => void): () => void;
};

/** One list of tabs kept under `key` in the storage `pick` returns, readable by useSyncExternalStore. */
function createTabStore(key: string, pick: () => Storage): TabStore {
  const listeners = new Set<() => void>();
  let cachedRaw: string | null | undefined;
  let cachedSnapshot: readonly PinnedTab[] = EMPTY_TABS;
  const storage = () => {
    if (typeof window === 'undefined') return null;
    try {
      return pick();
    } catch {
      return null;
    }
  };
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    read() {
      const store = storage();
      if (!store) return EMPTY_TABS;
      try {
        const raw = store.getItem(key);
        if (raw === cachedRaw) return cachedSnapshot;
        cachedRaw = raw;
        const parsed = parsePinnedTabs(raw);
        cachedSnapshot = parsed.length ? parsed : EMPTY_TABS;
        return cachedSnapshot;
      } catch {
        return EMPTY_TABS;
      }
    },
    write(tabs) {
      const serialized = serializePinnedTabs(tabs);
      cachedRaw = serialized;
      cachedSnapshot = tabs.length ? [...tabs] : EMPTY_TABS;
      try {
        storage()?.setItem(key, serialized);
      } catch {
        // Ignore storage quota or private-mode errors.
      }
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      if (typeof window === 'undefined') return () => { listeners.delete(listener); };
      const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === key) {
          cachedRaw = undefined;
          emit();
        }
      };
      window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', onStorage);
      };
    },
  };
}

const pinnedStore = createTabStore(PINNED_TABS_STORAGE_KEY, () => window.localStorage);
const openedStore = createTabStore(OPENED_TABS_STORAGE_KEY, () => window.sessionStorage);

export function serverPinnedTabsSnapshot(): readonly PinnedTab[] {
  return EMPTY_TABS;
}

export const readPinnedTabsSnapshot = pinnedStore.read;
export const subscribePinnedTabs = pinnedStore.subscribe;
export const writePinnedTabs = pinnedStore.write;

/** Pins or unpins the place. A place that becomes pinned stops being an opened tab: the pin is its tab. */
export function togglePinnedTab(candidate: PinnedTab): readonly PinnedTab[] {
  const next = togglePinnedTabList(pinnedStore.read(), candidate);
  pinnedStore.write(next);
  if (isTabPinned(next, candidate.href)) closeTab(candidate.href);
  return next;
}

export const readOpenedTabsSnapshot = openedStore.read;
export const subscribeOpenedTabs = openedStore.subscribe;

/** Puts a tab on the bar for the place, unless it already has one. */
export function openTab(candidate: PinnedTab): void {
  const opened = openedStore.read();
  if (isTabPinned(opened, candidate.href) || isTabPinned(pinnedStore.read(), candidate.href)) return;
  openedStore.write(togglePinnedTabList(opened, candidate));
}

/** Takes an opened tab off the bar. A pinned tab is not touched. */
export function closeTab(href: string): void {
  const opened = openedStore.read();
  if (isTabPinned(opened, href)) openedStore.write(togglePinnedTabList(opened, { href, label: '' }));
}
