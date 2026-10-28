"use client";

import type { ReactNode } from "react";
import { InfoIcon } from "@/components/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Hint } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * A small "i" beside a concept that has no control of its own (a section, a setting, a card's
 * title). Hovering or focusing it shows the explanation as a tooltip; a click or a tap opens the
 * same words in a popover, which is how a phone reads it. `about` names the concept for screen
 * readers ("Sobre Associados").
 */
export function InfoHint({ about, children, side = "top", align = "center", className }: {
  about: string;
  children: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  className?: string;
}) {
  return (
    <Popover>
      <Hint label={children} side={side} align={align}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Sobre ${about}`}
            className={cn("inline-grid size-6 shrink-0 place-items-center rounded-full text-subtle-foreground outline-none transition-colors duration-150 ease-(--ease) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:text-foreground max-md:-m-2.5 max-md:size-11", className)}>
            <InfoIcon className="size-3.5" aria-hidden="true" />
          </button>
        </PopoverTrigger>
      </Hint>
      <PopoverContent side={side} align={align} className="w-64 p-3 text-[13px] leading-[1.45] text-pretty">{children}</PopoverContent>
    </Popover>
  );
}
