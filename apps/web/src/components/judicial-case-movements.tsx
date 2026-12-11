"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CircleNotchIcon, PaperclipIcon, WarningCircleIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import {
  formatDateTime, type JudicialCaseCover, type JudicialJob, type JudicialMovement, type JudicialSource,
} from "@/components/judicial-common";
import { courtDate, movementState, movementWhen, partiesSummary } from "@/lib/judicial/movement-display";
import { readableName } from "@/lib/judicial/publication-display";
import { cn } from "@/lib/utils";

/**
 * Cover and movements ("andamentos") of a confirmed link on a source that follows the proceeding
 * by looking it up in the court (docs/plano-pje-tjpe.md, Frente 1).
 *
 * Party names and movement text are written by third parties: they are rendered as plain text
 * only. A movement is what the court registered, not an intimation, and a document the court ties
 * to a movement cannot be opened from here, so the mark beside it only says that it exists.
 */

const PAGE_SIZE = 8;

type MovementsPage = {
  movements: JudicialMovement[];
  nextCursor: string | null;
  links: JudicialCaseCover[];
};

type Loaded = {
  movements: JudicialMovement[];
  cover: JudicialCaseCover | null;
  nextCursor: string | null;
};

export type LinkMovements = {
  data: Loaded | null;
  /** The request for the movements itself failed; `data` keeps what an earlier one brought. */
  failed: boolean;
  more: "idle" | "loading" | "error";
  /** The older movements the last "Ver andamentos anteriores" added, for focus and announcement. */
  appended: { focusId: string; count: number } | null;
  loadMore: () => Promise<void>;
  retry: () => void;
};

function movementsUrl(linkId: string, cursor?: string): string {
  const params = new URLSearchParams({ linkId, limit: String(PAGE_SIZE) });
  if (cursor) params.set("cursor", cursor);
  return `/api/judicial/movements?${params}`;
}

/**
 * Reads the newest movements of one link, and again whenever `reloadKey` changes: the panel passes
 * the link's latest collection there, so a refresh that settles brings its movements in.
 */
export function useLinkMovements(linkId: string, enabled: boolean, reloadKey: string): LinkMovements {
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState<LinkMovements["more"]>("idle");
  const [appended, setAppended] = useState<LinkMovements["appended"]>(null);
  // A page of older movements that answers after the list was read again belongs to the old list.
  const generation = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    // Deferred by a tick, as the panel does, so the first render is the loading state.
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(movementsUrl(linkId), { cache: "no-store" });
        if (cancelled) return;
        if (!response.ok) {
          setFailed(true);
          return;
        }
        const page = (await response.json()) as MovementsPage;
        if (cancelled) return;
        generation.current += 1;
        setData({
          movements: page.movements,
          cover: page.links.find((cover) => cover.linkId === linkId) ?? null,
          nextCursor: page.nextCursor,
        });
        setFailed(false);
        setMore("idle");
        setAppended(null);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [linkId, enabled, reloadKey, attempt]);

  async function loadMore() {
    if (!data?.nextCursor || more === "loading") return;
    const cursor = data.nextCursor;
    const startedAt = generation.current;
    setMore("loading");
    try {
      const response = await fetch(movementsUrl(linkId, cursor), { cache: "no-store" });
      if (startedAt !== generation.current) return;
      if (!response.ok) {
        setMore("error");
        return;
      }
      const page = (await response.json()) as MovementsPage;
      if (startedAt !== generation.current) return;
      const known = new Set(data.movements.map((movement) => movement.id));
      const older = page.movements.filter((movement) => !known.has(movement.id));
      const focusId = older[0]?.id ?? data.movements.at(-1)?.id;
      setData((current) => current ? { ...current, movements: [...current.movements, ...older], nextCursor: page.nextCursor } : current);
      setAppended(focusId ? { focusId, count: older.length } : null);
      setMore("idle");
    } catch {
      if (startedAt === generation.current) setMore("error");
    }
  }

  function retry() {
    setFailed(false);
    setAttempt((value) => value + 1);
  }

  return { data, failed, more, appended, loadMore, retry };
}

