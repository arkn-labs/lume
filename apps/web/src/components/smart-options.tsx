"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { CircleNotchIcon } from "@/components/ui/icons";
import { LumeLogo } from "@/components/lume-logo";
import { cn } from "@/lib/utils";

export type SmartOption = { id: string; label: string; description?: string; disabled?: boolean };

/** The working line: a spinner and what the Lume is doing, with a band of ink running through the words. The logo never moves. */
export function SmartWorking({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p role="status" className={cn("flex items-center gap-2.5 text-sm text-muted-foreground", className)}>
    <CircleNotchIcon aria-hidden="true" className="size-4 shrink-0 animate-spin text-brand-ink motion-reduce:animate-none" /><span className="lume-working-label">{children}</span>
  </p>;
}

/**
 * "Opções inteligentes": the Lume's actions for the current module, behind the logo, still.
 * Hover (or focus and Enter, or a tap) shows the options; each module passes its own list.
 */
export function SmartOptions({ options, onSelect, busy = false, label = "Opções inteligentes", align = "start", className }: {
  options: SmartOption[]; onSelect: (id: string) => void; busy?: boolean; label?: string; align?: "start" | "end"; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const list = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const viaKeyboard = useRef(false);
  const hoverable = useRef(false);
  useEffect(() => { hoverable.current = window.matchMedia("(hover: hover)").matches; }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const schedule = (next: boolean, delay: number) => {
    if (!hoverable.current) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(next), delay);
  };
  const items = () => [...(list.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled)") ?? [])];
  const onMenuKey = (event: KeyboardEvent) => {
    const all = items();
    const index = all.indexOf(document.activeElement as HTMLButtonElement);
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (move) { event.preventDefault(); all[(index + move + all.length) % all.length]?.focus(); }
    else if (event.key === "Home") { event.preventDefault(); all[0]?.focus(); }
    else if (event.key === "End") { event.preventDefault(); all.at(-1)?.focus(); }
  };

  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverAnchor asChild>
      <button ref={button} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} data-busy={busy || undefined}
        className={cn("relative grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-selected aria-expanded:text-foreground max-md:size-11", className)}
        onPointerEnter={event => { if (event.pointerType === "mouse") schedule(true, 120); }}
        onPointerLeave={event => { if (event.pointerType === "mouse") schedule(false, 220); }}
        onKeyDown={event => { if (["Enter", " ", "ArrowDown"].includes(event.key)) { event.preventDefault(); viaKeyboard.current = true; setOpen(true); } }}
        onClick={event => { if (event.detail === 0) return; window.clearTimeout(timer.current); setOpen(value => hoverable.current ? true : !value); }}>
        <LumeLogo className="size-5" />
        {busy && <span aria-hidden="true" className="absolute top-1 right-1 size-2 rounded-full bg-brand" />}
        {busy && <span className="sr-only">A Justisia está trabalhando…</span>}
      </button>
    </PopoverAnchor>
    <PopoverContent align={align} sideOffset={6} className="w-72 gap-0 rounded-xl p-1"
      onPointerEnter={() => schedule(true, 0)} onPointerLeave={() => schedule(false, 220)}
      // The mark is an anchor, not a Radix trigger: a tap on it toggles instead of counting as outside.
      onInteractOutside={event => { if (button.current?.contains(event.target as Node)) event.preventDefault(); }}
      onCloseAutoFocus={event => { event.preventDefault(); if (!document.activeElement || document.activeElement === document.body) button.current?.focus(); }}
      onOpenAutoFocus={event => { event.preventDefault(); if (viaKeyboard.current) requestAnimationFrame(() => items()[0]?.focus()); viaKeyboard.current = false; }}>
      <p className="px-3 pt-2 pb-1.5 text-[13px] text-muted-foreground">Justisia</p>
      <div ref={list} role="menu" aria-label={label} onKeyDown={onMenuKey}>
        {options.map(option => <button key={option.id} type="button" role="menuitem" disabled={option.disabled}
          onClick={() => { setOpen(false); onSelect(option.id); }}
          className="flex w-full flex-col items-start gap-0.5 rounded-md px-3 py-2.5 text-left transition-colors duration-150 ease-(--ease) outline-none hover:bg-accent focus-visible:bg-accent disabled:pointer-events-none disabled:opacity-50 max-md:min-h-11">
          <span className="text-sm font-medium">{option.label}</span>
          {option.description && <span className="text-xs text-muted-foreground">{option.description}</span>}
        </button>)}
      </div>
    </PopoverContent>
  </Popover>;
}
