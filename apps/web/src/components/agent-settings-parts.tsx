import type { ReactNode } from "react";
import { WarningCircleIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/**
 * The pieces every block of "Personalizar Lume" is made of, so rules, knowledge and the document
 * template read as one family: a heading with its short description and a usage meter, the content,
 * then the actions.
 */

export async function errorMessage(response: Response, fallback: string) {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? fallback;
}

export function SettingsSection({ id, title, description, meter, children }: {
  id: string; title: string; description: ReactNode; meter?: ReactNode; children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
          <h2 id={id} className="text-[17px] tracking-[-0.01em]">{title}</h2>
          <p className="max-w-xl text-[13.5px] text-muted-foreground">{description}</p>
        </div>
        {meter}
      </header>
      {children}
    </section>
  );
}

/**
 * How much of a limit is taken: a figure and a thin bar. The bar is ink, and turns `brand` from 90%,
 * where the limit starts to need the person. `caption` says what happens past the limit.
 */
export function UsageBar({ label, used, limit, valueText, caption }: {
  label: string; used: number; limit: number; valueText: string; caption?: ReactNode;
}) {
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="flex w-full flex-col gap-1.5 sm:w-52">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[12.5px] text-muted-foreground">{label}</span>
        <span className="font-mono text-[12.5px]" aria-live="polite">{valueText}</span>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)} aria-valuetext={valueText}
        className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", percent >= 90 ? "bg-brand" : "bg-foreground")} style={{ width: `${percent}%` }} />
      </div>
      {caption && <p className="text-xs text-muted-foreground">{caption}</p>}
    </div>
  );
}

/** A quiet block for a section with nothing in it: what it is for, and the action that fills it. */
export function EmptyState({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/60 px-5 py-5">
      <div className="flex max-w-xl flex-col gap-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-[13.5px] text-muted-foreground">{children}</p>
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function InlineError({ message, className }: { message: string; className?: string }) {
  if (!message) return null;
  return <p role="alert" className={cn("flex items-start gap-2 text-[13.5px] text-destructive", className)}><WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{message}</p>;
}

/** The size of a document's text for a row: "820 caracteres", "12 mil caracteres". */
export const thousands = (value: number) => value >= 1000 ? `${Math.round(value / 1000).toLocaleString("pt-BR")} mil` : value.toLocaleString("pt-BR");
