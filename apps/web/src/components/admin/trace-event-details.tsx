"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatMs, prettyEventData, traceEventLabels } from "@/lib/agent-trace-format";
import { cn } from "@/lib/utils";

export type TraceEventSummary = {
  seq: number;
  kind: string;
  name: string | null;
  atMs: number;
  durationMs: number | null;
  dataBytes: number;
  data: string | null;
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

export function TraceEventDetails({ traceId, event }: { traceId: string; event: TraceEventSummary }) {
  const [data, setData] = useState<string | null>(event.data);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const formatted = useMemo(() => (data === null ? null : prettyEventData(data)), [data]);

  const handleToggle = (e: React.SyntheticEvent<HTMLDetailsElement>) => {
    if (!e.currentTarget.open || data !== null || loading) return;
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;

    fetch(`/api/platform/traces/${encodeURIComponent(traceId)}/events/${event.seq}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async res => {
        if (!res.ok) throw new Error("fetch_failed");
        const body = (await res.json()) as { data?: string };
        if (typeof body.data !== "string") throw new Error("invalid_payload");
        setData(body.data);
      })
      .catch(err => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("Não foi possível carregar os dados do evento.");
      })
      .finally(() => {
        if (abortRef.current === controller) setLoading(false);
      });
  };

  return (
    <details className="group rounded-md open:bg-muted/60" onToggle={handleToggle}>
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-0.5 rounded-md px-3 py-2 outline-offset-[-2px] outline-ring transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:outline-2 md:min-h-[46px] [&::-webkit-details-marker]:hidden">
        <span className="w-16 shrink-0 text-[12.5px] text-muted-foreground">+{formatMs(event.atMs)}</span>
        <span className={cn("text-[13.5px]", event.kind === "error" && "text-destructive")}>{traceEventLabels[event.kind] ?? event.kind}</span>
        {event.name && <span className="min-w-0 truncate font-mono text-[12.5px]">{event.name}</span>}
        <span className="ml-auto flex items-center gap-3 text-[12.5px] text-muted-foreground">
          {event.data === null && <span>{formatBytes(event.dataBytes)}</span>}
          {event.durationMs !== null && <span>{formatMs(event.durationMs)}</span>}
        </span>
      </summary>
      {formatted !== null ? (
        <pre className="mx-3 mb-3 max-h-96 overflow-auto rounded-md border border-border bg-card p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">{formatted}</pre>
      ) : loading ? (
        <p role="status" className="mx-3 mb-3 rounded-md border border-border bg-card p-3 text-xs text-muted-foreground">Carregando dados do evento…</p>
      ) : error ? (
        <p role="alert" className="mx-3 mb-3 rounded-md border border-border bg-card p-3 text-xs text-destructive">{error}</p>
      ) : null}
    </details>
  );
}
