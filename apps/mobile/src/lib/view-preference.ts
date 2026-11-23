import { useCallback, useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';

/** How a screen shows its items, as the web's ItemView: cards in a grid, or rows. */
export type ItemView = 'grid' | 'list';

const listeners = new Set<() => void>();
// The choice read from the phone or just made; it holds the choice even when the phone refuses to keep it.
const memory = new Map<string, ItemView>();
const requested = new Set<string>();
const storageKey = (screen: string) => `lume-view-${screen}`;
const isView = (value: unknown): value is ItemView => value === 'grid' || value === 'list';
const notify = () => listeners.forEach(listener => listener());

/** Reads the kept choice once per screen; until it arrives, the screen shows its fallback. */
function request(screen: string) {
  if (requested.has(screen)) return;
  requested.add(screen);
  void SecureStore.getItemAsync(storageKey(screen)).then(stored => {
    if (isView(stored) && !memory.has(screen)) {
      memory.set(screen, stored);
      notify();
    }
  }, () => undefined);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * The view a screen was last left in, kept per screen on the phone, as the web keeps it per screen in the browser
 * (the same names: "drive", "case-files").
 */
export function useViewPreference(screen: string, fallback: ItemView) {
  request(screen);
  const view = useSyncExternalStore(subscribe, () => memory.get(screen) ?? fallback);
  const setView = useCallback((next: ItemView) => {
    memory.set(screen, next);
    notify();
    void SecureStore.setItemAsync(storageKey(screen), next).catch(() => undefined);
  }, [screen]);
  return [view, setView] as const;
}
