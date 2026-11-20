import { isSendCapability, statusModule, toolModule, type ToolModule } from "./chat-status";
import { approvalSummary } from "./chat-approval-state";

/**
 * The Lume's plan for one turn. When the work takes several steps the Lume declares them first
 * (k5_ui_plan, kept as the message's `plan` part), and they wait as `pending`; each tool call that
 * runs marks the first declared step of its module. Without a declaration the plan is what the turn
 * did: the finished tool calls, the actions that wait for the person, and the step running now.
 */
export type StepState = "done" | "failed" | "running" | "needs" | "cancelled" | "pending";

export type PlanStep = {
  id: string;
  module: ToolModule | null;
  title: string;
  detail: string;
  state: StepState;
  /** What the step created or changed. */
  href?: string;
  /** The confirmation this step waits on. */
  approvalId?: string;
};

export type Plan = { steps: PlanStep[]; done: number; needs: number; failed: number; declared: boolean };

/** The tool that declares the plan is plumbing: it never shows as a step of its own. */
export const PLAN_TOOL = "k5_ui_plan";

/** A part of the assistant message as the thread holds it: `data-tool` and `data-approval`. */
export type PlanPart = { name: string; data: unknown };

export type ApprovalState = "pending" | "confirmed" | "cancelled" | "failed";
type ApprovalOutcome = { state: ApprovalState; result?: string };

/** The plan card appears from this many steps on; fewer read better as quiet lines. */
export const PLAN_MIN_STEPS = 2;

export const MODULE_LABELS: Record<ToolModule, string> = {
  case_pages: 'Notas', case_tasks: 'Tarefas do caso',
  vault: "Cofre", knowledge: "Cofre", runs: "Documentos", artifacts: "Documentos", conversations: "Conversas",
  memory: "Memória", citations: "Citações", ui: "Signum", session: "Sessão", platform: "Plataforma", judicial: "Processos",
  agenda: "Agenda", research: "Pesquisa", google: "Google", whatsapp: "WhatsApp", honorarios: "Honorários",
  calc: "Cálculos", collaboration: "Equipe", messages: "Mensagens", notifications: "Notificações",
  agent_settings: "Preferências do Sig", help: "Ajuda", web: "Web",
  portal: "Portal do cliente",
};

const text = (record: Record<string, unknown>, key: string) => typeof record[key] === "string" ? record[key] as string : undefined;
const recordOf = (value: unknown) => value && typeof value === "object" ? value as Record<string, unknown> : null;

/** "Pesquisou na web: vício construtivo" → action and detail. A summary without a colon is all action. */
export function splitSummary(summary: string): { title: string; detail: string } {
  const colon = summary.indexOf(":");
  if (colon < 0) return { title: summary.trim(), detail: "" };
  return { title: summary.slice(0, colon).trim(), detail: summary.slice(colon + 1).trim() };
}

type ToolCall = { callId: string; name: string; summary: string; failed: boolean; state: StepState; href?: string };

function toolCall(data: unknown, index: number): ToolCall | null {
  const record = recordOf(data);
  const summary = record && text(record, "summary");
  // Calls without a summary are the Lume's own plumbing; they were never shown. Nor is the plan's own call.
  if (!record || !summary || text(record, "name") === PLAN_TOOL) return null;
  return {
    callId: text(record, "callId") ?? `call-${index}`,
    name: text(record, "name") ?? `tool-${index}`,
    summary,
    failed: text(record, "state") === "failed",
    state: text(record, 'state') === 'running' ? 'running' : text(record, 'state') === 'awaiting_approval' ? 'needs' : ['interrupted', 'cancelled'].includes(text(record, 'state') ?? '') ? 'cancelled' : text(record, 'state') === 'failed' ? 'failed' : 'done',
    href: text(record, "href"),
  };
}

