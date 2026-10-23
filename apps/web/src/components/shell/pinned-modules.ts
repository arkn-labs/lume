'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

/** The modules a person pins to the bar persist per person and office in this browser. */
export const pinStorageKey = (userId: string, officeId: string) => `lume:pinned-modules:v1:${userId}:${officeId}`;

/** Escritório used to be one module (`agenda`); a pin saved on it now holds both of the modules it became. */
const splitModule = (id: string) => id === 'agenda' ? ['calendar', 'office'] : [id];

/** A stored list of module ids, or null when nothing valid was saved. */
export function parsePins(raw: string | null): string[] | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) && value.every((item) => typeof item === 'string') ? [...new Set(value.flatMap(splitModule))] : null;
  } catch { return null; }
}

export function togglePin(pins: readonly string[], id: string): string[] {
  return pins.includes(id) ? pins.filter((item) => item !== id) : [...pins, id];
}

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => { listeners.delete(listener); window.removeEventListener('storage', listener); };
}
function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export type PinnedModules = { pins: readonly string[]; pinned(id: string): boolean; toggle(id: string): void };

/** The person's pins, or `defaults` until they pick their own. Every reader in the window updates together. */
export function usePinnedModules(key: string, defaults: readonly string[]): PinnedModules {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const pins = useMemo(() => parsePins(raw) ?? defaults, [raw, defaults]);
  const toggle = useCallback((id: string) => {
    try { localStorage.setItem(key, JSON.stringify(togglePin(pins, id))); } catch {}
    for (const listener of listeners) listener();
  }, [key, pins]);
  return useMemo(() => ({ pins, pinned: (id: string) => pins.includes(id), toggle }), [pins, toggle]);
}
