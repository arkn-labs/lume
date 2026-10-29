"use client";

import { useCallback, useSyncExternalStore } from "react";
import { ListBulletsIcon, SquaresFourIcon } from "@/components/ui/icons";
import { ChoiceGroup } from "@/components/canvas/canvas-controls";

/** How a screen shows its items: cards in a grid, or rows. */
export type ItemView = "grid" | "list";

const options = [
  { value: "grid", label: "Ver em cartões", Icon: SquaresFourIcon },
  { value: "list", label: "Ver em lista", Icon: ListBulletsIcon },
] as const;

/** The grid and list switch, as the one segmented toggle (`ChoiceGroup`). */
export function ViewToggle({ view, onChange, className }: { view: ItemView; onChange: (view: ItemView) => void; className?: string }) {
  return <ChoiceGroup label="Modo de exibição" value={view} onChange={onChange} className={className}
    options={options.map(({ value, label, Icon }) => ({ value, label, icon: <Icon aria-hidden="true" /> }))} />;
}

const listeners = new Set<() => void>();
// The choice outlives a browser that refuses storage for as long as the page stays open.
const memory = new Map<string, ItemView>();
const storageKey = (screen: string) => `lume:view:${screen}`;
const isView = (value: unknown): value is ItemView => value === "grid" || value === "list";

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
}

function read(screen: string, fallback: ItemView): ItemView {
  const remembered = memory.get(screen);
  if (remembered) return remembered;
  try {
    const stored = window.localStorage.getItem(storageKey(screen));
    return isView(stored) ? stored : fallback;
  } catch { return fallback; }
}

/**
 * The view a screen was last left in, kept per screen in this browser. The server and the first
 * render use the fallback, so hydration never disagrees; the stored choice follows at once.
 */
export function useViewPreference(screen: string, fallback: ItemView) {
  const view = useSyncExternalStore(subscribe, () => read(screen, fallback), () => fallback);
  const setView = useCallback((next: ItemView) => {
    memory.set(screen, next);
    try { window.localStorage.setItem(storageKey(screen), next); } catch { /* the memory copy holds it */ }
    for (const listener of listeners) listener();
  }, [screen]);
  return [view, setView] as const;
}