/** Repeated calls of one tool (three web searches) are one step of the plan. */
function toolSteps(calls: ToolCall[]): PlanStep[] {
  const groups = new Map<string, ToolCall[]>();
  for (const call of calls) groups.set(call.name, [...(groups.get(call.name) ?? []), call]);
  return [...groups.values()].map((group) => {
    const parts = group.map((call) => splitSummary(call.summary));
    const failed = group.filter((call) => call.failed).length;
    const details = [...new Set(parts.map((part) => part.detail).filter(Boolean))];
    const title = parts.find((_, index) => !group[index].failed)?.title ?? parts[0].title;
    const failures = failed && failed < group.length ? [failed === 1 ? "1 falhou" : `${failed} falharam`] : [];
    return {
      id: group[0].callId,
      module: toolModule(group[0].name),
      title,
      detail: [...details, ...failures].join(", "),
      state: group.some(call => call.state === 'running') ? 'running' : group.some(call => call.state === 'needs') ? 'needs' : group.some(call => call.state === 'cancelled') ? 'cancelled' : failed === group.length ? 'failed' : 'done',
      href: group.findLast((call) => call.href && !call.failed)?.href,
    };
  });
}

const APPROVAL_DETAIL: Record<ApprovalState, string> = {
  pending: "Precisa de você: confirme abaixo",
  confirmed: "Confirmado",
  cancelled: "Cancelado",
  failed: "Não concluído",
};
const APPROVAL_STEP: Record<ApprovalState, StepState> = { pending: "needs", confirmed: "done", cancelled: "cancelled", failed: "failed" };

/** The first line of what the Lume asks to do, without the colon that introduces its content. */
export function approvalTitle(summary: string): string {
  const line = approvalSummary(summary).split("\n").find((value) => value.trim())?.trim() ?? "";
  const title = line.replace(/:$/, "");
  return title.length > 90 ? `${title.slice(0, 87)}…` : title;
}

function approvalStep(data: unknown, decisions: ReadonlyMap<string, ApprovalOutcome>): PlanStep | null {
  const record = recordOf(data);
  const approvalId = record && text(record, "approvalId");
  if (!record || !approvalId) return null;
  const stored = text(record, "state") as ApprovalState | undefined;
  const outcome = decisions.get(approvalId) ?? { state: stored ?? "pending", result: text(record, "result") };
  const state = APPROVAL_STEP[outcome.state] ? outcome.state : "pending";
  return {
    id: approvalId,
    approvalId,
    module: toolModule(text(record, "capability") ?? ""),
    title: approvalTitle(text(record, "summary") ?? ""),
    detail: state === "pending" ? APPROVAL_DETAIL.pending : [APPROVAL_DETAIL[state], outcome.result].filter(Boolean).join(". "),
    state: APPROVAL_STEP[state],
  };
}

/** The steps the Lume declared for this message, the latest declaration winning. */
function declaredSteps(parts: readonly PlanPart[]): { title: string; module: ToolModule | null }[] {
  const plan = parts.findLast((part) => part.name === "plan");
  const steps = recordOf(plan?.data)?.steps;
  if (!Array.isArray(steps)) return [];
  return steps.flatMap((step) => {
    const record = recordOf(step);
    const title = record && text(record, "title");
    return title ? [{ title, module: (text(record, "module") as ToolModule | undefined) ?? null }] : [];
  });
}

/** Modules the person sees under one name ("Cofre" for vault and knowledge) count as one for the plan. */
const sameModule = (a: ToolModule | null, b: ToolModule | null) => a !== null && b !== null && MODULE_LABELS[a] === MODULE_LABELS[b];

/**
 * Lays what the turn did over what the Lume declared: each real step marks the first declared step of
 * its module that is still open and takes its title. A real step no declaration foresaw goes where it
 * happened, after the last declared step reached so far, so the list reads top to bottom in order. A
 * declared step nothing reached waits while the turn runs, and reads as cancelled once it ends.
 */
