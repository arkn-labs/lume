import Link from "next/link";
import type { ReactNode } from "react";
import { CaretRightIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { textAction } from "./canvas-controls";

type Width = "default" | "wide" | "full";

/** A view inside the canvas: one centered column, 880px for modules, 1120px for wide views, and 1480px for full-bleed grids. */
export function CanvasPage({ width = "default", className, children }: { width?: Width; className?: string; children: ReactNode }) {
  return (
    <div className={cn("mx-auto flex w-full flex-col gap-8 px-4 pt-[18px] pb-10 md:gap-14 md:px-12 md:pt-10 md:pb-16",
      width === "default" ? "max-w-[880px]" : width === "wide" ? "max-w-[1120px] md:px-10 md:pt-7" : "max-w-[1480px] md:px-8 md:pt-7", className)}>
      {children}
    </div>
  );
}

/** A view's title, at the landing's tight leading: 28px on a phone, 38px from `md`, 400. */
export const viewTitle = "font-heading text-[28px] leading-[1.1] font-normal tracking-[-0.025em] text-balance md:text-[38px]";

/** The view's header: a short line above the title, the title, and its actions on the right. */
export function CanvasHeader({ eyebrow, title, actions, className }: { eyebrow?: ReactNode; title: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <header className={cn("flex flex-wrap items-end gap-3", className)}>
      <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1 md:gap-1.5">
        {eyebrow && <p className="text-[13px] text-muted-foreground">{eyebrow}</p>}
        <h1 className={viewTitle}>{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** A titled block of a view, with an optional quiet action such as "Ver todos". */
export function CanvasSection({ title, action, label, className, children }: { title: ReactNode; action?: ReactNode; label?: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={label} className={cn("flex flex-col gap-[18px]", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-heading text-[20px] tracking-[-0.015em]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The text action of a section header ("Ver todos"): medium, underlined in the control edge at rest (`textAction`). */
export function CanvasSectionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn(textAction, "h-7")}>
      {children}
    </Link>
  );
}

type RowLead =
  | { icon?: ReactNode; control?: never }
  | {
    /** An interactive element in place of the icon, such as the checkbox that completes a task. */
    control: ReactNode;
    icon?: never;
  };

type RowProps = RowLead & {
  title: ReactNode;
  /** One line of context under the title. */
  detail?: ReactNode;
  /** Text at the end: a time, a date or a value. */
  meta?: ReactNode;
  /** A second line under `meta` in stacked rows: a status in words. */
  status?: ReactNode;
  /** A brand dot before `meta`: the item needs the person soon. */
  urgent?: boolean;
  stacked?: boolean;
  href?: string;
  onClick?: () => void;
  /** Accessible name when the visible text is not the action's name, such as "Assistir: <título>". */
  label?: string;
  className?: string;
};

/**
 * One row of a canvas list: 8px corners (10px on the phone), a quiet hover, the icon in the secondary
 * ink. A row with `href` ends in a 14px caret, so it reads as a way somewhere before the pointer finds it.
 */
export function CanvasRow({ icon, control, title, detail, meta, status, urgent = false, stacked = false, href, onClick, label, className }: RowProps) {
  const interactive = Boolean(href || onClick);
  // A link or a button cannot hold another control, so with one the title takes the action and stretches over the row.
  const stretched = interactive && Boolean(control);
  const titleClass = "truncate text-[14.5px] font-medium";
  const actionClass = cn(titleClass, "text-left outline-none after:absolute after:inset-0");
  const titleNode = !stretched ? <span className={titleClass}>{title}</span>
    : href ? <Link href={href} prefetch={false} aria-label={label} data-row-action className={actionClass}>{title}</Link>
    : <button type="button" aria-label={label} data-row-action onClick={onClick} className={actionClass}>{title}</button>;
  const body = (
    <>
      {control ? <span className="relative z-[1] flex shrink-0">{control}</span>
        : icon && <span aria-hidden="true" className="flex shrink-0 text-muted-foreground [&_svg]:size-4">{icon}</span>}
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        {titleNode}
        {detail && <span className="truncate text-[13px] text-muted-foreground">{detail}</span>}
      </span>
      {urgent && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-brand" />}
      {(meta || status) && (
        <span className="flex shrink-0 flex-col items-end gap-px md:min-w-[5.75rem]">
          {meta && <span className="text-[13px] tabular-nums text-muted-foreground">{meta}</span>}
          {status && <span className="text-xs text-muted-foreground">{status}</span>}
        </span>
      )}
      {/* A row that leads to another place says so at rest, as the Cofre's folder rows do. */}
      {href && <CaretRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />}
    </>
  );
  const rowClass = cn("-mx-2 flex items-center gap-3 rounded-[10px] px-2 text-left transition-colors duration-150 ease-(--ease) md:-mx-3 md:rounded-md md:px-3",
    stacked || detail ? "min-h-14 py-2" : "min-h-[52px] py-1.5 md:min-h-11",
    interactive && "outline-offset-[-2px] outline-ring hover:bg-accent",
    interactive && (stretched ? "relative has-[[data-row-action]:focus-visible]:outline-2" : "focus-visible:outline-2"),
    className);
  if (stretched || !interactive) return <div className={rowClass}>{body}</div>;
  if (href) return <Link href={href} prefetch={false} aria-label={label} className={rowClass}>{body}</Link>;
  return <button type="button" aria-label={label} onClick={onClick} className={cn(rowClass, "w-[calc(100%+1rem)] md:w-[calc(100%+1.5rem)]")}>{body}</button>;
}

/** A raised card in a grid of the canvas: 12px corners, a hairline that darkens on hover. As a button, its children must be inline (spans). */
export function CanvasCard({ href, onClick, className, children }: { href?: string; onClick?: () => void; className?: string; children: ReactNode }) {
  const cardClass = cn("flex flex-col overflow-hidden rounded-lg border border-border bg-card text-left transition-colors duration-150 ease-(--ease)",
    (href || onClick) && "hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", className);
  if (href) return <Link href={href} prefetch={false} className={cardClass}>{children}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cardClass}>{children}</button>;
  return <div className={cardClass}>{children}</div>;
}
