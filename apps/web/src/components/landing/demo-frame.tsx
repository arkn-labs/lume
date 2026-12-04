"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AppIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export function Tab({ Icon, title, active, live }: { Icon: AppIcon; title: string; active?: boolean; live?: boolean }) {
  return (
    <span className={cn("flex h-8 shrink-0 items-center gap-[7px] rounded-full px-3 text-[13.5px]", active ? "glass text-foreground" : "text-muted-foreground")}>
      {live ? <span className="size-2 rounded-full bg-brand" /> : <Icon className="size-3.5 shrink-0 text-muted-foreground" />}
      <span className="max-w-[180px] truncate">{title}</span>
    </span>
  );
}

/** Draws its child at a fixed size and scales it to fit the box, like a screenshot that stays live. */
export function FitScale({ width, height, className, children }: { width: number; height: number; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      setScale(Math.min(w / width, h > 0 ? h / height : Number.POSITIVE_INFINITY, 1.25));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [width, height]);
  return (
    <div ref={box} className={cn("relative overflow-visible", className)}>
      <div className="absolute top-1/2 left-1/2" style={{ width, height, transform: `translate(-50%, -50%) scale(${scale})`, visibility: scale ? "visible" : "hidden" }}>{children}</div>
    </div>
  );
}