const note = "max-w-[62ch] text-sm text-muted-foreground";

export function CaseMovements({ source, job, movements, gazetteLinked, busy, onRefresh }: {
  source: JudicialSource | undefined;
  /** The link's latest collection as the panel polls it; newer than the one read with the movements. */
  job: JudicialJob | undefined;
  movements: LinkMovements;
  /** This case also has a confirmed link on a gazette source, so publications keep arriving. */
  gazetteLinked: boolean;
  busy: boolean;
  onRefresh: () => void;
}) {
  const headingId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const { data, failed, more, appended, loadMore, retry } = movements;

  // The older movements enter under the button that asked for them; the focus follows to the first.
  useEffect(() => {
    if (!appended) return;
    for (const item of listRef.current?.children ?? []) {
      if (item instanceof HTMLElement && item.dataset.movement === appended.focusId) {
        item.focus();
        return;
      }
    }
  }, [appended]);

  if (!data) {
    return (
      <section aria-labelledby={headingId} className="pb-6 pl-6">
        <h3 id={headingId} className="text-sm font-medium">Andamentos</h3>
        {failed ? (
          <RequestError onRetry={retry} />
        ) : (
          <div role="status" className="mt-4 grid gap-5">
            <span className="sr-only">Carregando os andamentos…</span>
            {[0, 1, 2].map((row) => (
              <div key={row} className="grid gap-2" aria-hidden="true">
                <div className="h-3 w-28 rounded-sm bg-muted" />
                <div className="h-4 w-3/4 max-w-[420px] rounded-sm bg-muted" />
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  const { cover } = data;
  const latestJob = job ?? cover?.lastJob ?? undefined;
  const state = movementState({ source, job: latestJob, lastCollectedAt: cover?.lastCollectedAt, movementCount: data.movements.length });
  const shown = data.movements.length > 0;
  const parties = partiesSummary(cover?.parties);
  const organ = readableName(cover?.organName);
  const filedOn = courtDate(cover?.filedAt);

  return (
    <section aria-labelledby={headingId} className="pb-6 pl-6">
      {(parties || organ || filedOn) && (
        <div className="mb-6 min-w-0">
          {parties && <p className="text-[14.5px] font-medium [overflow-wrap:anywhere]">{parties}</p>}
          {(organ || filedOn) && (
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-muted-foreground">
              {organ && <span className="[overflow-wrap:anywhere]">{organ}</span>}
              {filedOn && <span className="tabular-nums">Ajuizado em {filedOn}</span>}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id={headingId} className="text-sm font-medium">Andamentos</h3>
        <p role="status" className="text-[13px] tabular-nums text-muted-foreground">
          {state === "consulting" ? (
            <span className="inline-flex items-center gap-1.5">
              <CircleNotchIcon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Consultando o tribunal…
            </span>
          ) : cover?.lastCollectedAt ? `Consultado em ${formatDateTime(cover.lastCollectedAt)}` : null}
        </p>
      </div>

      {failed && <RequestError onRetry={retry} />}

      {state === "consulting" && !shown && (
        <p className={cn(note, "mt-3")}>
          {cover?.lastCollectedAt
            ? "Os andamentos aparecem aqui quando a consulta terminar."
            : "Esta é a primeira consulta deste processo. Os andamentos aparecem aqui quando ela terminar."}
        </p>
      )}

      {state === "not_consulted" && (
        <p className={cn(note, "mt-3")}>
          O tribunal ainda não foi consultado para este processo. A consulta é feita automaticamente, e Atualizar faz uma agora.
        </p>
      )}

      {state === "empty" && <p className={cn(note, "mt-3")}>O tribunal não registra andamentos neste processo.</p>}

      {state === "unavailable" && (
        <div className="mt-3 max-w-[62ch] text-sm">
          <p className="font-medium text-warning-ink">A consulta pública do tribunal não mostra este processo.</p>
          <p className="mt-1 text-muted-foreground">
            Ele pode tramitar em segredo de justiça.
            {gazetteLinked && " As publicações deste caso continuam chegando pelo Diário de Justiça Eletrônico Nacional."}
            {shown && " Os andamentos abaixo são de consultas anteriores."}
          </p>
        </div>
      )}

      {state === "source_inactive" && (
        <p className={cn(note, "mt-3")}>
          A consulta a este tribunal ainda não está ativa na Justisia.
          {shown ? " Os andamentos abaixo são de consultas anteriores." : " Os andamentos aparecem aqui quando ela for ativada."}
        </p>
      )}

      {state === "failed" && (
        <div className="mt-3 grid justify-items-start gap-3">
          <p className="flex items-start gap-2 text-sm text-destructive">
            <WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              {shown
                ? "A última consulta ao tribunal falhou. Os andamentos abaixo são da consulta anterior."
                : "Não foi possível consultar o tribunal."}
            </span>
          </p>
          <Button type="button" variant="outline" disabled={busy} onClick={onRefresh}>
            {busy && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            Tentar novamente
          </Button>
        </div>
      )}

      {shown && (
        <ol ref={listRef} className="mt-4">
          {data.movements.map((movement, index) => {
            const when = movementWhen(movement);
            const newest = index === 0;
            const last = index === data.movements.length - 1;
            return (
              <li
                key={movement.id}
                data-movement={movement.id}
                tabIndex={-1}
                className="grid grid-cols-[11px_minmax(0,1fr)] gap-x-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {/* The rail: one marker per movement, the most recent one filled. */}
                <span className="flex flex-col items-center" aria-hidden="true">
                  <span className={cn("mt-1 size-[11px] shrink-0 rounded-full", newest ? "bg-foreground" : "border border-border-strong bg-background")} />
                  {!last && <span className="mt-1 w-px flex-1 bg-border" />}
                </span>
                <div className={cn("min-w-0", !last && "pb-5")}>
                  <p className="text-[13px] tabular-nums text-muted-foreground">
                    {when.dateTime ? <time dateTime={when.dateTime}>{when.date}{when.time && ` às ${when.time}`}</time> : when.date}
                  </p>
                  <p className={cn("mt-0.5 whitespace-pre-line text-sm [overflow-wrap:anywhere]", newest && "font-medium")}>{movement.text}</p>
                  {movement.hasLinkedDocuments && (
                    <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                      <PaperclipIcon className="size-3.5 shrink-0" aria-hidden="true" />
                      Com documento nos autos
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {shown && data.nextCursor && (
        <div className="mt-5 grid justify-items-start gap-2">
          {more === "error" && (
            <p className="flex items-start gap-2 text-sm text-destructive" role="alert">
              <WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>Não foi possível carregar os andamentos anteriores.</span>
            </p>
          )}
          {/* aria-disabled, not disabled: the focus stays on the button while the page loads. */}
          <Button
            type="button"
            variant="outline"
            aria-disabled={more === "loading"}
            className="aria-disabled:opacity-50"
            onClick={() => { if (more !== "loading") void loadMore(); }}
          >
            {more === "loading" && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {more === "loading" ? "Carregando…" : "Ver andamentos anteriores"}
          </Button>
        </div>
      )}

      {/* What this source does not give yet, said once and in the reader's terms. */}
      {state !== "source_inactive" && (
        <p className="mt-6 max-w-[62ch] text-[13px] text-muted-foreground">
          Por enquanto, a consulta traz só os andamentos de processos públicos. As peças dos autos e os processos em segredo de justiça ainda não aparecem aqui.
        </p>
      )}

      <p role="status" className="sr-only">
        {appended && appended.count > 0
          ? `${appended.count} ${appended.count === 1 ? "andamento anterior carregado" : "andamentos anteriores carregados"}.`
          : ""}
      </p>
    </section>
  );
}

function RequestError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="mt-3 grid justify-items-start gap-3">
      <p className="flex items-start gap-2 text-sm text-destructive" role="alert">
        <WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>Não foi possível carregar os andamentos.</span>
      </p>
      <Button type="button" variant="outline" onClick={onRetry}>Tentar novamente</Button>
    </div>
  );
}
