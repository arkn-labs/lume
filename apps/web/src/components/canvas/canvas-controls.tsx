import type { ComponentProps, CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { CaretDownIcon } from "@/components/ui/icons";
import { Hint } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * The controls of the prototype's module and administration views (`Main.dc.html`, `admBloco` and
 * `admTabela`): filter chips, status pills, the data table, KPI tiles, a labelled field, and the
 * trail over a page opened from a module.
 */

/**
 * The 44px bar over a page opened from a module (`v.pagina`): the way back in the secondary ink,
 * a slash, the current page in medium weight, and the page's quiet actions at the end.
 */
export function CanvasTrail({ back, icon, current, actions }: {
  /** Where the way back leads: a route, or a view of the same page (a list behind an open item). */
  back: { label: string } & ({ href: string; onClick?: never } | { onClick: () => void; href?: never });
  icon: ReactNode;
  current: ReactNode;
  actions?: ReactNode;
}) {
  const backClass = "flex h-11 shrink-0 items-center gap-1.5 rounded-full px-2 text-muted-foreground transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring md:h-7 [&_svg]:size-3.5";
  const backBody = <><span aria-hidden="true" className="flex">{icon}</span>{back.label}</>;
  return (
    <div className="sticky top-0 z-[2] flex h-11 shrink-0 items-center gap-1.5 border-b border-border bg-background px-2 text-[13px] md:px-4">
      <nav aria-label="Trilha" className="flex min-w-0 flex-1 items-center gap-1.5">
        {back.href !== undefined ? <Link href={back.href} className={backClass}>{backBody}</Link>
          : <button type="button" onClick={back.onClick} className={backClass}>{backBody}</button>}
        <span aria-hidden="true" className="text-subtle-foreground">/</span>
        <span aria-current="page" className="min-w-0 truncate font-medium">{current}</span>
      </nav>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}

/** A quiet action on the trail: 30px (44px on a phone) in the secondary ink. */
export const trailAction = "h-11 gap-1.5 px-2.5 text-[13px] text-muted-foreground md:h-[30px] [&_svg]:size-3.5";

/** Hover and focus change color only, over the landing's 150ms and its curve. */
export const colorShift = "transition-colors duration-150 ease-(--ease)";

/**
 * The landing's module pill, for a choice or a filter: 36px (44px on a phone), 14px, `secondary`
 * with a `selected` hover when off, ink when on.
 */
export function Chip({ pressed = false, menu = false, className, children, ...props }: ComponentProps<"button"> & {
  pressed?: boolean;
  /** Opens a menu of options (a dropdown trigger): shows a chevron and leaves aria-pressed to the toggles. */
  menu?: boolean;
}) {
  return (
    <button type="button" aria-pressed={menu ? undefined : pressed} className={cn(
      "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-sm whitespace-nowrap max-md:h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 [&_svg:not([class*='size-'])]:size-3.5",
      colorShift,
      pressed ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground hover:bg-selected aria-expanded:bg-selected",
      className)} {...props}>
      {children}
      {menu && <CaretDownIcon aria-hidden="true" className="size-3" />}
    </button>
  );
}

export type Choice<Value extends string> = {
  value: Value;
  label: string;
  /** Draws the option as a round icon pill; its label becomes its name and its hint. */
  icon?: ReactNode;
  /** Explains an option with text, as a hint. */
  hint?: string;
};

/**
 * One choice among a few, as a row of `Chip`s: the one look for every segmented toggle (grid or
 * list, Escritório or Google pessoal, Abertas or Arquivadas). The chosen pill is ink.
 */
export function ChoiceGroup<Value extends string>({ label, value, options, onChange, className }: {
  label: string;
  /** Nothing is chosen yet while it is null. */
  value: Value | null;
  options: readonly Choice<Value>[];
  onChange: (value: Value) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex shrink-0 items-center gap-1", className)}>
      {options.map(option => (
        <Hint key={option.value} label={option.hint ?? (option.icon ? option.label : undefined)}>
          <Chip pressed={value === option.value} aria-label={option.icon ? option.label : undefined}
            className={option.icon ? "w-9 px-0 max-md:w-11" : undefined} onClick={() => onChange(option.value)}>
            {option.icon ?? option.label}
          </Chip>
        </Hint>
      ))}
    </div>
  );
}

export type StatusTone = "success" | "warning" | "danger" | "lume" | "muted";

const statusText: Record<StatusTone, string> = {
  success: "text-success-ink font-medium",
  warning: "text-warning-ink font-medium",
  danger: "text-destructive font-medium",
  lume: "text-brand-ink font-medium",
  muted: "text-muted-foreground",
};

/** A state as colored words, with no container: green done or safe, amber attention, red wrong or late, blue the Lume. */
export function StatusText({ tone = "muted", className, children }: { tone?: StatusTone; className?: string; children: ReactNode }) {
  return <span className={cn(statusText[tone], className)}>{children}</span>;
}

const barTone: Record<StatusTone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  lume: "bg-brand",
  muted: "bg-border-strong",
};

