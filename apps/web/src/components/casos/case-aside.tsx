"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckSquareIcon, PlusIcon, SquareIcon } from "@/components/ui/icons";
import { SegmentedBar, StatusText } from "@/components/canvas/canvas-controls";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { Avatar } from "@/components/profile/avatar";
import { CaseTaskDialog, caseTasksUrl, setCaseTaskDone, useCaseData, type CaseTasksData } from "@/components/case-collaboration";
import { avatarUrl } from "@/lib/profile-contract";
import type { CaseTask } from "@/lib/case-tasks/contracts";
import { cn } from "@/lib/utils";
import { CasePortal } from "@/components/client-portal/case-portal";
import { asideTasks } from "./case-page-model";
import { CaseMeetings } from "./case-meetings";

type Person = { id: string; name: string; avatarVersion?: string | null };
type People = { owner: Person | null; participants: Person[] };

const SHOWN = 6;

function AsideSection({ title, add, addLabel, action, id, children }: { title: string; add?: () => void; addLabel?: string; action?: ReactNode; id?: string; children: ReactNode }) {
  return (
    <section aria-label={title} id={id} className="flex scroll-mt-4 flex-col gap-2 py-5 first:pt-0 last:pb-0">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h2 className="font-heading text-[17px] tracking-[-0.01em]">{title}</h2>
        {action}
        {add && addLabel && <Hint label={addLabel}><Button variant="ghost" size="icon-sm" aria-label={addLabel} onClick={add}><PlusIcon aria-hidden="true" className="size-4" /></Button></Hint>}
      </div>
      {children}
    </section>
  );
}

function Quiet({ children, role }: { children: ReactNode; role?: "status" }) {
  return <p role={role} className="text-[13px] text-muted-foreground">{children}</p>;
}

function Failure({ error, retry }: { error: string; retry: () => void }) {
  return <div className="flex flex-wrap items-center gap-2"><p role="alert" className="text-[13px] text-destructive">{error}</p><Button variant="ghost" size="sm" onClick={retry}>Tentar novamente</Button></div>;
}

function More({ total, open, onToggle }: { total: number; open: boolean; onToggle: () => void }) {
  if (total <= SHOWN) return null;
  return <button type="button" onClick={onToggle} className="self-start rounded-full px-1 text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11">{open ? "Mostrar menos" : `Ver todas as ${total}`}</button>;
}

/**
 * The case's quiet column: Tarefas (progress over all the case's tasks, then the open ones without a
 * date and the latest done, a checkbox completes or reopens), Reuniões (the case's coming meetings,
 * shared with the Agenda), Pessoas (who works on the case) and,
 * when the case has a client, Com o cliente (what goes through the client's portal for this case).
 * Each "+" opens the existing flow: a task, or the share dialog. Prazos has its own line above the tabs.
 */
