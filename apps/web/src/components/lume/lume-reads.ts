'use client';

import { useSyncExternalStore } from 'react';

/**
 * The Cofre files the Lume read in this tab, from the `touch` commands of its turns, so a case shows
 * them lit with "Lido pelo Lume". The marks last for the turn and until the person leaves the case:
 * a new request or leaving the case clears them. They live in memory only and never leave the tab.
 */
const reads = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function changed() { version += 1; for (const listener of listeners) listener(); }
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

export function markRead(href: string) {
  if (reads.has(href)) return;
  reads.add(href);
  changed();
}

export function clearReads() {
  if (!reads.size) return;
  reads.clear();
  changed();
}

/** Whether the Lume read this place in the current turn or since the case opened. */
export function useReadByLume(href: string | null): boolean {
  return useSyncExternalStore(subscribe, () => version > 0 && href !== null && reads.has(href), () => false);
}