/**
 * Parts of a whole as one bar, each segment as wide as its value; parts worth zero stay out. `label`
 * is the accessible name and says in words what the colors show. With `units`, every unit is its own
 * equal segment, for counts small enough to read one by one (3 of 7 tasks).
 */
export function SegmentedBar({ parts, label, units = false, className }: { parts: readonly { value: number; tone: StatusTone }[]; label: string; units?: boolean; className?: string }) {
  const shown = parts.filter((part) => part.value > 0);
  const segments = units ? shown.flatMap((part) => Array.from({ length: part.value }, () => ({ value: 1, tone: part.tone }))) : shown;
  return (
    <div role="img" aria-label={label} className={cn("flex h-2 w-full gap-[3px]", className)}>
      {segments.map((part, index) => <span key={index} className={cn("min-w-2 rounded-full", barTone[part.tone])} style={{ flexGrow: part.value, flexBasis: 0 }} />)}
    </div>
  );
}

/** A person as their initials, in a round muted tile. An address reads by its parts ("contato@rocha" is CR). */
export function InitialsAvatar({ name, className }: { name: string; className?: string }) {
  const initials = name.trim().split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((word) => word.charAt(0)).join('').toUpperCase();
  return <span aria-hidden="true" className={cn("grid size-[38px] shrink-0 place-items-center rounded-full bg-muted text-[13px] text-muted-foreground", className)}>{initials}</span>;
}

/** A status in a capsule. It is leaving the office: new screens use `StatusText`. */
export function Pill({ tone = "muted", className, children }: { tone?: "muted" | "accent"; className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex h-[22px] shrink-0 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap",
      tone === "accent" ? "bg-brand-soft text-brand-ink" : "bg-muted text-muted-foreground", className)}>
      {children}
    </span>
  );
}