function overDeclared(declared: { title: string; module: ToolModule | null }[], real: PlanStep[], running: boolean): PlanStep[] {
  if (!declared.length) return real;
  const planned: PlanStep[] = declared.map((step, index) => ({ id: `planned-${index}`, module: step.module, title: step.title, detail: "", state: running ? "pending" : "cancelled" }));
  const taken = new Set<number>();
  // extras[k + 1] holds the unforeseen steps that came after declared step k (extras[0]: before any).
  const extras: PlanStep[][] = Array.from({ length: planned.length + 1 }, () => []);
  let reached = -1;
  for (const step of real) {
    const index = planned.findIndex((item, at) => !taken.has(at) && sameModule(item.module, step.module));
    if (index < 0) { extras[reached + 1].push(step); continue; }
    taken.add(index);
    reached = Math.max(reached, index);
    planned[index] = { ...step, id: step.id, title: planned[index].title, detail: step.state === "running" ? step.title : step.detail };
  }
  return [...extras[0], ...planned.flatMap((step, index) => [step, ...extras[index + 1]])];
}

/**
 * Builds the plan of one assistant message. `running` is the status line of the turn in progress
 * ("Consultando o Cofre…"), only for the newest message while it runs.
 */
export function buildPlan(parts: readonly PlanPart[], options: { running?: string | null; decisions?: ReadonlyMap<string, ApprovalOutcome> } = {}): Plan {
  const calls = parts.flatMap((part, index) => part.name === "tool" ? [toolCall(part.data, index)].filter((call): call is ToolCall => call !== null) : []);
  const approvals = parts.flatMap((part) => part.name === "approval" ? [approvalStep(part.data, options.decisions ?? new Map())].filter((step): step is PlanStep => step !== null) : []);
  const uniqueCalls = [...new Map(calls.map(call => [call.callId, call])).values()];
  const approvalTools = new Set(parts.flatMap(part => part.name === 'approval' && recordOf(part.data) ? [text(recordOf(part.data)!, 'capability')] : []));
  const declared = declaredSteps(parts);
  // Once the turn ends nothing is running: a call the stream left open (a dropped connection) was interrupted.
  const called = toolSteps(uniqueCalls.filter(call => !(call.state === 'needs' && approvalTools.has(call.name))));
  const real = [...(options.running ? called : called.map((step) => step.state === "running" ? { ...step, state: "cancelled" as const } : step)), ...approvals];
  // Without a declared plan the status line stands for the running step while no tool call shows as
  // running. A declared plan lists only its steps; the status line stays under the card.
  if (options.running && !declared.length && !real.some((step) => step.state === "running")) real.push({ id: "running", module: statusModule(options.running), title: options.running, detail: "", state: "running" });
  // A confirmation holds the turn open: what comes after it still waits, it was not given up.
  const steps = overDeclared(declared, real, Boolean(options.running) || approvals.some((step) => step.state === "needs"));
  return {
    steps,
    done: steps.filter((step) => step.state === "done").length,
    needs: steps.filter((step) => step.state === "needs").length,
    failed: steps.filter((step) => step.state === "failed").length,
    declared: declared.length > 0,
  };
}

/** One tool step as the thread streams it, for the effects that follow it (the canvas opening what it made). */
export type ToolStepData = { callId?: string; name?: string; summary: string; state?: string; href?: string; canvasAction?: "open" | "touch" };

/**
 * The tool steps of one assistant message, once per call. A step that waited for an approval takes
 * the approval's outcome: confirmed reads as completed, so what it created opens like any other.
 */
