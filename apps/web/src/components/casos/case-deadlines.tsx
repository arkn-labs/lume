"use client";

import { useState } from "react";
import { PlusIcon } from "@/components/ui/icons";
import { StatusText, type StatusTone } from "@/components/canvas/canvas-controls";
import { CaseTaskDialog, caseTasksUrl, useCaseData, type CaseTasksData } from "@/components/case-collaboration";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import type { CaseTask } from "@/lib/case-tasks/contracts";
import { cn } from "@/lib/utils";
import { asideTasks, deadlineTimeline, officeToday, TIMELINE_SHOWN, type DeadlineTone } from "./case-page-model";

const dotColor: Record<DeadlineTone | "today", string> = { danger: "bg-destructive", warning: "bg-warning", muted: "bg-[color-mix(in_srgb,var(--foreground)_22%,var(--canvas))]", today: "bg-brand" };
const statusTone: Record<DeadlineTone, StatusTone> = { danger: "danger", warning: "warning", muted: "muted" };
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A mark's shape on the line: a dot with its words beside it on a phone and under it from `md`. */
const markClass = "relative flex min-w-0 gap-3 text-left max-md:pb-4 max-md:last:pb-0 md:flex-1 md:flex-col md:gap-3 md:pr-4";
const dotClass = "relative z-[1] mt-0.5 size-4 shrink-0 rounded-full ring-4 ring-canvas md:mt-0";

/**
 * The case's deadlines as a line in time, late ones first and today marked among them. The marks are
 * evenly spaced, not to scale, because deadlines cluster; the words say when each one is. Past the
 * nearest few, the rest open as a list under the line.
 */
export function CaseDeadlines({ caseId, focusTask }: { caseId: string; focusTask?: string }) {
  const tasks = useCaseData<CaseTasksData>(caseTasksUrl(caseId));
  const [editing, setEditing] = useState<{ task: CaseTask | null } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const today = officeToday();
  const deadlines = tasks.data ? asideTasks(tasks.data.tasks).deadlines : [];
  const marks = deadlineTimeline(deadlines, today);
  const rest = deadlines.slice(TIMELINE_SHOWN);
  const expanded = showAll || rest.some((task) => task.id === focusTask);

  return (
    <section aria-label="Prazos" className="rounded-4xl bg-canvas px-6 py-5 max-md:rounded-[24px] max-md:px-5">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2 className="font-heading text-[20px] tracking-[-0.015em]">Prazos</h2>
        {tasks.data && <Hint label="Novo prazo"><Button variant="ghost" size="icon-sm" aria-label="Novo prazo" onClick={() => setEditing({ task: null })}><PlusIcon aria-hidden="true" className="size-4" /></Button></Hint>}
      </div>
      {tasks.error ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-[13.5px] text-destructive">{tasks.error}</p>
          <Button variant="ghost" size="sm" onClick={() => void tasks.load()}>Tentar novamente</Button>
        </div>
      ) : !tasks.data ? <p role="status" className="mt-3 text-[13.5px] text-muted-foreground">Carregando prazos…</p>
        : !deadlines.length ? <p className="mt-3 text-[13.5px] text-muted-foreground">Nenhum prazo aberto.</p>
        : (
          <>
            <ol className="relative mt-4 flex flex-col md:flex-row">
              <span aria-hidden="true" className="absolute top-2 bottom-2 left-[7px] w-0.5 bg-border-strong md:top-[7px] md:right-0 md:bottom-auto md:h-0.5 md:w-auto" />
              {marks.map((mark) => mark.kind === "today" ? (
                <li key="today" className={cn(markClass, "md:flex-none md:w-16 md:pr-0")}>
                  <span aria-hidden="true" className={cn(dotClass, dotColor.today)} />
                  <StatusText tone="lume" className="text-[13.5px]">Hoje</StatusText>
                </li>
              ) : (
                <li key={mark.task.id} id={`case-task-${mark.task.id}`} className={markClass}>
                  <span aria-hidden="true" className={cn(dotClass, dotColor[mark.tone])} />
                  <button type="button" data-task-open onClick={() => setEditing({ task: mark.task })}
                    className={cn("flex min-w-0 flex-col rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", focusTask === mark.task.id && "underline underline-offset-4")}>
                    <StatusText tone={statusTone[mark.tone]} className="text-[13.5px]">{capitalized(mark.phrase)}</StatusText>
                    <span className="text-[14px] leading-snug text-balance">{mark.task.title}</span>
                  </button>
                </li>
              ))}
            </ol>
            {rest.length > 0 && (
              <button type="button" aria-expanded={expanded} onClick={() => setShowAll((value) => !value)}
                className="mt-3 rounded-full text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11">
                {expanded ? "Mostrar menos" : `Ver todos os ${deadlines.length}`}
              </button>
            )}
            {expanded && rest.length > 0 && (
              <ul className="mt-2 flex flex-col">
                {rest.map((task) => (
                  <li key={task.id} id={`case-task-${task.id}`}>
                    <button type="button" data-task-open onClick={() => setEditing({ task })}
                      className="flex min-h-10 w-full items-center gap-3 rounded-md text-left text-[14px] outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                      <span className="min-w-0 flex-1 truncate">{task.title}</span>
                      <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">{task.dueOn!.slice(8, 10)}/{task.dueOn!.slice(5, 7)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      <CaseTaskDialog caseId={caseId} task={editing?.task ?? null} dated members={tasks.data?.members ?? []}
        open={editing !== null} onOpenChange={(open) => { if (!open) setEditing(null); }} onSaved={() => tasks.load()} />
    </section>
  );
}
