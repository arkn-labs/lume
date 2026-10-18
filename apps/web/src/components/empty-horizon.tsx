import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** An empty screen's sentence over a quiet sunrise: the landing's horizon, in the office's hues. */
export function EmptyHorizon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative isolate overflow-hidden rounded-lg px-6 pt-32 pb-10 text-center", className)}>
      <div aria-hidden="true" className="horizon-soft absolute inset-0 -z-10" />
      <p className="mx-auto max-w-[440px] text-[14.5px] leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}
