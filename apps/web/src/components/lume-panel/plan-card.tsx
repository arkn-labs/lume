"use client";

import { useContext, useId, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRightIcon, CaretDownIcon, CheckCircleIcon, CircleIcon, CircleNotchIcon, MinusCircleIcon, WarningCircleIcon } from "@/components/ui/icons";
import { InfoHint } from "@/components/ui/info-hint";
import { cn } from "@/lib/utils";
import { DocumentLinksContext, documentIdFrom } from "./chat-context";
import { MODULE_ICONS } from "./icons";
import { MODULE_LABELS, planSummary, type Plan, type PlanStep, type StepState } from "@k5/contracts/chat-plan";

const STATE_ICON: Record<StepState, typeof CheckCircleIcon> = {
  done: CheckCircleIcon, running: CircleNotchIcon, needs: WarningCircleIcon, failed: WarningCircleIcon, cancelled: MinusCircleIcon, pending: CircleIcon,
};
const STATE_LABEL: Record<StepState, string> = {
  done: "Concluída", running: "Em andamento", needs: "Precisa de você", failed: "Não concluída", cancelled: "Cancelada", pending: "Pendente",
};
const STATE_TONE: Record<StepState, string> = {
  done: "text-foreground", running: "text-brand-ink", needs: "text-brand-ink", failed: "text-destructive", cancelled: "text-subtle-foreground", pending: "text-border-strong",
};

/** "Abrir": a document opens in the canvas (or beside the chat), a download downloads, a page navigates. */
export function OpenStep({ href, title, className }: { href: string; title: string; className?: string }) {
  const documents = useContext(DocumentLinksContext);
  const documentId = documentIdFrom(href);
  const look = cn("inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12.5px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:h-11", className);
  const icon = <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />;
  if (href.startsWith("/api/")) return <a href={href} download className={look} aria-label={`Baixar: ${title}`}>Baixar{icon}</a>;
  if (documentId && documents) return <button type="button" className={look} aria-label={`Abrir: ${title}`} onClick={() => documents.open(documentId, title)}>Abrir{icon}</button>;
  return <Link href={href} className={look} aria-label={`Abrir: ${title}`}>Abrir{icon}</Link>;
}

function StepIcon({ state, className }: { state: StepState; className?: string }) {
  const Icon = STATE_ICON[state];
  return <span className={cn("flex pt-px", STATE_TONE[state], className)}>
    <Icon className={cn("size-4", state === "running" && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
    <span className="sr-only">{STATE_LABEL[state]}: </span>
  </span>;
}

function StepRow({ step }: { step: PlanStep }) {
  const ModuleIcon = step.module ? MODULE_ICONS[step.module] : null;
  const reached = step.state !== "cancelled" && step.state !== "pending";
  return (
    <li className="flex items-start gap-2.5 rounded-md p-2">
      <StepIcon state={step.state} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {step.module && ModuleIcon && <span className="flex items-center gap-[5px] text-xs font-medium text-muted-foreground max-md:hidden">
          <ModuleIcon className="size-3" aria-hidden="true" />{MODULE_LABELS[step.module]}
        </span>}
        <span className={cn("text-[13.5px] leading-[1.4] break-words max-md:text-sm", reached ? "text-foreground" : "text-muted-foreground")}>{step.title}</span>
        {/* A phone reads the module and the detail on one line under the title. */}
        {(step.detail || step.module) && <span className={cn("line-clamp-2 text-[12.5px] leading-[1.45] break-words text-muted-foreground", !step.detail && "md:hidden")}>
          {step.module && <span className="font-medium md:hidden">{MODULE_LABELS[step.module]}{step.detail && " · "}</span>}{step.detail}
        </span>}
      </span>
      {step.href && <OpenStep href={step.href} title={step.title} />}
    </li>
  );
}

/** The declared plan's steps as one list, without the card around them. */
export function PlanStepList({ plan }: { plan: Plan }) {
  return <ol className="flex flex-col p-1.5 max-md:p-1">{plan.steps.map((step) => <StepRow key={step.id} step={step} />)}</ol>;
}

/**
 * One row that hides or shows the turn's steps. The person's choice is kept by the caller, so it
 * wins over the default (open while running or when a step needs the person, closed after the turn).
 */
export function PlanDisclosure({ summary, expanded, onToggle, children }: { summary: string; expanded: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <div>
      <button type="button" aria-expanded={expanded} aria-controls={id} onClick={onToggle} className="flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11">
        <CaretDownIcon className={cn("size-4 shrink-0 transition-transform duration-150 ease-(--ease) motion-reduce:transition-none", !expanded && "-rotate-90")} aria-hidden="true" />
        <span className="min-w-0 flex-1 break-words">{summary}</span>
      </button>
      {expanded && <div id={id} className="mt-1.5">{children}</div>}
    </div>
  );
}

/** The turn's steps in one card, updated in place: done, running, waiting for the person. */
export function PlanCard({ plan, running = false }: { plan: Plan; running?: boolean }) {
  return (
    <section aria-label="Plano do Lume" className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-center gap-x-2 border-b border-border px-3.5 py-2.5 text-[13px]">
        <h3 className="text-[15px]">Plano do Lume</h3>
        <InfoHint about="o plano do Lume" side="bottom" align="start" className="max-md:hidden">Os passos deste pedido. Num trabalho de várias etapas o Lume lista os passos previstos no começo e marca cada um quando acontece. Um passo marcado como “Precisa de você” espera a sua resposta.</InfoHint>
        <span className="text-muted-foreground" aria-live={running ? "polite" : undefined}>{planSummary(plan)}</span>
      </header>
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
