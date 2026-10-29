"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Inline renaming in a list of conversations (the sidebar's Recentes and the panel's history). The row
 * being renamed swaps its label for `RenameField`; Enter or Esc gives the focus back to the row's link,
 * a click elsewhere leaves it where the person put it.
 */
export function useInlineRename(onRename: (id: string, title: string) => void) {
  const [editing, setEditing] = useState<string | null>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const returnTo = useRef<string | null>(null);
  useEffect(() => {
    if (editing !== null || !returnTo.current) return;
    rows.current.get(returnTo.current)?.focus();
    returnTo.current = null;
  }, [editing]);
  return {
    editing,
    start: (id: string) => setEditing(id),
    /** The row's link or button, which takes the focus back after Enter or Esc. */
    rowRef: (id: string) => (element: HTMLElement | null) => { if (element) rows.current.set(id, element); },
    finish(id: string, original: string, next: string | null, refocus: boolean) {
      if (refocus) returnTo.current = id;
      setEditing(null);
      if (next !== null && next !== original) onRename(id, next);
    },
  };
}

/** The 120 characters the API accepts for a conversation's name. */
export const MAX_CONVERSATION_TITLE = 120;

/**
 * The row's label as a text field, its current title selected. Enter or leaving the field saves a
 * changed, non-empty name; Esc cancels. `onDone` gets the trimmed name (or null to keep it) and whether
 * the key that ended it should send the focus back to the row.
 */
export function RenameField({ title, onDone, className }: { title: string; onDone: (next: string | null, refocus: boolean) => void; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const ended = useRef(false);
  useLayoutEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  function end(refocus: boolean, keep: boolean) {
    if (ended.current) return;
    ended.current = true;
    const next = input.current?.value.trim() ?? "";
    onDone(keep || !next ? null : next, refocus);
  }
  return (
    // `data-inline-rename`: the phone's menu sheet leaves Esc to the field instead of closing.
    <input ref={input} type="text" data-inline-rename="" defaultValue={title} aria-label="Nome da conversa" maxLength={MAX_CONVERSATION_TITLE} autoComplete="off" spellCheck={false}
      onKeyDown={(event) => {
        if (event.key === "Enter") { event.preventDefault(); end(true, false); }
        else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); end(true, true); }
      }}
      onBlur={() => end(false, false)}
      // 16px on a phone, so iOS does not zoom into the field.
      className={cn("w-full min-w-0 rounded-md bg-background px-2.5 text-foreground outline-none ring-2 ring-ring max-md:text-base", className)} />
  );
}
