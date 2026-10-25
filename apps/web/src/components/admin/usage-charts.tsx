"use client";

import Link from "next/link";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/utils";

/*
 * The charts of the administration's Uso: one series each, in `chart-mark`, on hairline grids.
 * Values are formatted by the server page, so these only lay them out. Every chart keeps a table
 * for screen readers, and the column chart answers the pointer and the arrow keys alike.
 */

export type ColumnPoint = { day: string; value: number; display: string; detail?: string };

const dayLabel = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** Round steps for the y axis: 0, a clean middle and a clean top at or above the highest value. */
function niceTop(max: number) {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find(candidate => candidate * power >= max) ?? 10;
  return step * power;
}

/** One column per day from a shared baseline, with a crosshair tooltip on hover and focus. */
export function DailyColumns({ label, points, formatTick, height = 168 }: {
  label: string;
  points: readonly ColumnPoint[];
  /** How a y-axis tick reads, such as "US$ 2". */
  formatTick: "usd" | "count";
  height?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const top = niceTop(Math.max(0, ...points.map(point => point.value)));
  const tick = (value: number) => formatTick === "usd"
    ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", maximumFractionDigits: value < 1 && value > 0 ? 2 : 0 }).format(value)
    : new Intl.NumberFormat("pt-BR", { notation: "compact" }).format(value);
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor((event.clientX - box.left) / box.width * points.length);
    setActive(Math.min(points.length - 1, Math.max(0, index)));
  };
  const step = (event: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, Home: -points.length, End: points.length };
    if (!(event.key in moves)) return;
    event.preventDefault();
    setActive(current => Math.min(points.length - 1, Math.max(0, (current ?? points.length - 1) + moves[event.key])));
  };
  const point = active === null ? null : points[active];
  const middle = Math.floor((points.length - 1) / 2);
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div aria-hidden className="flex flex-col justify-between pb-0 text-right font-mono text-[11px] leading-none text-muted-foreground" style={{ height }}>
          <span className="-translate-y-1/2">{tick(top)}</span>
          <span>{tick(top / 2)}</span>
          <span className="translate-y-1/2">{tick(0)}</span>
        </div>
        <div className="relative min-w-0" style={{ height }}>
          {[0, 0.5, 1].map(line => <div key={line} aria-hidden className="absolute inset-x-0 border-t border-border" style={{ top: `${line * 100}%` }} />)}
          <div role="img" aria-label={`${label}. Use as setas para ler cada dia.`} tabIndex={0}
            className="absolute inset-0 flex items-end gap-[2px] rounded-sm outline-offset-4 outline-ring focus-visible:outline-2"
            onPointerMove={pick} onPointerLeave={() => setActive(null)} onFocus={() => setActive(current => current ?? points.length - 1)}
            onBlur={() => setActive(null)} onKeyDown={step}>
            {points.map((entry, index) => (
              <div key={entry.day} className="flex h-full min-w-0 flex-1 items-end justify-center">
                <div className={cn("w-full max-w-6 rounded-t-[4px] bg-chart-mark transition-opacity",
                  active !== null && active !== index && "opacity-40")}
                  style={{ height: entry.value > 0 ? `max(2px, ${entry.value / top * 100}%)` : 0 }} />
              </div>
            ))}
          </div>
          {point && active !== null && (
            <div role="status" className="pointer-events-none absolute top-1 z-10 flex min-w-36 flex-col gap-0.5 rounded-md border border-border bg-popover px-3 py-2 text-[12.5px] shadow-[var(--shadow-float)]"
              style={{ left: `${(active + 0.5) / points.length * 100}%`, translate: active > points.length * 0.5 ? "calc(-100% - 12px) 0" : "12px 0" }}>
              <span className="text-muted-foreground">{dayLabel(point.day)}</span>
              <span className="font-mono text-[13.5px] text-foreground">{point.display}</span>
              {point.detail && <span className="text-muted-foreground">{point.detail}</span>}
            </div>
          )}
        </div>
        <span aria-hidden />
        <div aria-hidden className="relative mt-1.5 h-4 font-mono text-[11px] text-muted-foreground">
          {points.length > 0 && <span className="absolute left-0">{dayLabel(points[0].day)}</span>}
          {points.length > 2 && <span className="absolute -translate-x-1/2" style={{ left: `${(middle + 0.5) / points.length * 100}%` }}>{dayLabel(points[middle].day)}</span>}
          {points.length > 1 && <span className="absolute right-0">{dayLabel(points[points.length - 1].day)}</span>}
        </div>
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead><tr><th scope="col">Dia</th><th scope="col">Valor</th><th scope="col">Detalhe</th></tr></thead>
        <tbody>{points.map(entry => <tr key={entry.day}><th scope="row">{dayLabel(entry.day)}</th><td>{entry.display}</td><td>{entry.detail ?? ""}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

export type BarRow = { key: string; label: string; sub?: string; value: number; display: string; href?: string };

/** Ranked rows, each with its value at the end and a thin bar scaled to the largest. */
export function BarList({ label, rows, empty }: { label: string; rows: readonly BarRow[]; empty: string }) {
  if (!rows.length) return <p className="px-3 py-3 text-[13.5px] text-muted-foreground">{empty}</p>;
  const max = Math.max(...rows.map(row => row.value));
  return (
    <ol aria-label={label} className="flex min-w-0 flex-col">
      {rows.map(row => (
        <li key={row.key} className={cn("relative flex min-w-0 flex-col gap-1.5 rounded-md px-3 py-2.5", row.href && "transition-colors duration-150 ease-(--ease) hover:bg-accent has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-ring")}>
          <div className="flex min-w-0 items-baseline gap-3">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              {row.href
                ? <Link href={row.href} className="truncate text-[13.5px] font-medium outline-none after:absolute after:inset-0">{row.label}</Link>
                : <span className="truncate text-[13.5px] font-medium">{row.label}</span>}
              {row.sub && <span className="truncate text-xs text-muted-foreground">{row.sub}</span>}
            </span>
            <span className="shrink-0 font-mono text-[12.5px] tabular-nums">{row.display}</span>
          </div>
          <div aria-hidden className="h-1.5 w-full">
            <div className="h-full rounded-r-[4px] bg-chart-mark" style={{ width: max > 0 && row.value > 0 ? `max(2px, ${row.value / max * 100}%)` : 0 }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** How much of a limit is used: the fill in `chart-mark`, `destructive` once it reaches the limit. */
export function LimitMeter({ used, label }: { used: number; label: string }) {
  const share = Math.max(0, used);
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}
      aria-valuetext={`${Math.round(share * 100)}% usado`} className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full rounded-full", share >= 1 ? "bg-destructive" : "bg-chart-mark")} style={{ width: `${Math.min(1, share) * 100}%` }} />
    </div>
  );
}
