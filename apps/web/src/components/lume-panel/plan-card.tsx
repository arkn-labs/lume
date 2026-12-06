"use client";

import { useContext, useId, type ReactNode } from "react";
import Link from "next/link";
import { CaretDownIcon, CheckCircleIcon, CircleIcon, CircleNotchIcon, MinusCircleIcon, WarningCircleIcon } from "@/components/ui/icons";
import { SegmentedBar, StatusText, type StatusTone } from "@/components/canvas/canvas-controls";
import { cn } from "@/lib/utils";
import { DocumentLinksContext, documentIdFrom } from "./chat-context";
import { MODULE_ICONS } from "./icons";
import { planProgress, type Plan, type PlanStep, type StepState } from "./plan";

const STATE_ICON: Record<StepState, typeof CheckCircleIcon> = {
  done: CheckCircleIcon, running: CircleNotchIcon, needs: WarningCircleIcon, failed: WarningCircleIcon, cancelled: MinusCircleIcon, pending: CircleIcon,
};
const STATE_LABEL: Record<StepState, string> = {
  done: "Concluída", running: "Em andamento", needs: "Precisa de você", failed: "Não concluída", cancelled: "Cancelada", pending: "Pendente",
};
const STATE_TONE: Record<StepState, string> = {
  done: "text-success", running: "text-brand-ink", needs: "text-warning", failed: "text-destructive", cancelled: "text-subtle-foreground", pending: "text-border-strong",
};
const STATE_TITLE: Record<StepState, string> = {
  done: "text-muted-foreground", running: "text-foreground", needs: "font-medium text-foreground", failed: "text-foreground", cancelled: "text-muted-foreground", pending: "text-muted-foreground",
};
const STATE_BAR: Record<StepState, StatusTone> = { done: "success", running: "lume", needs: "warning", failed: "danger", cancelled: "muted", pending: "muted" };

/** "Abrir": a document opens in the canvas (or beside the chat), a download downloads, a page navigates. */
export function OpenStep({ href, title, className }: { href: string; title: string; className?: string }) {
  const documents = useContext(DocumentLinksContext);
  const documentId = documentIdFrom(href);
  const look = cn("-mr-2.5 inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[13px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:h-11", className);
  if (href.startsWith("/api/")) return <a href={href} download className={look} aria-label={`Baixar: ${title}`}>Baixar</a>;
  if (documentId && documents) return <button type="button" className={look} aria-label={`Abrir: ${title}`} onClick={() => documents.open(documentId, title)}>Abrir</button>;
  return <Link href={href} className={look} aria-label={`Abrir: ${title}`}>Abrir</Link>;
}

