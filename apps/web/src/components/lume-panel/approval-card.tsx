"use client";

import { useContext, useState } from "react";
import { CheckIcon, CircleNotchIcon, MinusCircleIcon, WarningCircleIcon } from "@/components/ui/icons";
import { GoogleApprovalReview } from "@/components/google/client";
import { PageApprovalReview } from "@/components/document/page-approval-review";
import { Button } from "@/components/ui/button";
import { approvalDecision, approvalOutcome, approvalSummary, type ApprovalState } from "@k5/contracts/chat-approval-state";
import { toolModule } from "@k5/contracts/chat-status";
import { isCanvasHref } from "@k5/contracts/canvas-protocol";
import { cn } from "@/lib/utils";
import { ApprovalDecisionsContext, ConversationIdContext, DocumentLinksContext, SharedProposalContext, documentKeyFrom } from "./chat-context";
import { MODULE_LABELS, confirmLabel } from "@k5/contracts/chat-plan";
import { OpenStep } from "./plan-card";

export type ApprovalData = { approvalId: string; capability?: string; summary: string; state: ApprovalState; result?: string; href?: string; preparedContent?: boolean };

const PROPOSALS = new Set(["k5_case_pages_create", "k5_case_pages_update"]);

const GOOGLE_WITHOUT_REVIEW = new Set([
  "k5_calendar_discard_pending", "k5_calendar_unshare_event", "k5_drive_import_file", "k5_gmail_import_attachment",
]);
const OUTCOME = { confirmed: "Confirmado", cancelled: "Cancelado", failed: "Não concluído" } as const;

/** "Enviar para Felipe no WhatsApp:\nOlá…" → the line that says what it is, and the content itself. */
function splitApproval(summary: string, fallback: string) {
  const [first, ...rest] = summary.trim().split("\n");
  const body = rest.join("\n").trim();
  return body ? { context: first.replace(/:$/, ""), body } : { context: fallback, body: summary.trim() };
}

/**
 * The only thing the Lume asks before acting: sending, deleting, reaching a court, overwriting a
 * draft, moving money. Confirmar runs exactly the action it proposed on the server; nothing is
 * retyped by the model.
 */
export function ApprovalCard({ data }: { data: ApprovalData }) {
  const conversationId = useContext(ConversationIdContext);
  const documents = useContext(DocumentLinksContext);
  const decisions = useContext(ApprovalDecisionsContext);
  const sharedProposal = useContext(SharedProposalContext);
  const capability = data?.capability ?? "";
  const googleApproval = /^k5_(gmail|calendar|drive|docs)_/.test(capability) && !GOOGLE_WITHOUT_REVIEW.has(capability);
  // A page the Lume prepared is reviewed in place, its content and who will see it, before Confirmar unlocks.
  const pageApproval = !!data?.preparedContent || capability.startsWith("k5_case_pages_");
  const [reviewReady, setReviewReady] = useState(false);
  const reviewed = !(googleApproval || pageApproval) || reviewReady;
  const [busy, setBusy] = useState<"" | "confirm" | "cancel">("");
  const [error, setError] = useState("");
  if (!data?.approvalId) return null;
  const current = decisions?.decisions.get(data.approvalId) ?? data;
  const pending = current.state === "pending";
  const area = toolModule(capability);
  const split = splitApproval(approvalSummary(data.summary), area ? MODULE_LABELS[area] : "Ação do Sig");
  const { context } = split;
  const body = data.preparedContent ? "Revise o conteúdo preparado e quem poderá acessá-lo." : pageApproval ? "Revise o conteúdo e o destino da página." : split.body;

  async function decide(decision: "confirm" | "cancel") {
    setBusy(decision); setError("");
    try {
      const response = await fetch(`/api/chat/approvals/${encodeURIComponent(data.approvalId)}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision, conversationId }),
      });
      const result = await response.json().catch(() => ({})) as ApprovalData & { error?: string };
      if (!response.ok) throw new Error(result.error || "Não foi possível concluir. Peça de novo ao Sig.");
      decisions?.record(data.approvalId, approvalDecision.parse(result));
      // A confirmed action is the Lume's change too: an open document reloads, and the canvas brings up what it touched.
      const changed = result.state === "confirmed" ? documentKeyFrom(result.href) : null;
      if (changed) documents?.changed?.(changed);
      if (result.state === "confirmed" && result.href && isCanvasHref(result.href)) documents?.follow({ action: "open", href: result.href });
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Não foi possível concluir."); }
    finally { setBusy(""); }
  }

  return (
    <div id={`approval-${data.approvalId}`} tabIndex={-1} role="group" aria-label="Confirmação" className={cn("flex flex-col gap-2 rounded-[18px] px-[18px] py-4 outline-none focus-visible:ring-2 focus-visible:ring-ring", pending ? "border-[1.5px] border-brand bg-card" : "bg-canvas")}>
      <p className="text-sm leading-[1.4] font-medium break-words">{context}</p>
      <p className="text-[14.5px] leading-normal break-words whitespace-pre-wrap text-foreground">{body}</p>
      {pageApproval && pending && <PageApprovalReview key={data.approvalId} approvalId={data.approvalId} onReady={setReviewReady} />}
      {googleApproval && pending && <GoogleApprovalReview approvalId={data.approvalId} onReady={setReviewReady} />}
      {current.state === "pending" ? (
        <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" className="max-md:flex-1" disabled={Boolean(busy)} onClick={() => void decide("cancel")}>
            {busy === "cancel" && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}Cancelar
          </Button>
          <Button type="button" className="max-md:flex-1" disabled={Boolean(busy) || !reviewed} onClick={() => void decide("confirm")}>
            {busy === "confirm" && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}{confirmLabel(capability)}
          </Button>
        </div>
      ) : (
        <p role="status" className={cn("flex flex-wrap items-center gap-x-1.5 text-[13px]", current.state === "failed" ? "text-destructive" : current.state === "confirmed" ? "font-medium text-success-ink" : "text-muted-foreground")}>
          {current.state === "confirmed" ? <CheckIcon className="size-3.5" aria-hidden="true" /> : current.state === "cancelled" ? <MinusCircleIcon className="size-3.5" aria-hidden="true" /> : <WarningCircleIcon className="size-3.5" aria-hidden="true" />}
          <span>{approvalOutcome(current.state, current.result)}</span>
          {current.href && <OpenStep href={current.href} title={context} className="-my-1" />}
        </p>
      )}
      {PROPOSALS.has(capability) && current.state !== "cancelled" && sharedProposal && (
        <Button type="button" variant="ghost" size="sm" className="self-start" aria-pressed={sharedProposal.selected === data.approvalId} onClick={() => sharedProposal.select(data.approvalId)}>
          {sharedProposal.selected === data.approvalId ? "Proposta selecionada para continuar" : "Continuar esta proposta"}
        </Button>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
