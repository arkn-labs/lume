'use client';

import type { ReactNode } from 'react';
import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon } from '@/components/ui/icons';
import { Chip, colorShift } from '@/components/canvas/canvas-controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

export type FilterOption = { value: string; label: string };

/** The quiet filter under a module's tabs, like Início's "Caso ou pasta": muted text, no fill until chosen. */
export const quietTrigger = `inline-flex h-[30px] max-w-full shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-11 [&_svg]:size-3.5 ${colorShift}`;

/**
 * A filter that opens its choices (the prototype's "Situação: Abertos" chip). The first option is
 * the unfiltered one; with another chosen the trigger names it and takes the selected fill. `quiet`
 * draws it as the muted filter under a module's tabs, with its `icon`.
 */
export function FilterMenu({ label, value, options, onChange, quiet = false, icon, showChoice = false }: {
  label: string; value: string; options: readonly FilterOption[]; onChange: (value: string) => void; quiet?: boolean; icon?: ReactNode;
  /** The trigger always names the choice, for a filter with no unfiltered state (Origem, Período). */
  showChoice?: boolean;
}) {
  const chosen = options.find(option => option.value === value);
  const active = Boolean(chosen) && chosen !== options[0] && !showChoice;
  const name = `${label}: ${chosen?.label ?? options[0]?.label}`;
  const text = <span className="max-w-48 truncate">{showChoice ? chosen?.label ?? label : active ? `${label}: ${chosen!.label}` : label}</span>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {quiet ? (
          <button type="button" aria-label={name} className={cn(quietTrigger, active ? 'bg-selected text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground aria-expanded:bg-accent')}>
            {icon}{text}<CaretDownIcon aria-hidden="true" className="size-3!" />
          </button>
        ) : (
          <Chip menu pressed={active} aria-label={name}>{text}</Chip>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-80 overflow-y-auto">
        {options.map(option => (
          <DropdownMenuItem key={option.value} role="menuitemradio" aria-checked={option.value === value} onSelect={() => onChange(option.value)}>
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
            {option.value === value && <CheckIcon aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The 34px search field of the prototype's module headers: a hairline box with the glass inside. */
export function SearchField({ label, value, onChange, className }: { label: string; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <label className={cn('flex h-11 min-w-0 items-center gap-2 rounded-md border border-input px-2.5 text-muted-foreground focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 md:h-[34px] md:w-60', className)}>
      <MagnifyingGlassIcon aria-hidden="true" className="size-3.5 shrink-0" />
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={event => onChange(event.target.value)}
        className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-subtle-foreground md:text-[13.5px]" />
    </label>
  );
}