export function toolStepsOf(parts: readonly PlanPart[]): ToolStepData[] {
  const steps = new Map<string, ToolStepData>();
  for (const [index, part] of parts.entries()) {
    const data = part.name === "tool" ? recordOf(part.data) : null;
    const summary = data && text(data, "summary");
    if (!data || !summary) continue;
    const action = text(data, "canvasAction");
    const step: ToolStepData = {
      summary, name: text(data, "name"), callId: text(data, "callId"), href: text(data, "href"), state: text(data, "state"),
      canvasAction: action === "open" || action === "touch" ? action : undefined,
    };
    const approvalId = text(data, "approvalId");
    if (step.state === "awaiting_approval" && approvalId) {
      const approval = parts.map((other) => other.name === "approval" ? recordOf(other.data) : null).find((other) => other && text(other, "approvalId") === approvalId);
      const state = approval && text(approval, "state");
      if (state === "confirmed" || state === "cancelled" || state === "failed") {
        step.state = state === "confirmed" ? "completed" : state;
        step.summary = state === "confirmed" ? "Ação confirmada." : state === "cancelled" ? "Ação cancelada." : "A ação não foi concluída.";
      }
    }
    steps.set(step.callId ?? `unknown-${index}`, step);
  }
  return [...steps.values()];
}

/** Whether the turn reads as a plan: enough finished, waiting or declared steps, not counting the one running. */
export function showsPlan(plan: Plan): boolean {
  return plan.steps.filter((step) => step.state !== "running").length >= PLAN_MIN_STEPS;
}

function attentionParts(plan: Plan): string[] {
  const parts: string[] = [];
  if (plan.needs) parts.push(plan.needs === 1 ? "1 precisa de você" : `${plan.needs} precisam de você`);
  if (plan.failed) parts.push(plan.failed === 1 ? "1 com falha" : `${plan.failed} com falha`);
  return parts;
}

/** "2 de 4 etapas concluídas, 1 precisa de você": the plan card's bar in words. */
export function planProgress(plan: Plan): string {
  const total = plan.steps.length;
  return [`${plan.done} de ${total} ${total === 1 ? "etapa concluída" : "etapas concluídas"}`, ...attentionParts(plan)].join(", ");
}

/** Whether any step failed or still needs the person: such a turn stays open after it ends. */
export function planNeedsAttention(plan: Plan): boolean {
  return plan.needs > 0 || plan.failed > 0;
}

/** Steps show while the turn runs, and after it ends only when a step failed or needs the person. */
export function planDefaultExpanded(plan: Plan, running: boolean): boolean {
  return running || planNeedsAttention(plan);
}

/** The step to show on its own while the turn runs: the one running now, else the latest step. */
export function latestPlanStep(plan: Plan): PlanStep | null {
  return plan.steps.findLast((step) => step.state === "running") ?? plan.steps.at(-1) ?? null;
}

/** The line on the collapsed row after the turn: a declared plan reads "4 de 4 etapas concluídas", otherwise "3 ações". */
export function collapsedPlanSummary(plan: Plan): string {
  if (plan.declared) return planProgress(plan);
  const total = plan.steps.length;
  return [`${total} ${total === 1 ? "ação" : "ações"}`, ...attentionParts(plan)].join(", ");
}

/** What the person confirms, named by what the action does. */
export function confirmLabel(capability: string): string {
  if (/_(delete|remove)/.test(capability)) return "Confirmar exclusão";
  return isSendCapability(capability) ? "Confirmar envio" : "Confirmar";
}

const WRITES_DOCUMENT = /^k5_artifacts_(draft|revise|create|edit|update|page)$/;

/** The documents this turn wrote, each once with its latest title, for the cards under the answer. */
export function turnDocuments(parts: readonly PlanPart[]): { href: string; title: string }[] {
  const documents = new Map<string, string>();
  for (const step of toolStepsOf(parts)) {
    if (step.state !== "completed" || !step.href || !WRITES_DOCUMENT.test(step.name ?? "") || !/^\/app\/documents\/[^/]+$/.test(step.href)) continue;
    // The summary may add the citations to review after the title ("Réplica · 2 citações para conferir").
    documents.set(step.href, splitSummary(step.summary).detail.split(" · ")[0] || "Documento");
  }
  return [...documents].map(([href, title]) => ({ href, title }));
}
