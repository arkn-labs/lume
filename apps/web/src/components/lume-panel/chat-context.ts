"use client";

import { createContext } from "react";
import type { ApprovalDecision } from "@k5/contracts/chat-approval-state";
import type { CanvasCommand } from "@k5/contracts/canvas-protocol";
import type { ToolStepData } from "@k5/contracts/chat-plan";

/**
 * Where documents open: beside the conversation on the Lume page, in the canvas inside the office
 * shell. `follow` moves the canvas after the Lume or a confirmation changed something, `changed`
 * tells an open document to reload, and `step` sees every tool step of the thread, once it shows,
 * so the canvas follows what the Lume did (it opens what was created and refetches what changed).
 */
export type DocumentLinks = {
  open: (id: string, title?: string) => void;
  follow: (command: CanvasCommand) => void;
  changed?: (key: string) => void;
  step?: (step: ToolStepData) => void;
};
export const DocumentLinksContext = createContext<DocumentLinks | null>(null);

export const ConversationIdContext = createContext("");

/** A shared page proposal the next message continues ("Continuar esta proposta"). */
export const SharedProposalContext = createContext<{ selected: string | null; select: (id: string | null) => void } | null>(null);

export type ApprovalDecisions = {
  decisions: ReadonlyMap<string, ApprovalDecision>;
  record: (id: string, decision: ApprovalDecision) => void;
};
export const ApprovalDecisionsContext = createContext<ApprovalDecisions | null>(null);

/** What the Lume is doing in the running turn ("Consultando o Cofre…"), sent by the server as it goes. */
export const WorkingContext = createContext("");

/** The panel is narrow and floats; the page centers a wider column, like the prototype's Foco. */
export type ThreadLayout = "panel" | "page";

const DOCUMENT_PREFIX = "/app/documents/";
export const documentIdFrom = (href?: string) => href?.startsWith(DOCUMENT_PREFIX) ? decodeURIComponent(href.slice(DOCUMENT_PREFIX.length)) : null;
export const documentHref = (id: string) => `${DOCUMENT_PREFIX}${encodeURIComponent(id)}`;

/** The key an open document reloads by: an artifact, or a case's page. */
export const documentKeyFrom = (href?: string) => {
  const artifact = href && /^\/app\/documents\/([^/]+)$/.exec(href);
  if (artifact) return `artifact:${decodeURIComponent(artifact[1])}`;
  const page = href && /^\/app\/vault\/cases\/([^/]+)\/pages\/([^/]+)$/.exec(href);
  return page ? `case-page:${decodeURIComponent(page[1])}:${decodeURIComponent(page[2])}` : null;
};
