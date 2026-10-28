'use client';

import { createContext, useContext, useSyncExternalStore } from 'react';

/** A conversation as the panel lists it; `hasDocument` says it produced a document. */
export type ConversationSummary = { id: string; title: string; updatedAt: string; hasDocument?: boolean };

export type ConversationListState = { conversations: readonly ConversationSummary[]; selectedId: string | null; loading: boolean };

/** What the mounted conversation does when the sidebar asks. */
export type ConversationHandlers = { select(id: string): void; create(): void; showHistory(): void };

const empty: ConversationListState = { conversations: [], selectedId: null, loading: true };

/**
 * The panel's conversations, shared with the sidebar. `AgentChat` owns the list and the selection and
 * publishes them here; the sidebar reads them and asks the chat to select or start one. Created once
 * by `LumeWorkspace`, so it lives as long as the conversation does.
 */
export class ConversationBridge {
  private state = empty;
  private handlers: ConversationHandlers | null = null;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getSnapshot = () => this.state;

  publish(next: ConversationListState) {
    const current = this.state;
    if (current.conversations === next.conversations && current.selectedId === next.selectedId && current.loading === next.loading) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }

  /** The chat registers while mounted; before the AI notice is accepted nothing answers. */
  register(handlers: ConversationHandlers) {
    this.handlers = handlers;
    return () => { if (this.handlers === handlers) this.handlers = null; };
  }

  select(id: string) { this.handlers?.select(id); }
  create() { this.handlers?.create(); }
  showHistory() { this.handlers?.showHistory(); }
}

export const ConversationBridgeContext = createContext<ConversationBridge | null>(null);

/** Null outside the office workspace. */
export function useConversationBridge(): ConversationBridge | null {
  return useContext(ConversationBridgeContext);
}

const noSubscription = () => () => {};
const emptySnapshot = () => empty;

export function useConversationList(): ConversationListState {
  const bridge = useConversationBridge();
  return useSyncExternalStore(bridge?.subscribe ?? noSubscription, bridge?.getSnapshot ?? emptySnapshot, emptySnapshot);
}
