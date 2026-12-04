"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/components/lume/canvas-navigation";
import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon } from "@/components/ui/icons";
import { quietTrigger } from "@/components/agenda-filters";
import { Chip } from "@/components/canvas/canvas-controls";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { adminHref } from "./admin-href";

export type AdminFilterOption = { label: string; href: string; selected: boolean };

/**
 * A filter menu matching DESIGN.md's `FilterMenu quiet`: muted text at rest, `selected` fill only
 * when narrowed away from its default. Pass `quiet={false}` to render the full pill Chip.
 */
export function AdminFilterMenu({ label, active, options, quiet = true }: {
  label: string;
  active: boolean;
  options: AdminFilterOption[];
  quiet?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {quiet ? (
          <button type="button" className={cn(quietTrigger, active ? "bg-selected text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground aria-expanded:bg-accent")}>
            <span className="max-w-52 truncate">{label}</span>
            <CaretDownIcon aria-hidden="true" className="size-3!" />
          </button>
        ) : (
          <Chip menu pressed={active}>{label}</Chip>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-80 overflow-y-auto">
        {options.map(option => (
          <DropdownMenuItem key={option.href} asChild>
            <Link href={option.href} prefetch={false} aria-current={option.selected ? "true" : undefined}>
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.selected && <CheckIcon aria-hidden />}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A filter toggle (on or off); quiet by default so filters never look like section navigation. */
export function AdminFilterChip({ href, pressed, quiet = true, children }: {
  href: string;
  pressed: boolean;
  quiet?: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  if (quiet) {
    return (
      <button type="button" aria-pressed={pressed} onClick={() => router.push(href)}
        className={cn(quietTrigger, pressed ? "bg-selected text-foreground font-medium" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>
        {children}
      </button>
    );
  }
  return <Chip pressed={pressed} onClick={() => router.push(href)}>{children}</Chip>;
}

/**
 * URL-backed "Procurar aqui" input for server-rendered admin lists. Keeps every other filter
 * parameter and updates the URL after a short pause or on Enter/Escape.
 */
export function AdminSearchInput({ basePath, params, paramKey = "q", initialValue, label = "Procurar aqui", className }: {
  basePath: string;
  params: Record<string, string | number | undefined | null>;
  paramKey?: string;
  initialValue: string;
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initialValue);
  const [prevInitial, setPrevInitial] = useState(initialValue);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (initialValue !== prevInitial) {
    setPrevInitial(initialValue);
    setValue(initialValue);
  }

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function commit(next: string) {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const trimmed = next.trim();
    if (trimmed === initialValue.trim()) return;
    router.push(adminHref(basePath, { ...params, page: undefined, [paramKey]: trimmed || undefined }));
  }

  function handleChange(next: string) {
    setValue(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(next), 320);
  }

  return (
    <form role="search" onSubmit={(event) => { event.preventDefault(); commit(value); }}
      className={cn("flex h-11 min-w-0 items-center gap-2 rounded-full border border-input bg-background px-3 text-muted-foreground focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 md:h-[34px] md:w-64", className)}>
      <MagnifyingGlassIcon aria-hidden="true" className="size-3.5 shrink-0" />
      <input type="search" aria-label={label} placeholder={label} value={value}
        onChange={(event) => handleChange(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Escape" && value) { event.preventDefault(); setValue(""); commit(""); } }}
        className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-subtle-foreground md:text-[13.5px]" />
    </form>
  );
}
