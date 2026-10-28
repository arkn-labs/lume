'use client';

import { useCallback, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@/lib/utils';

const STEP = 16;

const listeners = new Set<() => void>();
/** What was chosen while storage is blocked, so the control still works for this visit. */
const unsaved = new Map<string, string | null>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => { listeners.delete(listener); window.removeEventListener('storage', listener); };
}

/** A layout choice kept in this browser. The server and the first paint see `null`, the design's default. */
export function useStoredLayout(key: string) {
  const storageKey = `lume:${key}`;
  const value = useSyncExternalStore(subscribe, () => {
    try { return window.localStorage.getItem(storageKey); } catch { return unsaved.get(storageKey) ?? null; }
  }, () => null);
  const update = useCallback((next: string | null) => {
    try {
      if (next === null) window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, next);
    } catch { unsaved.set(storageKey, next); }
    listeners.forEach(listener => listener());
  }, [storageKey]);
  return [value, update] as const;
}

/**
 * A width the person chose by dragging. `null` means "as designed": the caller keeps its own
 * default (often a clamp that follows the window) until a drag sets a number.
 */
export function useStoredWidth(key: string) {
  const [stored, store] = useStoredLayout(`width:${key}`);
  const saved = Number(stored);
  const width = stored !== null && Number.isFinite(saved) && saved > 0 ? saved : null;
  const update = useCallback((next: number | null) => store(next === null ? null : String(Math.round(next))), [store]);
  return [width, update] as const;
}

/**
 * The line between two columns that resizes the one before it, or with `resizes="after"` the one
 * after it. Drag it, or focus it and use the arrows (Home and End for the limits); a double click
 * goes back to the designed width. `measure` returns the column's current width, so a drag starts
 * from what is on screen.
 */
export function ResizeHandle({ label, min, max, value, measure, onResize, onReset, className, resizes = 'before' }: {
  label: string; min: number; max: number; value: number | null;
  measure(): number; onResize(width: number): void; onReset(): void; className?: string; resizes?: 'before' | 'after';
}) {
  // Moving right widens the column before the line and narrows the one after it.
  const sign = resizes === 'after' ? -1 : 1;
  const drag = useRef<{ x: number; width: number } | null>(null);
  const [active, setActive] = useState(false);
  const clamp = (width: number) => Math.min(max, Math.max(min, width));
  const current = value ?? measure();

  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, width: measure() };
    setActive(true);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    onResize(clamp(drag.current.width + sign * (event.clientX - drag.current.x)));
  }
  function up(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    drag.current = null;
    setActive(false);
    event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function key(event: KeyboardEvent<HTMLDivElement>) {
    const next = event.key === 'ArrowLeft' ? current - sign * STEP : event.key === 'ArrowRight' ? current + sign * STEP
      : event.key === 'Home' ? min : event.key === 'End' ? max : null;
    if (next === null) return;
    event.preventDefault();
    onResize(clamp(next));
  }

  return (
    <div role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0}
      aria-valuemin={Math.round(min)} aria-valuemax={Math.round(max)} aria-valuenow={Math.round(clamp(current))}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} onDoubleClick={onReset}
      data-active={active || undefined}
      className={cn('group/resize relative z-10 flex shrink-0 cursor-col-resize touch-none select-none justify-center outline-none', className)}>
      {/* The visible line is 1px; the hit area is the handle's own width. */}
      <span aria-hidden="true" className="h-full w-px bg-transparent transition-colors duration-150 ease-(--ease) group-hover/resize:bg-border-strong group-focus-visible/resize:bg-ring group-data-active/resize:bg-ring" />
    </div>
  );
}
