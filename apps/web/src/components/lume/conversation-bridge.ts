'use client';

import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import type { ChatMention } from '@/lib/chat-mention-contract';
import type { PanelMode } from '@/lib/lume-workspace';
import { useShell } from '@/components/shell/shell-context';

/** A conversation as the panel lists it; `hasDocument` says it produced a document, `running` that a turn was working when listed. */
export type ConversationSummary = { id: string; title: string; updatedAt: string; hasDocument?: boolean; running?: boolean };

export type ConversationListState = { conversations: readonly ConversationSummary[]; selectedId: string | null; loading: boolean };

/** A request typed outside the panel (Início): its text and the mentions picked in it. */
export type NewRequest = { text: string; mentions: readonly ChatMention[]; files?: readonly File[] };

/**
 * What the mounted conversation does when the sidebar or Início asks. `draft` writes a request into
 * a new conversation's composer without sending it: the one held while the AI data notice was open.
 */
export type ConversationHandlers = { select(id: string): void; showFiles(id: string): void; create(): void; showHistory(): void; remove(id: string): void; rename(id: string, title: string): void; start(request: NewRequest): Promise<void>; draft(request: NewRequest): void };

const empty: ConversationListState = { conversations: [], selectedId: null, loading: true };

/**
 * The panel's conversations, shared with the sidebar and Início. `AgentChat` owns the list and the
 * selection once mounted, while `LumeWorkspace` seeds the initial list before the chat opens so
 * Início never stays stuck on a loading skeleton. Pending actions triggered right as the chat
 * mounts wait for `register` instead of being dropped.
 */
export class ConversationBridge {
  private state = empty;
  private handlers: ConversationHandlers | null = null;
  private accepting = true;
  private readonly listeners = new Set<() => void>();
  private readonly readyWaiters = new Set<() => void>();
  private pendingAction: ((handlers: ConversationHandlers) => void) | null = null;
  // A request sent while the AI data notice was open. The notice says what reaches the providers,
  // so the request is not sent on "Entendi": it waits in the composer for the person to send it.
  private held: NewRequest | null = null;

  constructor(accepting = true) {
    this.accepting = accepting;
  }

  setAccepting(accepting: boolean) {
    this.accepting = accepting;
    if (!accepting) {
      for (const resolve of this.readyWaiters) resolve();
      this.readyWaiters.clear();
    }
  }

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
    for (const resolve of this.readyWaiters) resolve();
    this.readyWaiters.clear();
    if (this.held) {
      const request = this.held;
      this.held = null;
      this.pendingAction = null;
      handlers.draft(request);
    } else if (this.pendingAction) {
      const run = this.pendingAction;
      this.pendingAction = null;
      run(handlers);
    }
    return () => { if (this.handlers === handlers) this.handlers = null; };
  }

  private waitForReady(timeoutMs = 10_000): Promise<boolean> {
    if (this.handlers) return Promise.resolve(true);
    if (!this.accepting) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const done = () => {
        window.clearTimeout(timer);
        this.readyWaiters.delete(done);
        resolve(this.handlers !== null);
      };
      const timer = window.setTimeout(done, timeoutMs);
      this.readyWaiters.add(done);
    });
  }

  private runOrQueue(action: (handlers: ConversationHandlers) => void) {
    if (this.handlers) action(this.handlers);
    else this.pendingAction = action;
  }

  /** Whether a conversation is mounted to take requests; false while the AI data notice is open. */
  ready() { return this.handlers !== null; }
  /** Whether a request waits for the AI data notice, to show up in the panel's composer once it is accepted. */
  holding() { return this.held !== null; }
  select(id: string) { this.runOrQueue((handlers) => handlers.select(id)); }
  /** Opens a conversation with "Arquivos desta conversa" open over it. */
  showFiles(id: string) { this.runOrQueue((handlers) => handlers.showFiles(id)); }
  create() { this.runOrQueue((handlers) => handlers.create()); }
  showHistory() { this.runOrQueue((handlers) => handlers.showHistory()); }
  /** Asks the chat to confirm deleting a conversation; the chat owns the dialog and the request. */
  remove(id: string) { this.handlers?.remove(id); }
  /** Renames a conversation; the chat sends it and updates the list, or shows why it could not. */
  rename(id: string, title: string) { this.handlers?.rename(id, title); }
  /**
   * Starts a new conversation and sends the request as its first message. When the chat was just
   * opened from a collapsed state, waits briefly for `AgentChat` to mount and register. Returns
   * false when no conversation can take the request; while the AI data notice is open the request is
   * held (`holding()`) and lands in the panel's composer, unsent, once the notice is accepted.
   */
  async start(request: NewRequest, waitIfUnmounted = false): Promise<boolean> {
    if (!this.handlers && waitIfUnmounted) await this.waitForReady();
    if (!this.handlers) {
      if (!this.accepting) this.held = request;
      return false;
    }
    this.pendingAction = null;
    this.held = null;
    await this.handlers.start(request);
    return true;
  }
}

export const ConversationBridgeContext = createContext<ConversationBridge | null>(null);

/** Null outside the office workspace. */
export function useConversationBridge(): ConversationBridge | null {
  return useContext(ConversationBridgeContext);
}

export type AskSigOptions = { mode?: Extract<PanelMode, 'floating' | 'split'> };

/**
 * The single contextual entry point into Justisia: opens the panel and sends `prompt` as a new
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
    if (options?.mode) shell?.setPanelMode(options.mode);
    else shell?.setPanel('open');
    return bridge.start({ text, mentions: [] }, true);
  }, [bridge, shell]);
}

const noSubscription = () => () => {};
const emptySnapshot = () => empty;

export function useConversationList(): ConversationListState {
  const bridge = useConversationBridge();
  return useSyncExternalStore(bridge?.subscribe ?? noSubscription, bridge?.getSnapshot ?? emptySnapshot, emptySnapshot);
}
