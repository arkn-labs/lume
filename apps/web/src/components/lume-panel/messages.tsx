"use client";

import { useContext, useEffect, useId, useMemo, useState } from "react";
import { ActionBarPrimitive, MessagePrimitive, useAuiState } from "@assistant-ui/react";
import { ArrowSquareOutIcon, ArrowsClockwiseIcon, CopyIcon, TreeStructureIcon } from "@/components/ui/icons";
import { Markdown } from "@/components/markdown";
import { InfoHint } from "@/components/ui/info-hint";
import { Hint } from "@/components/ui/tooltip";
import { SmartWorking } from "@/components/smart-options";
import { ChatAttachmentView } from "@/components/chat-attachment";
import Link from "next/link";
import { ChatMentionView } from "./chat-mention-view";
import { chatMentionSchema, type ChatMention } from "@k5/contracts/chat-mention-contract";
import { mentionsOutsideText, splitMentions } from "@k5/contracts/chat-mention-text";
import { workflowsInText } from "@/lib/chat-workflows";
import { THINKING } from "@k5/contracts/chat-status";
import type { CitationItem } from "@k5/contracts/citations/types";
import { citationGroups, citationLabel, toReview } from "@k5/contracts/citations/labels";
import { citationMarkdown, webReference } from "@k5/contracts/citations/web-references";
import { ApprovalCard } from "./approval-card";
import { ApprovalDecisionsContext, DocumentLinksContext, WorkingContext } from "./chat-context";
import { buildPlan, collapsedPlanSummary, latestPlanStep, planDefaultExpanded, showsPlan, toolStepsOf, type Plan, type PlanPart } from "@k5/contracts/chat-plan";
import { PlanCard, PlanDisclosure, PlanStepList, ToolLine } from "./plan-card";

/** The mentions of the message on screen and its typed text. */
function useUserMentions() {
  const content = useAuiState((state) => state.message.content);
  return useMemo(() => ({
    mentions: content.flatMap((part): ChatMention[] => {
      if (part.type !== "data" || part.name !== "mention") return [];
      const parsed = chatMentionSchema.safeParse(part.data);
      return parsed.success ? [parsed.data] : [];
    }),
    text: content.map((part) => part.type === "text" ? part.text : "").join("\n"),
  }), [content]);
}

const inlineMention = "font-medium text-brand-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm";

function UserText({ text }: { text: string }) {
  const { mentions } = useUserMentions();
  const workflows = workflowsInText(text);
  const segments = splitMentions(text, mentions);
  return <>{segments.map((segment, index) => !segment.mention ? segment.text
    : segment.mention.href ? <Link key={index} href={segment.mention.href} className={inlineMention}>{segment.text}</Link>
    : <span key={index} className="font-medium text-brand-ink">{segment.text}</span>)}{workflows.length > 0 && <span className="mt-1.5 flex flex-wrap gap-1.5">{workflows.map((workflow) => <span key={workflow.id} className="inline-flex max-w-full items-center gap-1.5 rounded-sm bg-background/80 px-2 py-1 text-xs text-foreground"><TreeStructureIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="truncate font-medium">Fluxo · {workflow.label}</span></span>)}</span>}</>;
}
/** A mention already marked in the text shows once; only one the text does not name keeps its chip. */
function UserMention({ data }: { data: ChatMention }) {
  const { text } = useUserMentions();
  return mentionsOutsideText(text, [data]).length ? <ChatMentionView data={data} /> : null;
}
/** The person's bubble; a request starting its conversation borrows it before the thread exists. */
export const userBubble = "max-w-[86%] rounded-[20px] bg-muted px-4 py-2.5 text-[15px] leading-[1.55] break-words whitespace-pre-wrap max-md:max-w-[88%] max-md:text-[15.5px]";

export function UserMessage() {
  return (
    <MessagePrimitive.Root className="flex justify-end">
      <div className={userBubble}>
        <MessagePrimitive.Parts components={{ Text: UserText, data: { by_name: { attachment: ChatAttachmentView, mention: UserMention } } }} />
      </div>
    </MessagePrimitive.Root>
  );
}

/** The model writes Markdown; this is what turns it into headings, lists and tables. */
function AssistantText({ text }: { text: string }) {
  const streaming = useAuiState((state) => state.message.isLast && state.thread.isRunning);
  const content = useAuiState((state) => state.message.content);
  const sources = useMemo(() => content.flatMap((part) => {
    if (part.type !== "data" || part.name !== "web-sources") return [];
    const parsed = webReference.array().safeParse(part.data && typeof part.data === "object" && "sources" in part.data ? part.data.sources : []);
    return parsed.success ? parsed.data : [];
  }), [content]);
  const prepared = useMemo(() => citationMarkdown(text, sources), [text, sources]);
  return <Markdown text={prepared} streaming={streaming} />;
}

type JurisprudenceData = {
  results?: Array<{ title: string; court: string; caseNumber: string | null; date: string | null; url: string; summary: string; relevanceLabel: string | null }>;
  note?: string;
};

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

/**
 * Case law the Lume found on the web. It is built from the tool result, not from the model's
 * prose, so every item carries the link the search returned and Jev's relevance, in plain text.
 */