function StepIcon({ state, className }: { state: StepState; className?: string }) {
  const Icon = STATE_ICON[state];
  return <span className={cn("flex pt-px", STATE_TONE[state], className)}>
    <Icon className={cn("size-4", state === "running" && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
    <span className="sr-only">{STATE_LABEL[state]}: </span>
  </span>;
}

/** The way down to the confirmation card a step waits on. */
function ConfirmStep({ approvalId, title }: { approvalId: string; title: string }) {
  function reveal() {
    const card = document.getElementById(`approval-${approvalId}`);
    card?.scrollIntoView({ block: "center" });
    card?.focus({ preventScroll: true });
  }
  return <button type="button" onClick={reveal} aria-label={`Confirmar: ${title}`} className="-mr-2.5 inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-[13px] font-medium text-warning-ink outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring max-md:h-11">Confirmar</button>;
}

function StepRow({ step, index }: { step: PlanStep; index: number }) {
  return (
    <li className="flex min-h-9 items-center gap-2.5 py-1.5">
      <StepIcon state={step.state} />
      <span className="w-4 shrink-0 font-mono text-[11.5px] tabular-nums text-subtle-foreground" aria-hidden="true">
        {index + 1}.
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("text-[13.5px] leading-[1.35] break-words", STATE_TITLE[step.state])}>{step.title}</span>
        {/* A finished step is its title; only what is under way or went wrong has more to say. */}
        {step.detail && (step.state === "running" || step.state === "failed") && <span className="line-clamp-1 text-[12.5px] leading-[1.4] break-words text-muted-foreground">{step.detail}</span>}
      </span>
      {step.approvalId && step.state === "needs" ? <ConfirmStep approvalId={step.approvalId} title={step.title} /> : step.href && <OpenStep href={step.href} title={step.title} />}
    </li>
  );
}

/** The declared plan's steps as one list, without the card around them. */
export function PlanStepList({ plan }: { plan: Plan }) {
  return <ol className="flex flex-col divide-y divide-border/50">{plan.steps.map((step, index) => <StepRow key={step.id} step={step} index={index} />)}</ol>;
}

/** The card's ground, shared with the steps a collapsed row shows. */
export const planSurface = "horizon-card px-4 py-3.5";

/**
 * One row that hides or shows the turn's steps. The person's choice is kept by the caller, so it
 * wins over the default (open while running or when a step needs the person, closed after the turn).
 */
export function PlanDisclosure({ summary, expanded, onToggle, children }: { summary: string; expanded: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <div>
      <button type="button" aria-expanded={expanded} aria-controls={id} onClick={onToggle} className="flex min-h-9 w-full items-center gap-2 rounded-md border border-border/70 bg-card/60 px-3 py-1.5 text-left text-[13px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:border-border-strong hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11">
        <CaretDownIcon className={cn("size-4 shrink-0 transition-transform duration-150 ease-(--ease) motion-reduce:transition-none", !expanded && "-rotate-90")} aria-hidden="true" />
        <span className="min-w-0 flex-1 break-words">{summary}</span>
      </button>
      {expanded && <div id={id} className="mt-2">{children}</div>}
    </div>
  );
}

/** The turn's steps in one card, updated in place: a bar of what happened, then done, running and waiting for the person. */
export function PlanCard({ plan, running = false }: { plan: Plan; running?: boolean }) {
  const progress = planProgress(plan);
  return (
    <section aria-label="Plano da Justisia" className={planSurface}>
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-2">
          <h3 className="text-[13px] font-medium tracking-[-0.01em] text-foreground">Plano da Justisia</h3>
          <span className="font-mono text-[11.5px] tabular-nums text-muted-foreground">
            {plan.done}/{plan.steps.length}
          </span>
        </div>
        <p className="flex flex-wrap gap-x-3 text-[12.5px]">
          {plan.needs > 0 && <StatusText tone="warning">{plan.needs === 1 ? "1 precisa de você" : `${plan.needs} precisam de você`}</StatusText>}
          {plan.failed > 0 && <StatusText tone="danger">{plan.failed === 1 ? "1 com falha" : `${plan.failed} com falha`}</StatusText>}
        </p>
      </header>
      <SegmentedBar className="mt-2.5 mb-2 h-1.5" label={progress} parts={plan.steps.map((step) => ({ value: 1, tone: STATE_BAR[step.state] }))} />
      {running && <p className="sr-only" aria-live="polite">{progress}</p>}
      <PlanStepList plan={plan} />
    </section>
  );
}

/** A turn with a single step shows it as one quiet line instead of a card. */
export function ToolLine({ step }: { step: PlanStep }) {
  const ModuleIcon = step.module ? MODULE_ICONS[step.module] : null;
  const failed = step.state === "failed";
  const running = step.state === "running";
  return (
    <p className={cn("flex items-center gap-2 text-[13px] leading-5", failed ? "text-destructive" : "text-muted-foreground")}>
      {failed ? <WarningCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />
        : running ? <CircleNotchIcon className="size-3.5 shrink-0 animate-spin text-brand-ink motion-reduce:animate-none" aria-hidden="true" />
        : ModuleIcon ? <ModuleIcon className="size-3.5 shrink-0" aria-hidden="true" /> : <CheckCircleIcon className="size-3.5 shrink-0" aria-hidden="true" />}
      <span className="min-w-0 flex-1 break-words">{step.title}{step.detail && <span className="text-subtle-foreground">: {step.detail}</span>}</span>
      {step.href && <OpenStep href={step.href} title={step.title} className="-my-1" />}
    </p>
  );
}