/** A label above its control: 12px in the secondary ink, 6px apart. */
export function Field({ label, htmlFor, className, children }: { label: ReactNode; htmlFor: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-xs text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

/** Equal KPI tiles, 12px apart: two per line on a phone, one line from `md`. */
export function KpiRow({ className, children }: { className?: string; children: ReactNode }) {
  return <dl className={cn("grid grid-cols-2 gap-3 md:auto-cols-fr md:grid-flow-col md:grid-cols-none", className)}>{children}</dl>;
}

/** One figure on a raised 12px tile. Goes inside `KpiRow`. */
export function Kpi({ label, value, size = "default" }: { label: ReactNode; value: ReactNode; size?: "default" | "small" }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card px-4 py-3.5">
      <dt className="text-[12.5px] text-muted-foreground">{label}</dt>
      <dd className={cn("truncate font-mono leading-[1.45] tracking-[-0.01em]", size === "small" ? "text-lg" : "text-[21px]")}>{value}</dd>
    </div>
  );
}

export type DataColumn<Row> = {
  header: string;
  /** A grid track: a fixed width such as "96px", or "minmax(0, 1fr)" for the column that takes the rest. */
  width: string;
  align?: "start" | "end";
  mono?: boolean;
  /** 14px medium, for the name that identifies the row. */
  strong?: boolean;
  cell: (row: Row) => ReactNode;
  /** A quieter second line under the cell. */
  sub?: (row: Row) => ReactNode;
  /** The cell holds a control (a button, a link, a menu): it sits above the row link of `rowHref`. */
  interactive?: boolean;
  /** Left out on a phone, where the row stacks without headers: for figures that only read with their column name. */
  phone?: false;
};

/**
 * Rows on a shared grid under a 12px header and a hairline, 46px tall (58px with second lines).
 * On a phone each row stacks: the flexible column on top, the others on one quiet line below it,
 * and the header stays for screen readers only.
 */
export function DataTable<Row>({ label, columns, rows, rowKey, rowHref, tall = false, highlight, empty }: {
  label: string;
  columns: readonly DataColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** Opens the row: the flexible column becomes a link stretched over the whole row. */
  rowHref?: (row: Row) => string;
  tall?: boolean;
  /** Rows the Lume prepared or changed, in the brand tint. */
  highlight?: (row: Row) => boolean;
  empty?: ReactNode;
}) {
  const primary = Math.max(0, columns.findIndex(column => column.width.includes("fr")));
  const align = (column: DataColumn<Row>) => column.align === "end" ? "md:items-end md:text-right" : "items-start";
  return (
    <div role="table" aria-label={label} className="flex min-w-0 flex-col gap-0.5"
      style={{ "--columns": columns.map(column => column.width).join(" ") } as CSSProperties}>
      <div role="rowgroup" className="max-md:sr-only">
        <div role="row" className="grid grid-cols-(--columns) gap-4 border-b border-border px-3 pb-2 text-xs font-medium text-muted-foreground">
          {columns.map((column, index) => (
            <span key={index} role="columnheader" className={cn("min-w-0 truncate", column.align === "end" && "text-right")}>{column.header}</span>
          ))}
        </div>
      </div>
      <div role="rowgroup" className="flex flex-col gap-0.5">
        {rows.length === 0 && empty ? (
          <div role="row" className="px-3 py-3"><span role="cell" className="text-[13.5px] text-muted-foreground">{empty}</span></div>
        ) : rows.map(row => (
          <div key={rowKey(row)} role="row" className={cn(
            "flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-md px-3 py-2 transition-colors duration-150 ease-(--ease) hover:bg-accent md:grid md:grid-cols-(--columns) md:items-center md:gap-4 md:py-[7px]",
            tall ? "md:min-h-[58px]" : "md:min-h-[46px]", highlight?.(row) && "bg-brand-soft hover:bg-brand-soft",
            rowHref && "relative outline-offset-[-2px] outline-ring has-[[data-row-link]:focus-visible]:outline-2")}>
            {columns.map((column, index) => {
              const textClass = cn("max-w-full truncate",
                column.mono ? "font-mono text-[12.5px]" : column.strong ? "text-sm font-medium" : "text-[13.5px]",
                index !== primary && !column.mono && "max-md:text-[12.5px]");
              return (
                <span key={index} role="cell" className={cn("flex min-w-0 flex-col gap-0.5", align(column),
                  index === primary ? "order-first basis-full md:order-none md:basis-auto" : "text-muted-foreground md:text-foreground",
                  rowHref && column.interactive && "relative z-[1]", column.phone === false && "max-md:hidden")}>
                  {rowHref && index === primary
                    ? <Link href={rowHref(row)} data-row-link className={cn(textClass, "outline-none after:absolute after:inset-0")}>{column.cell(row)}</Link>
                    : <span className={textClass}>{column.cell(row)}</span>}
                  {column.sub && <span className="max-w-full truncate text-xs text-muted-foreground">{column.sub(row)}</span>}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