function JurisprudenceList({ data }: { data: JurisprudenceData }) {
  const results = data?.results ?? [];
  return (
    <section aria-label="Jurisprudência encontrada na web" className="mt-4 grid gap-2">
      <h3 className="text-sm font-medium">Jurisprudência na web</h3>
      {results.length ? <ol className="grid gap-4">
        {results.map((item) => (
          <li key={item.url} className="grid gap-1">
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="group inline-flex items-start gap-1.5 text-sm font-medium leading-6 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="min-w-0 break-words">{item.title}</span><ArrowSquareOutIcon className="mt-1.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="sr-only"> (abre em nova aba)</span>
            </a>
            <p className="text-[13px] leading-5 text-subtle-foreground">
              {[item.court, item.caseNumber, item.date, hostOf(item.url)].filter(Boolean).join(" · ")}
              {item.relevanceLabel && <> · <span className="text-brand-ink">{item.relevanceLabel}</span></>}
            </p>
            {item.summary && <p className="line-clamp-3 text-[13px] leading-5 text-muted-foreground">{item.summary}</p>}
          </li>
        ))}
      </ol> : null}
      {data?.note && <p className="text-xs text-subtle-foreground">{data.note} Confira o inteiro teor antes de citar.</p>}
    </section>
  );
}

/**
 * The answer's legal citations, checked against what the conversation consulted. The Lume writes
 * freely; this is where the lawyer sees which citations to confirm before relying on them.
 */