export function CaseAside({ caseId, focusTask, focusTasks, sharing, onShare }: {
  caseId: string;
  /** `task=<id>` of the address: the task is lit and scrolled into view. */
  focusTask?: string;
  /** `section=tasks`: the task lists are scrolled into view. */
  focusTasks: boolean;
  /** The share dialog is open; when it closes, Pessoas reloads. */
  sharing: boolean;
  onShare: () => void;
}) {
  const tasks = useCaseData<CaseTasksData>(caseTasksUrl(caseId));
  const people = useCaseData<People>(`/api/collaboration?caseId=${encodeURIComponent(caseId)}`);
  const [editing, setEditing] = useState<CaseTask | "new" | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [failure, setFailure] = useState("");
  const [allTodo, setAllTodo] = useState(false);
  const lists = tasks.data ? asideTasks(tasks.data.tasks) : null;
  const members = tasks.data?.members ?? [];
  const progress = tasks.data ? { done: tasks.data.tasks.filter(task => task.status === "completed").length, total: tasks.data.tasks.filter(task => task.status !== "cancelled").length } : null;

  const wasSharing = useRef(sharing);
  const reloadPeople = people.load;
  useEffect(() => {
    if (wasSharing.current && !sharing) void reloadPeople();
    wasSharing.current = sharing;
  }, [sharing, reloadPeople]);

  // A link to a task (search, Início, an approval) lands on it once the list is in.
  const loaded = Boolean(tasks.data);
  useEffect(() => {
    if (!loaded || (!focusTask && !focusTasks)) return;
    const target = (focusTask && document.getElementById(`case-task-${focusTask}`)) || document.getElementById("case-aside-tasks");
    target?.scrollIntoView({ block: "center" });
    if (focusTask) target?.querySelector<HTMLElement>("[data-task-open]")?.focus({ preventScroll: true });
  }, [loaded, focusTask, focusTasks]);

  async function toggle(task: CaseTask) {
    if (toggling) return;
    setToggling(task.id); setFailure("");
    try { await setCaseTaskDone(caseId, task, task.status !== "completed"); await tasks.load(); }
    catch (error) { setFailure(error instanceof Error ? error.message : "Não foi possível atualizar a tarefa."); }
    finally { setToggling(null); }
  }

  const rowClass = (task: CaseTask) => cn("relative -mx-2 flex min-h-9 min-w-0 items-center gap-2.5 rounded-md px-2 transition-colors duration-150 ease-(--ease) hover:bg-accent max-md:min-h-11",
    focusTask === task.id && "bg-selected hover:bg-selected");
  const openButton = (task: CaseTask, done = false) => (
    <button type="button" data-task-open onClick={() => setEditing(task)}
      className={cn("min-w-0 flex-1 truncate text-left text-[13.5px] outline-none after:absolute after:inset-0 focus-visible:after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring",
        done && "text-muted-foreground line-through")}>{task.title}</button>
  );

  const todo = lists ? (allTodo ? lists.todo : lists.todo.slice(0, SHOWN)) : [];

  return (
    <div className="flex flex-col divide-y divide-border">
      <AsideSection title="Tarefas" id="case-aside-tasks" addLabel="Nova tarefa" add={tasks.data ? () => setEditing("new") : undefined}>
        {progress && progress.total > 0 && (
          <div className="flex flex-col gap-1.5 pb-1">
            <SegmentedBar units className="h-1.5" label={`${progress.done} de ${progress.total} tarefas concluídas`}
              parts={[{ value: progress.done, tone: "success" }, { value: progress.total - progress.done, tone: "muted" }]} />
            <StatusText tone="success" className="text-[13px]">{progress.done} de {progress.total} concluídas</StatusText>
          </div>
        )}
        {tasks.error ? <Failure error={tasks.error} retry={() => void tasks.load()} />
          : !lists ? <Quiet role="status">Carregando tarefas…</Quiet>
          : !lists.todo.length ? <Quiet>{lists.deadlines.length ? "As tarefas com data estão em Prazos." : "Nenhuma tarefa neste caso ainda."}</Quiet>
          : <ul className="flex flex-col">{todo.map(task => {
            const done = task.status === "completed";
            const Box = done ? CheckSquareIcon : SquareIcon;
            return <li key={task.id} id={`case-task-${task.id}`} className={rowClass(task)}>
              <button type="button" role="checkbox" aria-checked={done} aria-label={done ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
                disabled={toggling !== null} onClick={() => void toggle(task)}
                className="relative z-10 -m-1.5 grid size-7 shrink-0 place-items-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 max-md:-m-2.5 max-md:size-11">
                <Box aria-hidden="true" className="size-4" />
              </button>
              {openButton(task, done)}
            </li>;
          })}</ul>}
        {lists && <More total={lists.todo.length} open={allTodo} onToggle={() => setAllTodo(value => !value)} />}
        {failure && <p role="alert" className="text-[13px] text-destructive">{failure}</p>}
      </AsideSection>

      <CaseMeetings caseId={caseId} section={props => <AsideSection {...props} />} />

      <AsideSection title="Pessoas" addLabel="Adicionar pessoa ao caso" add={onShare}>
        {people.error ? <Failure error={people.error} retry={() => void people.load()} />
          : !people.data ? <Quiet role="status">Carregando pessoas…</Quiet>
          : <ul className="flex flex-col gap-1">{[
            ...(people.data.owner ? [{ person: people.data.owner, role: "Responsável" }] : []),
            ...people.data.participants.filter(person => person.id !== people.data?.owner?.id).map(person => ({ person, role: "Participa do caso" })),
          ].map(({ person, role }) => <li key={person.id} className="flex min-h-10 min-w-0 items-center gap-2.5">
            <Avatar name={person.name} src={avatarUrl(person.id, person.avatarVersion ?? null)} className="size-7 min-w-7 text-[10.5px]" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[13.5px]">{person.name}</span>
              <span className="text-[12px] text-muted-foreground">{role}</span>
            </span>
          </li>)}</ul>}
      </AsideSection>

      <CasePortal caseId={caseId} section={props => <AsideSection {...props} />} />

      <CaseTaskDialog caseId={caseId} task={editing === "new" ? null : editing} dated={false} members={members}
        open={editing !== null} onOpenChange={open => { if (!open) setEditing(null); }} onSaved={() => tasks.load()} />
    </div>
  );
}
