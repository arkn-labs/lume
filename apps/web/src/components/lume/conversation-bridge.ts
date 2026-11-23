'use client';

import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import type { ChatMention } from '@/lib/chat-mention-contract';
import type { PanelMode } from '@/lib/lume-workspace';
import { useShell } from '@/components/shell/shell-context';

/** A conversation as the panel lists it; `hasDocument` says it produced a document. */
export type ConversationSummary = { id: string; title: string; updatedAt: string; hasDocument?: boolean };

export type ConversationListState = { conversations: readonly ConversationSummary[]; selectedId: string | null; loading: boolean };

/** A request typed outside the panel (Início): its text and the mentions picked in it. */
export type NewRequest = { text: string; mentions: readonly ChatMention[]; files?: readonly File[] };

/** What the mounted conversation does when the sidebar or Início asks. */
export type ConversationHandlers = { select(id: string): void; showFiles(id: string): void; create(): void; showHistory(): void; remove(id: string): void; rename(id: string, title: string): void; start(request: NewRequest): Promise<void> };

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

  /** Whether a conversation is mounted to take requests; false while the AI data notice is open. */
  ready() { return this.handlers !== null; }
  select(id: string) { this.handlers?.select(id); }
  /** Opens a conversation with "Arquivos desta conversa" open over it. */
  showFiles(id: string) { this.handlers?.showFiles(id); }
  create() { this.handlers?.create(); }
  showHistory() { this.handlers?.showHistory(); }
  /** Asks the chat to confirm deleting a conversation; the chat owns the dialog and the request. */
  remove(id: string) { this.handlers?.remove(id); }
  /** Renames a conversation; the chat sends it and updates the list, or shows why it could not. */
  rename(id: string, title: string) { this.handlers?.rename(id, title); }
  /**
   * Starts a new conversation and sends the request as its first message. False when no conversation
   * is mounted (the AI data notice is still open), so the caller keeps the text.
   */
  async start(request: NewRequest): Promise<boolean> {
    if (!this.handlers) return false;
    await this.handlers.start(request);
    return true;
  }
}

export const ConversationBridgeContext = createContext<ConversationBridge | null>(null);

/** Null outside the office workspace. */
export function useConversationBridge(): ConversationBridge | null {
  return useContext(ConversationBridgeContext);
}

export type AskSigOptions = { mode?: Extract<PanelMode, 'floating' | 'split' | 'focused'> };

/**
 * The single contextual entry point into Sig: opens the right sheet and sends `prompt` as a new
 * conversation through the one mounted `AgentChat`. Returns false when no conversation can take
 * the request yet (for example, the AI data notice is still open); the panel still opens so the
 * person can continue from there. Never creates a second chat runtime.
 */
export function useAskSig(): (prompt: string, options?: AskSigOptions) => Promise<boolean> {
  const bridge = useConversationBridge();
  const shell = useShell();
  return useCallback(async (prompt: string, options?: AskSigOptions): Promise<boolean> => {
    const text = prompt.trim();
    if (!bridge || !text) return false;
    shell?.setPanelMode(options?.mode ?? (shell.panelMode === 'collapsed' ? 'floating' : shell.panelMode));
    if (!bridge.ready()) return false;
    return bridge.start({ text, mentions: [] });
  }, [bridge, shell]);
}

const noSubscription = () => () => {};
const emptySnapshot = () => empty;

export function useConversationList(): ConversationListState {
  const bridge = useConversationBridge();
  return useSyncExternalStore(bridge?.subscribe ?? noSubscription, bridge?.getSnapshot ?? emptySnapshot, emptySnapshot);
}