function CitationsList({ data }: { data: { items?: CitationItem[] } }) {
  const items = data?.items ?? [];
  const pending = toReview(items);
  const groups = useMemo(() => citationGroups(toReview(data?.items ?? [])), [data?.items]);
  const confirmed = items.length - pending.length;
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  if (!items.length) return null;
  return (
    <section aria-label="Citações da resposta" className="mt-4 grid gap-2">
      {total > 0 && <details open={total <= 6} className="group rounded-lg border border-border">
        <summary className="flex cursor-pointer list-none items-center gap-1 px-3 py-2 focus-visible:outline focus-visible:outline-ring">
          <h3 className="text-sm font-medium">Citações para conferir</h3>
          <span className="text-[13px] text-subtle-foreground">({total})</span>
          <InfoHint about="as citações para conferir" side="bottom" align="start">Leis e julgados citados na resposta que as fontes consultadas nesta conversa não sustentam por completo. Abra o texto oficial de cada um e confira antes de usar.</InfoHint>
          <span aria-hidden className="ml-auto text-xs text-subtle-foreground group-open:hidden">mostrar</span>
        </summary>
        <div className="grid gap-4 border-t border-border px-3 py-3">
          {groups.map((group) => (
            <div key={group.law?.id ?? "outras"} className="grid gap-1.5">
              <div className="flex items-baseline gap-2">
                <h4 className="text-[13px] font-medium">{group.law?.label ?? "Julgados e outras normas"}</h4>
                {group.law && <a href={group.law.url} target="_blank" rel="noopener noreferrer" className="text-xs text-subtle-foreground underline underline-offset-4 hover:text-foreground">texto integral<span className="sr-only"> (abre em nova aba)</span></a>}
              </div>
              <ul className="grid gap-1">
                {group.items.map((item) => (
                  <li key={item.id} className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-0.5">
                    <p className="text-sm leading-6">
                      {item.text}
                      {item.count > 1 && <span className="text-[13px] text-subtle-foreground"> · {item.count}×</span>}
                    </p>
                    {item.href
                      ? <a href={item.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 whitespace-nowrap text-[13px] leading-6 text-brand-ink underline-offset-4 hover:underline">
                          {item.law ? "Ler o artigo" : item.source?.title || "Abrir fonte"}<ArrowSquareOutIcon aria-hidden className="size-3.5" /><span className="sr-only"> (abre em nova aba)</span>
                        </a>
                      : <span />}
                    <p className={`col-span-2 text-[13px] leading-5 ${item.status === "contradicted" ? "text-destructive" : "text-subtle-foreground"}`}>{citationLabel(item)}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>}
      {confirmed > 0 && <p className="text-xs text-subtle-foreground">{confirmed === 1 ? "1 citação confere" : `${confirmed} citações conferem`} com as fontes consultadas nesta conversa.</p>}
    </section>
  );
}

function WebSources({ data }: { data: unknown }) {
  const parsed = webReference.array().safeParse(data && typeof data === "object" && "sources" in data ? data.sources : []);
  if (!parsed.success || !parsed.data.length) return null;
  const sources = [...new Map(parsed.data.map((source) => [source.url, source])).values()];
  return <details className="mt-3 text-[13px] text-subtle-foreground">
    <summary className="cursor-pointer focus-visible:outline focus-visible:outline-ring">Fontes da pesquisa ({sources.length})</summary>
    <div className="mt-2 grid gap-2">{sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="break-words underline underline-offset-4">{source.title || source.url}</a>)}</div>
  </details>;
}

const assistantParts = {
  Text: AssistantText,
  data: { by_name: { tool: () => null, plan: () => null, approval: ApprovalCard, jurisprudence: JurisprudenceList, citations: CitationsList, "web-sources": WebSources } },
};

/** The plan of this message, with the running step while it is the turn in progress. */
function useTurnPlan() {
  const content = useAuiState((state) => state.message.content);
  const running = useAuiState((state) => state.message.isLast && state.thread.isRunning);
  const working = useContext(WorkingContext);
  const decisions = useContext(ApprovalDecisionsContext)?.decisions;
  const parts = useMemo<PlanPart[]>(() => content.flatMap((part) => part.type === "data" ? [{ name: part.name, data: part.data }] : []), [content]);
  const label = running ? working || THINKING : null;
  const plan = useMemo(() => buildPlan(parts, { running: label, decisions }), [parts, label, decisions]);
  return { parts, plan, label, running, card: showsPlan(plan) };
}

/** What the turn did, above the answer: the plan card while a declared plan runs, one live line otherwise, and one collapsed row once the turn ends. */
function TurnSteps({ parts, plan, card, running }: { parts: PlanPart[]; plan: Plan; card: boolean; running: boolean }) {
  // The canvas follows the Lume: each step it sees may open what it created or refetch what it changed.
  const documents = useContext(DocumentLinksContext);
  const steps = useMemo(() => toolStepsOf(parts), [parts]);
  useEffect(() => { for (const step of steps) documents?.step?.(step); }, [steps, documents]);
  const [override, setOverride] = useState<boolean | null>(null);
  const listId = useId();
  if (!plan.steps.length) return null;

  const fullList = card ? (
    <section aria-label="Plano do Lume" className="overflow-hidden rounded-lg border border-border bg-card"><PlanStepList plan={plan} /></section>
  ) : (
    <div aria-label="Atividade do Lume" className="flex flex-col gap-1.5">{plan.steps.map((step) => <ToolLine key={step.id} step={step} />)}</div>
  );

  if (running) {
    if (plan.declared) return <PlanCard plan={plan} running />;
    // Without a declared plan only the current step shows; the rest waits behind "e mais N ações".
    const real = plan.steps.filter((step) => step.id !== "running");
    const current = real.find((step) => step.state === "running") ?? latestPlanStep({ ...plan, steps: real });
    if (!current) return null;
    const others = real.filter((step) => step.id !== current.id);
    const expanded = override ?? false;
    const visible = expanded ? real : [current];
    return (
      <div aria-label="Atividade do Lume" className="flex flex-col gap-1.5">
        <div id={listId} className="flex flex-col gap-1.5">{visible.map((step) => <ToolLine key={step.id} step={step} />)}</div>
        {others.length > 0 && <button type="button" aria-expanded={expanded} aria-controls={listId} onClick={() => setOverride(!expanded)} className="inline-flex min-h-8 items-center self-start rounded-full px-2 text-[13px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11">{expanded ? "Mostrar menos" : `e mais ${others.length} ${others.length === 1 ? "ação" : "ações"}`}</button>}
      </div>
    );
  }

  const expanded = override ?? planDefaultExpanded(plan, false);
  return (
    <PlanDisclosure summary={collapsedPlanSummary(plan)} expanded={expanded} onToggle={() => setOverride(!expanded)}>
      {fullList}
    </PlanDisclosure>
  );
}

/** The line under the answer while the turn runs, unless a tool step above already shows the same work as running. */
function WorkingLine({ label, stepRunning }: { label: string | null; stepRunning: boolean }) {
  return label && !stepRunning ? <SmartWorking className="text-sm">{label}</SmartWorking> : null;
}

const actionButton = "grid size-7 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:size-11";

export function AssistantMessage() {
  const { parts, plan, label, running, card } = useTurnPlan();
  return (
    <MessagePrimitive.Root className="group flex flex-col">
      <div className="flex flex-col gap-3 text-[15px] leading-[1.6] text-foreground max-md:text-[15.5px]">
        <TurnSteps parts={parts} plan={plan} card={card} running={running} />
        <MessagePrimitive.Parts components={assistantParts} />
        <WorkingLine label={label} stepRunning={plan.steps.some((step) => step.state === "running" && step.id !== "running")} />
        <MessagePrimitive.Error>
          <p className="text-sm text-destructive" role="alert">Não foi possível concluir a resposta. Tente novamente.</p>
        </MessagePrimitive.Error>
      </div>
      <ActionBarPrimitive.Root className="-ml-1.5 mt-1 flex min-h-7 items-center gap-0.5 transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
        <Hint label="Copia o texto desta resposta." side="bottom"><ActionBarPrimitive.Copy className={actionButton} aria-label="Copiar resposta"><CopyIcon className="size-3.5" /></ActionBarPrimitive.Copy></Hint>
        <Hint label="Pede ao Lume uma nova resposta para a mesma pergunta." side="bottom"><ActionBarPrimitive.Reload className={actionButton} aria-label="Gerar novamente"><ArrowsClockwiseIcon className="size-3.5" /></ActionBarPrimitive.Reload></Hint>
      </ActionBarPrimitive.Root>
    </MessagePrimitive.Root>
  );
}
