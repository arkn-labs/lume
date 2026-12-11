"use client";

import { readPermissionMode } from './lume-panel/permission-mode';
import { capabilityCompleted, isWriteCapability } from '@/lib/query/invalidation';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { UIMessage } from "ai";
import { DefaultChatTransport } from "ai";
import { useChat } from "@ai-sdk/react";
import { useLumeState, useLumeWorkspace } from '@/components/lume/workspace-context';
import { accessLost, ConversationReadError, storedMessageScope } from '@/lib/chat-scope';
import { canonicalCanvasHref, type MessageScope } from '@/lib/lume-workspace';
import { AssistantRuntimeProvider, ThreadPrimitive, useAui } from "@assistant-ui/react";
import { useAISDKRuntime } from "@assistant-ui/ai-sdk";
import { ArrowDownIcon, ArrowLeftIcon, CaretDownIcon, ChatsIcon, CircleNotchIcon, PlusIcon, WarningCircleIcon, XIcon } from "@/components/ui/icons";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { AgentContext } from "@/components/agent-sources-panel";
import { readListOpen, subscribeListOpen, writeListOpen, serverListOpen } from "@/lib/agent-history";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Hint, TooltipProvider } from "@/components/ui/tooltip";
import { type Modalities } from "@/lib/ai-modalities";
import { attachmentPart, type ChatAttachment } from '@/lib/chat-attachment-contract';
import { selectAttachableFiles } from '@/lib/chat-attachment-selection';
import { chatMentionSchema, MAX_CHAT_MENTIONS, mentionKey, mentionPart, type ChatMention } from '@/lib/chat-mention-contract';
import { mentionsInText } from '@/lib/composer-trigger';
import { THINKING, type ChatStatus } from "@/lib/chat-status";
import { applyApprovalDecisions, type ApprovalDecision } from "@/lib/chat-approval-state";

import { Composer, type ComposerToolsProps } from '@/components/lume-panel/composer';
import { EmptyState } from '@/components/lume-panel/empty-state';
import { ConversationFiles } from '@/components/lume-panel/conversation-files';
import { ConversationList } from '@/components/lume-panel/history';
import { AssistantMessage, UserMessage, userBubble } from '@/components/lume-panel/messages';
import { SmartWorking } from '@/components/smart-options';
import { buildPlan, type ToolStepData } from '@/components/lume-panel/plan';
import { ApprovalDecisionsContext, ConversationIdContext, DocumentLinksContext, SharedProposalContext, WorkingContext, documentKeyFrom, type DocumentLinks } from '@/components/lume-panel/chat-context';
import { subjectChip } from '@/components/lume-panel/icons';
import { resourceSubject } from '@/components/lume/redesign-shell-state';
import { useShell } from '@/components/shell/shell-context';
import { clearReads, markRead } from '@/components/lume/lume-reads';
import { canvasCommandSchema, isCanvasHref } from '@/lib/canvas-protocol';
import { resourceKey } from '@/lib/lume-workspace';
import { useConversationBridge, type ConversationSummary } from '@/components/lume/conversation-bridge';

const DOCUMENT_WRITES = new Set(["k5_artifacts_draft", "k5_artifacts_revise", "k5_artifacts_create", "k5_artifacts_page", "k5_artifacts_edit", "k5_artifacts_update", "k5_artifacts_restore_version", "k5_artifacts_set_export_options"]);
type Conversation = ConversationSummary;

function unwrapConversations(value: unknown): Conversation[] {
  if (Array.isArray(value)) return value as Conversation[];
  if (value && typeof value === "object" && Array.isArray((value as { conversations?: unknown }).conversations)) {
    return (value as { conversations: Conversation[] }).conversations;
  }
  return [];
}

function unwrapConversation(value: unknown): Conversation | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { conversation?: Conversation; id?: string; title?: string; updatedAt?: string };
  if (record.conversation) return record.conversation;
  return typeof record.id === "string"
    ? { id: record.id, title: record.title || "Nova conversa", updatedAt: record.updatedAt || new Date().toISOString() }
    : null;
}

function unwrapMessages(value: unknown): UIMessage[] {
  if (!value || typeof value !== "object") return [];
  const messages = (value as { messages?: unknown }).messages;
  return Array.isArray(messages) ? (messages as UIMessage[]) : [];
}

const MESSAGE_CACHE = "k5.conversation.messages.";
const memoryMessages = new Map<string, UIMessage[]>();

function cachedMessages(id: string): UIMessage[] | undefined {
  const hit = memoryMessages.get(id);
  if (hit) return hit;
  try {
    const raw = sessionStorage.getItem(MESSAGE_CACHE + id);
    if (!raw) return;
    const parsed = JSON.parse(raw) as UIMessage[];
    if (!Array.isArray(parsed)) return;
    memoryMessages.set(id, parsed);
    return parsed;
  } catch {
    return;
  }
}

function storeMessages(id: string, next: UIMessage[]) {
  memoryMessages.set(id, next);
  try {
    sessionStorage.setItem(MESSAGE_CACHE + id, JSON.stringify(next));
  } catch {

  }
}

export function clearIdentityChatCache(identityKey: string) {
  for (const key of memoryMessages.keys()) if (key.startsWith(identityKey + ':')) clearMessages(key);
  try { for (const key of Object.keys(sessionStorage)) if (key.startsWith(MESSAGE_CACHE + identityKey + ':')) sessionStorage.removeItem(key); } catch {}
}
function clearMessages(id: string) {
  memoryMessages.delete(id);
  try { sessionStorage.removeItem(MESSAGE_CACHE + id); } catch { /* Storage may be disabled. */ }
}

/**
 * The stream dropped on the way (Safari reads it as "Load failed", Chrome as "Failed to fetch"): the
 * turn goes on in its Durable Object, so the page reconnects instead of showing an error.
 */
function isConnectionDrop(error: unknown): boolean {
  return error instanceof TypeError && /load failed|failed to fetch|network|fetch|terminated/i.test(error.message);
}

/** A connection that keeps dropping gives up after this many reconnections in a row. */
const MAX_RECONNECTS = 4;

function chatErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (typeof parsed?.error === "string" && parsed.error) return parsed.error;
    } catch {

    }
  }
  return raw || "Não foi possível enviar a mensagem.";
}

const UserNameContext = createContext('');

function ChatWelcome() {
  const name = useContext(UserNameContext);
  const { resource } = useLumeState();
  return <EmptyState userName={name} subject={resourceSubject(resource)} />;
}

/**
 * A request from Início or search shows at once while its conversation is created: the person's words,
 * the working line and a still composer, laid out as the thread will be, so nothing moves when the
 * thread takes over.
 */
function StartingThread({ text }: { text: string }) {
  return <div className="flex min-h-0 flex-1 flex-col">
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain">
      <div className="lume-thread-messages flex min-w-0 flex-1 flex-col gap-4 px-5 pt-[18px] max-md:px-4">
        <div className="flex justify-end"><div className={userBubble}>{text}</div></div>
        <SmartWorking className="text-sm">{THINKING}</SmartWorking>
      </div>
      <div className="lume-composer-wrap sticky bottom-0 z-10 mt-auto shrink-0 px-5 pt-3 pb-3 max-md:px-4" aria-hidden="true">
        <div className="horizon-composer-card flex min-w-0 flex-col gap-2 rounded-2xl px-4 pt-3 pb-2.5 max-md:px-3">
          <p className="min-h-[3lh] py-0.5 text-[15px] leading-normal text-subtle-foreground max-md:min-h-[2lh] max-md:text-base">Peça algo à Justisia… (@ mencionar, $ fluxos, / ações)</p>
          <div className="flex h-8 items-center justify-end max-md:h-11"><span className="size-8 rounded-full bg-primary/45 max-md:size-11" /></div>
        </div>
      </div>
    </div>
  </div>;
}

/** Writes a held request into the composer once, for the person to review and send. */
function ComposerDraft({ text, onTaken }: { text: string; onTaken: () => void }) {
  const aui = useAui();
  const taken = useRef(false);
  useLayoutEffect(() => {
    if (taken.current) return;
    taken.current = true;
    if (!aui.composer().getState().text.trim()) aui.composer().setText(text);
    onTaken();
  }, [aui, text, onTaken]);
  return null;
}

function LumeThread({ tools, quiet = false, draft, onDraftTaken }: { tools: ComposerToolsProps; quiet?: boolean; draft?: string; onDraftTaken?: () => void }) {
  const [away, setAway] = useState(false);
  const { resource } = useLumeState();
  const subject = resourceSubject(resource);
  return <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
    {draft && onDraftTaken && <ComposerDraft text={draft} onTaken={onDraftTaken} />}
    <ThreadPrimitive.Viewport data-chat-viewport className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain" turnAnchor="bottom" onScroll={event => {
      const el = event.currentTarget;
      setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 240);
    }}>
      <div className="lume-thread-messages flex min-w-0 flex-1 flex-col gap-4 px-5 pt-[18px] max-md:px-4">
        {!quiet && <ThreadPrimitive.Empty><ChatWelcome /></ThreadPrimitive.Empty>}
        <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
      </div>
      <ThreadPrimitive.ViewportFooter className="lume-composer-wrap sticky bottom-0 z-10 mt-auto shrink-0 px-5 pt-3 pb-3 max-md:px-4">
        {away && <ThreadPrimitive.ScrollToBottom aria-label="Voltar ao mais recente" behavior="auto" className="lume-scroll-latest absolute -top-12 left-1/2 grid size-9 -translate-x-1/2 place-items-center rounded-full border border-border-strong bg-card/95 text-muted-foreground shadow-(--shadow-float) backdrop-blur-md outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:hidden max-md:size-11"><ArrowDownIcon className="size-4" /></ThreadPrimitive.ScrollToBottom>}
        <Composer tools={tools} chip={subjectChip(subject)} useCaseScope={subject.kind === 'office'} />
      </ThreadPrimitive.ViewportFooter>
    </ThreadPrimitive.Viewport>
  </ThreadPrimitive.Root>;
}

/** What the person's messages cited with @, once each, in the order they were first cited. */
function citedReferences(messages: UIMessage[]): ChatMention[] {
  const cited = new Map<string, ChatMention>();
  for (const message of messages) {
    if (message.role !== 'user') continue;
    for (const part of message.parts) {
      if (part.type !== 'data-mention') continue;
      const parsed = chatMentionSchema.safeParse((part as { data?: unknown }).data);
      if (parsed.success && !cited.has(mentionKey(parsed.data))) cited.set(mentionKey(parsed.data), parsed.data);
    }
  }
  return [...cited.values()];
}

function RuntimeThread({ conversationId, identityKey, messages, onFilesSent, onMentionsSent, tools, onFinish, onError, onSend, onAccessLost, firstMessage, onFirstMessageSent, draft, onDraftTaken, onReferences }: {
  conversationId: string;
  /** The references the conversation's messages cite, for "Arquivos desta conversa". */
  onReferences?: (references: ChatMention[]) => void;
  /** A request started outside the panel (Início), sent once the new conversation is ready. */
  firstMessage?: string;
  onFirstMessageSent?: () => void;
  /** A request held behind the AI data notice, written into the composer once the conversation is ready. */
  draft?: string;
  onDraftTaken?: () => void;
  identityKey: string;
  messages: UIMessage[];
  onFilesSent: (ids: string[]) => void;
  onMentionsSent: (keys: string[]) => void;
  tools: ComposerToolsProps;
  onFinish: () => void;
  onError: (message: string) => void;
  onSend: (navigation: number) => void;
  onAccessLost: () => void;
}) {
  const { controller, registerSender } = useLumeWorkspace();
  const shell = useShell();
  const [selectedProposal, setSelectedProposal] = useState<string | null>(null);
  const selectedProposalRef = useRef<string | null>(null);
  const selectProposal = (id: string | null) => { selectedProposalRef.current = id; setSelectedProposal(id); };
  // The newest message shown, sent with a reconnection, and whether the last one found no turn
  // running (204): then the answer, if any, is already stored.
  const [{ link, transport }] = useState(() => {
    let last = messages.at(-1)?.id ?? '', noRunningTurn = false;
    const link = { shows: (id: string) => { last = id; }, reset: () => { noRunningTurn = false; }, noRunningTurn: () => noRunningTurn };
    return { link, transport: new DefaultChatTransport({
      api: '/api/chat',
      prepareReconnectToStreamRequest: () => ({ api: `/api/chat/${encodeURIComponent(conversationId)}/stream?last=${encodeURIComponent(last)}` }),
      prepareSendMessagesRequest: ({ messages: history, trigger, messageId, body }) => {
        const message = history.findLast(item => item.role === 'user');
        const attachmentIds = message?.parts.flatMap(part => part.type === 'data-attachment' && part.data && typeof part.data === 'object' && 'id' in part.data ? [part.data.id] : []) ?? [];
        const scope = body?.frozenScope as MessageScope | undefined;
        if (!scope && trigger !== 'regenerate-message') throw new Error('O contexto do pedido não foi definido. Tente novamente.');
        return { body: { ...scope, canvas: body?.canvas, sharedProposalId: body?.sharedProposalId ?? null, conversationId, attachmentIds, message, trigger, messageId, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, permissionMode: readPermissionMode() } };
      },
      fetch: async (input, init) => {
        const response = await fetch(input, init);
        if (response.status === 401) onAccessLost();
        if (String(input instanceof Request ? input.url : input).includes('/stream?')) noRunningTurn = response.status === 204;
        return response;
      },
    }) };
  });
  const [working, setWorking] = useState('');
  // Steering sent during this turn: shown at once, marked read when a model call takes it in.
  const [steerNotes, setSteerNotes] = useState<Array<{ id: string; text: string; read: boolean }>>([]);
  const steerNotesRef = useRef(steerNotes);
  useEffect(() => { steerNotesRef.current = steerNotes; }, [steerNotes]);
  const steerSent = useRef(new Set<string>());
  const steerDeferred = useRef(new Set<string>());
  const [runTarget, setRunTarget] = useState<string | null>(() => storedMessageScope(messages.findLast(message => message.role === 'user'))?.label ?? null);
  const [runHref, setRunHref] = useState<string | undefined>(() => storedMessageScope(messages.findLast(message => message.role === 'user'))?.canvasHref);
  const [activityHref, setActivityHref] = useState<string>();
  // A conversation started with a request is new: no turn can be running, so it sends without reconnecting.
  const [fresh] = useState(Boolean(firstMessage));
  const [reconnecting, setReconnecting] = useState(!fresh);
  const chat = useChat({
    id: conversationId, messages, transport, onFinish,
    onError: error => { if (isConnectionDrop(error)) dropped.current?.(); else onError(chatErrorMessage(error)); },
    onData: part => {
      if (part.type === 'data-canvas') {
        const parsed = canvasCommandSchema.safeParse(part.data);
        // A file the Lume read lights up in its case; the tab it marks stays the place the turn works on.
        if (parsed.success && parsed.data.action === 'touch' && parsed.data.href.startsWith('/app/vault/files/')) markRead(parsed.data.href);
        else if (parsed.success) setActivityHref(parsed.data.href);
      }
      if (part.type === 'data-status') setWorking((part.data as ChatStatus).label);
      if (part.type === 'data-steering' && part.data && typeof part.data === 'object' && 'id' in part.data) {
        const noteId = String((part.data as { id: unknown }).id);
        steerDeferred.current.delete(noteId);
        setSteerNotes(current => current.map(note => note.id === noteId ? { ...note, read: true } : note));
      }
      if (part.type === 'data-scope' && part.data && typeof part.data === 'object' && 'label' in part.data) {
        setRunTarget(String(part.data.label));
        setRunHref('canvasHref' in part.data && typeof part.data.canvasHref === 'string' ? part.data.canvasHref : undefined);
      }
    },
  });
  const resumeStream = chat.resumeStream;
  useEffect(() => {
    if (fresh) return;
    // A late empty reconnect must finish before the SDK starts a new send.
    let live = true;
    void resumeStream().finally(() => { if (live) setReconnecting(false); });
    return () => { live = false; };
  }, [resumeStream, fresh]);
  const { setMessages: setChatMessages } = chat;
  // Only a new citation publishes the list; a streaming answer leaves it as it was.
  const references = useMemo(() => citedReferences(chat.messages), [chat.messages]);
  const referenceKeys = references.map(mentionKey).join('|');
  const publishedKeys = useRef<string | null>(null);
  useEffect(() => {
    if (publishedKeys.current === referenceKeys) return;
    publishedKeys.current = referenceKeys;
    onReferences?.(references);
  }, [referenceKeys, references, onReferences]);
  useLayoutEffect(() => { link.shows(chat.messages.at(-1)?.id ?? ''); }, [chat.messages, link]);
  // A dropped stream reconnects to the turn, which replays from its start over the partial answer.
  // With no turn running anymore, the stored conversation has the answer (or the server's error).
  const reconnects = useRef(0);
  const dropped = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    let waiting: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reconnect = async () => {
      link.reset();
      await resumeStream().catch(() => undefined);
      if (!link.noRunningTurn()) return;
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`).catch(() => null);
      if (!response?.ok) return;
      const stored = unwrapMessages(await response.json());
      storeMessages(`${identityKey}:${conversationId}`, stored);
      setChatMessages(stored);
    };
    dropped.current = () => {
      if (reconnects.current >= MAX_RECONNECTS) { onError('A conexão com a Justisia caiu. Verifique a internet e abra a conversa de novo para ver a resposta.'); return; }
      reconnects.current += 1;
      const offline = document.visibilityState === 'hidden' || !navigator.onLine;
      if (!offline) { timer = setTimeout(() => void reconnect(), 500 * reconnects.current); return; }
      // A phone suspends the page in the background: reconnect when it is back and online.
      waiting = () => {
        if (document.visibilityState === 'hidden' || !navigator.onLine) return;
        document.removeEventListener('visibilitychange', waiting!); window.removeEventListener('online', waiting!);
        waiting = undefined;
        void reconnect();
      };
      document.addEventListener('visibilitychange', waiting); window.addEventListener('online', waiting);
    };
    return () => {
      dropped.current = undefined;
      clearTimeout(timer);
      if (waiting) { document.removeEventListener('visibilitychange', waiting); window.removeEventListener('online', waiting); }
    };
  }, [resumeStream, conversationId, identityKey, setChatMessages, onError, link]);
  useEffect(() => { if (chat.status === 'streaming' || chat.status === 'ready') reconnects.current = 0; }, [chat.status]);
  const [decisions, setDecisions] = useState<ReadonlyMap<string, ApprovalDecision>>(new Map());
  const approvalDecisions = useMemo(() => ({
    decisions,
    record: (id: string, decision: ApprovalDecision) => {
      setDecisions(current => new Map(current).set(id, decision));
      setChatMessages(current => {
        const updated = applyApprovalDecisions(current, new Map([[id, decision]]));
        storeMessages(`${identityKey}:${conversationId}`, updated);
        return updated;
      });
    },
  }), [decisions, setChatMessages, conversationId, identityKey]);
  const sendMessage: typeof chat.sendMessage = (message, options) => {
    // Copy before the SDK awaits anything. The stable transport only serializes this copy.
    let baseScope: MessageScope;
    try { baseScope = controller.takeScope(); }
    catch (cause) { onError(chatErrorMessage(cause)); return Promise.resolve(); }
    const messageText = message ? ('text' in message && typeof message.text === 'string' ? message.text : 'parts' in message && message.parts ? message.parts.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n') : '') : '';
    const derivedMentions = mentionsInText(messageText, tools.mentionRegistry).slice(0, MAX_CHAT_MENTIONS);
    const scope: MessageScope = derivedMentions.length ? { ...baseScope, mentions: derivedMentions } : baseScope;
    onSend(controller.getSnapshot().navigation);
    setRunTarget(controller.getSnapshot().resource?.title ?? tools.contextLabel);
    setRunHref(scope.canvasHref);
    setActivityHref(undefined);
    clearReads();
    const requestOptions = { ...options, body: { ...options?.body, sharedProposalId: selectedProposalRef.current, frozenScope: scope, canvas: { subject: resourceSubject(controller.getSnapshot().resource), tabs: controller.getSnapshot().tabs.filter(resource => isCanvasHref(resource.href)).slice(0, 16).map(resource => ({ href: resource.href, title: resource.title })) } } };
    if (message && (tools.pendingFiles.length || derivedMentions.length)) {
      const parts = 'parts' in message && message.parts ? message.parts : 'text' in message ? [{ type: 'text' as const, text: message.text ?? '' }] : [];
      const sending = chat.sendMessage({
        id: 'id' in message ? message.id : undefined,
        role: 'user',
        parts: [...parts, ...tools.pendingFiles.map(attachmentPart), ...derivedMentions.map(mentionPart)],
      }, requestOptions);
      if (tools.pendingFiles.length) onFilesSent(tools.pendingFiles.map(file => file.id));
      if (derivedMentions.length) onMentionsSent(derivedMentions.map(mentionKey));
      return sending;
    }
    return chat.sendMessage(message, requestOptions);
  };
  const steerSend = useRef(sendMessage);
  useLayoutEffect(() => { steerSend.current = sendMessage; });
  const regenerate: typeof chat.regenerate = options => {
    onSend(controller.getSnapshot().navigation);
    const index = options?.messageId ? chat.messages.findIndex(message => message.id === options.messageId) : chat.messages.length - 1;
    const originalScope = storedMessageScope(chat.messages.slice(0, index + 1).findLast(message => message.role === 'user'));
    setRunTarget(originalScope?.label ?? 'Contexto do pedido original');
    setRunHref(originalScope?.canvasHref);
    setActivityHref(undefined);
    clearReads();
    return chat.regenerate(options);
  };
  const stopTurn = async () => {
    await chat.stop();
    await fetch(`/api/chat/${encodeURIComponent(conversationId)}/stop`, { method: 'POST' }).catch(() => undefined);
  };
  // A steering note the turn ended without reading goes out as the next message, in its own turn.
  const sendSteerAsMessage = useCallback((note: { id: string; text: string }) => {
    if (steerSent.current.has(note.id)) return;
    steerSent.current.add(note.id);
    steerDeferred.current.delete(note.id);
    setSteerNotes(current => current.filter(item => item.id !== note.id));
    setChatMessages(current => current.filter(message => message.id !== note.id));
    void steerSend.current({ text: note.text });
  }, [setChatMessages]);
  const steer = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    const note = { id: crypto.randomUUID(), text, read: false };
    setSteerNotes(current => [...current, note]);
    setChatMessages(current => [...current, { id: note.id, role: 'user' as const, metadata: { steering: 'queued' }, parts: [{ type: 'text' as const, text }] }]);
    try {
      const response = await fetch(`/api/chat/${encodeURIComponent(conversationId)}/steer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: note.id, text }) });
      if (response.status === 401) { onAccessLost(); return; }
      if (response.ok) return;
      throw new Error('steer refused');
    } catch {
      // No turn took it (it may have just ended): send it as a normal message once the page is ready.
      steerDeferred.current.add(note.id);
      if (chat.status === 'ready') sendSteerAsMessage(note);
    }
  }, [conversationId, onAccessLost, setChatMessages, chat.status, sendSteerAsMessage]);
  const runtime = useAISDKRuntime({ ...chat, sendMessage, regenerate, stop: stopTurn });
  const sendCurrent = useRef(sendMessage);
  useLayoutEffect(() => { sendCurrent.current = sendMessage; });
  useEffect(() => registerSender(text => {
    if (reconnecting || chat.status === 'submitted' || chat.status === 'streaming') throw new Error('Aguarde a resposta atual da Justisia.');
    void sendCurrent.current({ text });
  }), [registerSender, chat.status, reconnecting]);
  // Início's request goes out as this conversation's first message, through the same send path,
  // before the first paint, so the empty conversation never shows in between.
  const firstSent = useRef(false);
  useLayoutEffect(() => {
    if (!firstMessage || firstSent.current || reconnecting || chat.status !== 'ready') return;
    firstSent.current = true;
    onFirstMessageSent?.();
    void sendCurrent.current({ text: firstMessage });
  }, [firstMessage, onFirstMessageSent, reconnecting, chat.status]);
  const running = chat.status === 'submitted' || chat.status === 'streaming';
  // When a turn ends, the first steering note it never read goes out as the next message; notes it
  // read are part of its answer and leave the list. One per turn, so each gets its own answer.
  const steerTurnWasRunning = useRef(false);
  useEffect(() => {
    if (running) { steerTurnWasRunning.current = true; return; }
    if (chat.status !== 'ready' || reconnecting || !steerTurnWasRunning.current) return;
    steerTurnWasRunning.current = false;
    const unread = steerNotesRef.current.find(note => !note.read);
    if (!unread) { setSteerNotes([]); return; }
    sendSteerAsMessage(unread);
  }, [running, chat.status, reconnecting, sendSteerAsMessage]);
  const latest = chat.messages.findLast(message => message.role === 'assistant');
  const plan = buildPlan(latest?.parts.flatMap(part => part.type.startsWith('data-') && 'data' in part ? [{ name: part.type.slice(5), data: part.data }] : []) ?? [], { running: running ? working || THINKING : null, decisions });
  const activityState = running ? 'working' : plan.needs ? 'attention' : 'idle';
  const setActivity = shell?.setActivity;
  useEffect(() => {
    const snapshot = controller.getSnapshot();
    const touched = snapshot.tabs.find(tab => tab.href === (activityHref ?? runHref));
    setActivity?.({ state: activityState, caseId: storedMessageScope(chat.messages.findLast(message => message.role === 'user'))?.caseId, place: touched ? resourceKey(touched) : undefined });
  }, [activityState, activityHref, runHref, controller, setActivity, chat.messages]);
  useEffect(() => () => setActivity?.({ state: 'idle' }), [setActivity]);
  const steeringStatus = !running ? null : steerNotes.some(note => !note.read) ? 'A Justisia vai ler sua instrução no próximo passo.' : steerNotes.length ? 'A Justisia já leu sua instrução.' : null;
  const currentTools = { ...tools, contextReady: tools.contextReady && !reconnecting, onSteer: steer, steeringStatus, runningTarget: running && (runHref !== controller.getSnapshot().resource?.href || runTarget !== tools.contextLabel) ? runTarget : null };
  return <ConversationIdContext.Provider value={conversationId}><WorkingContext.Provider value={chat.status === 'submitted' ? '' : working}>
    <SharedProposalContext.Provider value={{ selected: selectedProposal, select: selectProposal }}>
    <ApprovalDecisionsContext.Provider value={approvalDecisions}>
      {selectedProposal && (
        <div className="mx-auto w-full max-w-[760px] px-5 pt-2 max-md:px-4">
          <div className="flex items-center justify-between gap-2 rounded-[14px] border border-border bg-card/90 px-3.5 py-1.5 text-xs text-muted-foreground">
            <span>Continuando a proposta selecionada</span>
            <Button variant="ghost" size="sm" onClick={() => selectProposal(null)}>Novo pedido independente</Button>
          </div>
        </div>
      )}
      <AssistantRuntimeProvider runtime={runtime}><LumeThread tools={currentTools} quiet={fresh}
        draft={!reconnecting && chat.status === 'ready' ? draft : undefined} onDraftTaken={onDraftTaken} /></AssistantRuntimeProvider>
    </ApprovalDecisionsContext.Provider>
    </SharedProposalContext.Provider>
  </WorkingContext.Provider></ConversationIdContext.Provider>;
}

export function AgentChat({ identityKey, displayName = '', modalities = { image: false, audio: false } }: { identityKey: string; displayName?: string; modalities?: Modalities }) {
  const { controller, openResource, conversationIntent } = useLumeWorkspace();
  const workspace = useLumeState();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const activeConversation = useRef<string | null>(null);
  useLayoutEffect(() => { activeConversation.current = selectedId; }, [selectedId]);
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedConversationId, setLoadedConversationId] = useState<string | null>(null);
  const hydratedConversation = useRef<string | undefined>(undefined);
  const [error, setError] = useState('');
  const visibleCase = workspace.resource?.kind === 'case' || workspace.resource?.kind === 'file' ? workspace.resource.caseId : null;
  const context: AgentContext = { ...workspace.sources, caseId: visibleCase ?? workspace.sources.caseId };
  const listOpen = useSyncExternalStore(subscribeListOpen, readListOpen, serverListOpen);
  const [uploading, setUploading] = useState(0);
  const [draftFiles, setDraftFiles] = useState<Record<string, ChatAttachment[]>>({});
  const [draftMentions, setDraftMentions] = useState<Record<string, ChatMention[]>>({});
  const sendNavigation = useRef<{ conversationId: string; navigation: number } | undefined>(undefined);
  // Início's request waits here until its new conversation is mounted and can send.
  const [firstMessage, setFirstMessage] = useState<{ conversationId: string; text: string } | null>(null);
  // The request held behind the AI data notice waits in its new conversation's composer.
  const [draft, setDraft] = useState<{ conversationId: string; text: string } | null>(null);
  const takeDraft = () => setDraft(null);
  // The request on screen while its conversation is created.
  const [starting, setStarting] = useState<string | null>(null);
  // "Arquivos desta conversa": open or not, refreshed when a turn ends, and the references cited.
  const [filesOpen, setFilesOpen] = useState(false);
  const [filesRevision, setFilesRevision] = useState(0);
  const [references, setReferences] = useState<ChatMention[]>([]);
  const pendingFirst = useRef(false);
  const intentId = useRef<string | null>(null);
  const [handledIntent, setHandledIntent] = useState(0);
  if (conversationIntent && conversationIntent.serial !== handledIntent) {
    setHandledIntent(conversationIntent.serial);
    setSelectedId(conversationIntent.id);
  }
  useLayoutEffect(() => {
    if (!conversationIntent) return;
    intentId.current = conversationIntent.id;
  }, [conversationIntent]);
  const loseAccess = useCallback(() => {
    clearIdentityChatCache(identityKey);
    window.dispatchEvent(new Event('lume:session-ended'));
    setMessages([]); setSelectedId(null); setConversations([]); setDraftFiles({}); setDraftMentions({});
  }, [identityKey, setDraftFiles, setDraftMentions]);
  const handledCalls = useRef(new Set<string>());

  /** Uploads files into a conversation's next message, reporting each one that stays out. */
  const storeFiles = useCallback(async (conversationId: string, files: File[], existing: number) => {
    // The conversation's staged files count against the six of its next message.
    setError("");
    const { accepted, problems } = selectAttachableFiles(files, existing, uploading);
    const report=()=>{ if(problems.length) setError(problems.join(' ')); };
    if(!accepted.length) {report();return;}
    setUploading(count=>count+accepted.length);
    await Promise.all(accepted.map(async file=>{
      try {
        const body = new FormData();
        body.set("file", file);
        body.set('conversationId',conversationId);
        const response = await fetch('/api/chat/attachments', { method: 'POST', body });
        const result = await response.json().catch(()=>({})) as {error?:string;attachment?:ChatAttachment};
        if(!response.ok||!result.attachment) throw new Error(result.error??'Não foi possível enviar o arquivo.');
        setDraftFiles(current=>({...current,[conversationId]:[...(current[conversationId]??[]),result.attachment!]}));
      } catch (cause) {
        const reason=cause instanceof Error ? cause.message : "Não foi possível enviar o arquivo.";
        problems.push(accepted.length>1?`${file.name}: ${reason}`:reason);
      } finally {
        setUploading(count=>count-1);
      }
    }));
    report();
  }, [uploading, setDraftFiles]);

  const attachFiles = useCallback(async (files: File[]) => {
    if (!selectedId) return;
    await storeFiles(selectedId, files, draftFiles[selectedId]?.length ?? 0);
  }, [selectedId, draftFiles, storeFiles]);

  async function removeDraftFile(id:string) {
    const response=await fetch(`/api/chat/attachments/${encodeURIComponent(id)}`,{method:'DELETE'});
    if(!response.ok) {setError('Não foi possível remover o anexo. Tente novamente.');return;}
    setDraftFiles(current=>Object.fromEntries(Object.entries(current).map(([key,files])=>[key,files.filter(file=>file.id!==id)])));
  }

  const loadConversations = useCallback(async () => {
    const response = await fetch("/api/conversations");
    if (response.status === 401 || response.status === 403) { loseAccess(); throw new ConversationReadError(response.status); }
    if (!response.ok) throw new Error("Não foi possível carregar o histórico.");
    const next = unwrapConversations(await response.json());
    setConversations(next);
    return next;
  }, [loseAccess]);

  const creatingConversation = useRef<ReturnType<typeof createConversation> | null>(null);
  const createConversation = useCallback(async () => {
    setError("");
    writeListOpen(false);
    const response = await fetch("/api/conversations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    if (!response.ok) throw new Error("Não foi possível criar uma conversa.");
    const conversation = unwrapConversation(await response.json());
    if (!conversation) throw new Error("A nova conversa não retornou um identificador.");
    setConversations((current) => [conversation, ...current.filter((item) => item.id !== conversation.id)]);
    storeMessages(`${identityKey}:${conversation.id}`, []);
    hydratedConversation.current = conversation.id;
    setMessages([]);
    setLoadedConversationId(conversation.id);
    setSelectedId(conversation.id);
    return conversation;
  }, [identityKey]);

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      try {
        const next = await loadConversations();
        if (cancelled) return;
        // A request from Início already opened its own conversation while the list loaded.
        if (pendingFirst.current) return;
        if (intentId.current) setSelectedId(intentId.current);
        else if (next[0]) setSelectedId(next[0].id);
        // StrictMode runs this effect twice; both runs share one POST instead of creating two conversations.
        else await (creatingConversation.current ??= createConversation());
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Não foi possível abrir o chat.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void initialize();
    return () => { cancelled = true; };
  }, [createConversation, loadConversations]);

  useEffect(() => {
    if (!selectedId) return;
    if (hydratedConversation.current === selectedId) {
      hydratedConversation.current = undefined;
      return;
    }
    const controller = new AbortController();
    fetch(`/api/conversations/${encodeURIComponent(selectedId)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new ConversationReadError(response.status);
        const next = unwrapMessages(await response.json());
        storeMessages(`${identityKey}:${selectedId}`, next);
        setMessages(next);
        setLoadedConversationId(selectedId);
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Não foi possível abrir esta conversa.");
        if (cause instanceof ConversationReadError && accessLost(cause.status)) {
          clearMessages(`${identityKey}:${selectedId}`);
          setMessages([]); setLoadedConversationId(null); setSelectedId(null);
          setConversations(current => current.filter(item => item.id !== selectedId));
          setDraftFiles(current => { const next = { ...current }; delete next[selectedId]; return next; });
          if (cause.status === 401) loseAccess();
          return;
        }
        setMessages(cachedMessages(`${identityKey}:${selectedId}`) ?? []);
        setLoadedConversationId(selectedId);
      });
    return () => controller.abort();
  }, [selectedId, identityKey, loseAccess]);

  // The conversation waiting for "Excluir conversa", asked from the list or from the sidebar's Recentes.
  const [deleting, setDeleting] = useState<string | null>(null);
  async function removeConversation(id: string) {
    const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!response.ok) {
      setError("Não foi possível excluir a conversa.");
      return;
    }
    clearMessages(`${identityKey}:${id}`);
    const remaining = conversations.filter((conversation) => conversation.id !== id);
    setConversations(remaining);
    if (selectedId === id) {
      if (remaining[0]) setSelectedId(remaining[0].id);
      else void createConversation().catch((cause) => setError(cause instanceof Error ? cause.message : "Não foi possível criar uma conversa."));
    }
  }

  // Renamed from Recentes or the history: the list takes the name at once and the server's answer after.
  const renameConversation = useCallback(async (id: string, title: string) => {
    setError("");
    setConversations(current => current.map(item => item.id === id ? { ...item, title } : item));
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (response.status === 401) { loseAccess(); return; }
      const result = await response.json().catch(() => null) as { error?: string; conversation?: Conversation } | null;
      if (!response.ok) throw new Error(result?.error ?? "Não foi possível renomear a conversa.");
      const saved = result?.conversation;
      if (saved) setConversations(current => current.map(item => item.id === id ? { ...item, title: saved.title } : item));
    } catch (cause) {
      // A network failure is a TypeError from fetch; the API's own words are an Error.
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : "Não foi possível renomear a conversa.");
      // The server's list puts the old name back.
      void loadConversations().catch(() => undefined);
    }
  }, [loseAccess, loadConversations]);

  const selectedCount = new Set([...context.documentIds, ...(workspace.resource?.kind === 'file' ? [workspace.resource.documentId] : [])]).size + context.researchReferenceIds.length;

  const mentionRegistry = selectedId ? draftMentions[selectedId] ?? [] : [];
  function addDraftMention(mention: ChatMention) {
    if (!selectedId) return;
    setError("");
    setDraftMentions((current) => {
      const existing = current[selectedId] ?? [];
      const key = mentionKey(mention);
      if (existing.some((item) => mentionKey(item) === key)) return current;
      if (existing.length >= MAX_CHAT_MENTIONS) {
        setError(`Mencione até ${MAX_CHAT_MENTIONS} itens por mensagem.`);
        return current;
      }
      return { ...current, [selectedId]: [...existing, mention] };
    });
  }
  function removeDraftMention(key: string) {
    if (!selectedId) return;
    setDraftMentions((current) => ({
      ...current,
      [selectedId]: (current[selectedId] ?? []).filter((item) => mentionKey(item) !== key),
    }));
  }

  function clearDraftMentions() {
    if (!selectedId) return;
    setDraftMentions((current) => ({ ...current, [selectedId]: [] }));
  }

  const composerTools: ComposerToolsProps = {
    conversationId: selectedId ?? null,
    modalities,
    uploading,
    onPickFiles: (files) => void attachFiles(files),
    onError: setError,
    pendingFiles:selectedId?draftFiles[selectedId]??[]:[],
    onRemoveFile:id=>void removeDraftFile(id),
    mentionRegistry,
    onAddMention: addDraftMention,
    onRemoveMention: removeDraftMention,
    onClearMentions: clearDraftMentions,
    onNewConversation: () => void createConversation().catch((cause) => setError(chatErrorMessage(cause))),
    activeCaseId: context.caseId,
    contextReady: workspace.resource !== null,
    contextLabel: `${workspace.resource?.title ?? 'Carregando contexto'}${!visibleCase && context.caseId ? ` · ${context.caseLabel ?? 'Caso selecionado'}` : ''}${selectedCount ? ` · ${selectedCount} fonte${selectedCount === 1 ? '' : 's'}` : ''}`,
    runningTarget: null,
  };

  const visibleMessages = useMemo(() => selectedId && loadedConversationId === selectedId ? messages : [],
    [selectedId, loadedConversationId, messages]);
  const waitingForMessages = Boolean(selectedId && loadedConversationId !== selectedId);

  const loadedCalls = useMemo(() => new Set(visibleMessages.flatMap(message => message.parts.flatMap(part =>
    part.type === "data-tool" && part.data && typeof part.data === "object" && "callId" in part.data ? [String(part.data.callId)] : []))), [visibleMessages]);

  const openDocument = useCallback((id: string) => {
    void openResource(`/app/documents/${encodeURIComponent(id)}`, undefined, true);
  }, [openResource]);
  const documentLinks = useMemo<DocumentLinks>(() => ({
    open: openDocument,
    follow: command => { if (command.action === 'open') void openResource(command.href, undefined, true); },
    changed: key => controller.dispatch({ type: 'changed', key }),
    step: (step: ToolStepData) => {
      if (!step.callId || loadedCalls.has(step.callId) || handledCalls.current.has(step.callId)) return;
      if (step.state !== 'completed' || !step.name) return;
      // A tool that changed office data makes the cached screens refetch what is on view.
      if (isWriteCapability(step.name)) { handledCalls.current.add(step.callId); capabilityCompleted(step.name); }
      if (!step.href) return;
      handledCalls.current.add(step.callId);
      const id = (DOCUMENT_WRITES.has(step.name) || /^k5_case_pages_(create|update|publish|restore|set_export_options)$/.test(step.name)) ? documentKeyFrom(step.href) : null;
      if (id) controller.dispatch({ type: 'changed', key: id });
      if (step.canvasAction !== 'touch' && canonicalCanvasHref(step.href)) void openResource(step.href, sendNavigation.current?.conversationId === selectedId ? sendNavigation.current.navigation : -1, true);
    },
  }), [loadedCalls, openDocument, openResource, controller, selectedId]);

  function selectConversation(id: string) {
    setSelectedId(id);
    writeListOpen(false);
    // The list's opener was in the sidebar or the phone's menu; the panel takes the focus back.
    requestAnimationFrame(() => document.getElementById('lume-panel')?.focus());
  }

  // The sidebar's Recentes reads the list and the selection, and asks the chat to select or start one.
  const bridge = useConversationBridge();
  // While a new conversation is created none is on screen, so the address and Recentes name none.
  useEffect(() => { bridge?.publish({ conversations, selectedId: starting === null ? selectedId : null, loading }); }, [bridge, conversations, selectedId, starting, loading]);
  useEffect(() => bridge?.register({
    select(id) { setSelectedId(id); writeListOpen(false); },
    showFiles(id) { setSelectedId(id); writeListOpen(false); setFilesOpen(true); },
    create() { void createConversation().catch(cause => setError(chatErrorMessage(cause))); },
    showHistory() { writeListOpen(true); },
    remove(id) { setDeleting(id); },
    rename(id, title) { void renameConversation(id, title); },
    async start({ text, mentions, files = [] }) {
      pendingFirst.current = true;
      setError('');
      writeListOpen(false);
      setStarting(text);
      try {
        const conversation = await createConversation();
        if (mentions.length) setDraftMentions(current => ({ ...current, [conversation.id]: mentions.slice(0, MAX_CHAT_MENTIONS) }));
        // Files picked on Início upload into the conversation just created, before its first
        // message goes out, so they ride with it like files picked in the panel.
        if (files.length) await storeFiles(conversation.id, [...files], 0);
        setFirstMessage({ conversationId: conversation.id, text });
      } catch (cause) {
        pendingFirst.current = false;
        setError(chatErrorMessage(cause));
        throw cause;
      } finally { setStarting(null); }
    },
    draft({ text, mentions, files = [] }) {
      // Like `start`, the new conversation is the one on screen; the request waits unsent in its composer.
      pendingFirst.current = true;
      writeListOpen(false);
      void (async () => {
        const conversation = await createConversation();
        if (mentions.length) setDraftMentions(current => ({ ...current, [conversation.id]: mentions.slice(0, MAX_CHAT_MENTIONS) }));
        setDraft({ conversationId: conversation.id, text });
        if (files.length) await storeFiles(conversation.id, [...files], 0);
      })().catch(cause => { pendingFirst.current = false; setError(chatErrorMessage(cause)); });
    },
  }), [bridge, createConversation, renameConversation, storeFiles]);

  return (
    <UserNameContext value={displayName}><TooltipProvider>
      <DocumentLinksContext.Provider value={documentLinks}>
      <div className="agent-chat relative flex min-h-0 flex-1 flex-col overflow-hidden bg-pane">
        <ConversationTitle
          title={(selectedId || starting !== null) ? (starting === null && conversations.find(item => item.id === selectedId)?.title || 'Nova conversa') : 'Justisia'}
          historyOpen={listOpen}
          onToggleHistory={() => writeListOpen(!listOpen)}
          onNewConversation={() => void createConversation().catch(cause => setError(chatErrorMessage(cause)))}
        >
          {selectedId && starting === null && <ConversationFiles conversationId={selectedId} revision={filesRevision} references={references}
            open={filesOpen} onOpenChange={setFilesOpen} onOpen={href => void openResource(href, undefined, true)} />}
        </ConversationTitle>
        <AlertDialog open={deleting !== null} onOpenChange={open => { if (!open) setDeleting(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir esta conversa?</AlertDialogTitle>
              <AlertDialogDescription>As mensagens saem do histórico. Os documentos que ela gerou continuam salvos.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="min-h-11 md:min-h-9">Cancelar</AlertDialogCancel>
              <AlertDialogAction className="min-h-11 md:min-h-9" variant="destructive" onClick={() => { if (deleting) void removeConversation(deleting); }}>Excluir conversa</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        {error && (
          <div className="relative z-[1] mx-auto w-full max-w-[760px] px-5 pt-2 max-md:px-4">
            <p className="flex items-start gap-2 rounded-[14px] border border-destructive/30 bg-card/95 px-3.5 py-2.5 text-[13.5px] leading-snug text-destructive shadow-(--shadow-float)" role="alert">
              <WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">{error}</span>
              <button type="button" onClick={() => setError('')} aria-label="Fechar aviso"
                className="-my-1 -mr-1.5 grid size-7 shrink-0 place-items-center rounded-[6px] text-destructive/80 outline-none transition-colors duration-150 ease-(--ease) hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring max-md:size-9">
                <XIcon className="size-4" aria-hidden="true" />
              </button>
            </p>
          </div>
        )}

        <div data-chat-frame className="relative z-[1] flex min-h-0 flex-1">
          <aside id="agent-conversations" aria-label="Conversas" inert={!listOpen} aria-hidden={!listOpen} className="agent-chat-history absolute inset-0 z-20 min-h-0 w-full flex-col overflow-y-auto bg-pane">
              <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border/70 px-3 max-md:h-12 max-md:px-4">
                <h2 className="flex-1 text-[13px] leading-tight font-medium text-foreground max-md:text-[15px]">Conversas</h2>
                <button type="button" onClick={() => writeListOpen(false)} aria-label="Fechar a lista de conversas"
                  className="grid size-7 place-items-center rounded-[6px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:size-11">
                  <XIcon className="size-4" aria-hidden="true" />
                </button>
              </div>
              {loading && conversations.length === 0 ? (
                <div className="grid gap-1.5 p-2.5" aria-hidden="true">
                  <Skeleton className="h-9 w-full rounded-md" />
                  <Skeleton className="h-9 w-full rounded-md" />
                  <Skeleton className="h-9 w-full rounded-md" />
                </div>
              ) : (
                <ConversationCards conversations={conversations} selectedId={selectedId} onSelect={selectConversation} onDelete={setDeleting} onRename={(id, title) => void renameConversation(id, title)} />
              )}
          </aside>
          <div className="agent-chat-content relative z-[1] flex min-h-0 min-w-0 flex-1 flex-col" inert={listOpen} aria-hidden={listOpen}>
            {starting !== null ? <StartingThread text={starting} /> : loading || waitingForMessages ? (
              <div className="grid flex-1 place-items-center text-sm text-muted-foreground" role="status" aria-live="polite" aria-busy="true"><span className="flex items-center gap-2"><CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Carregando conversa…</span></div>
            ) : selectedId ? (
              <RuntimeThread
                key={selectedId}
                conversationId={selectedId}
                messages={visibleMessages}
                identityKey={identityKey}
                onFilesSent={ids=>setDraftFiles(current=>({...current,[selectedId]:(current[selectedId]??[]).filter(file=>!ids.includes(file.id))}))}
                onMentionsSent={keys=>setDraftMentions(current=>({...current,[selectedId]:(current[selectedId]??[]).filter(item=>!keys.includes(mentionKey(item)))}))}
                tools={composerTools}
                onReferences={setReferences}
                onFinish={() => {
                  setFilesRevision(value => value + 1);
                  void loadConversations().catch(() => undefined);
                  void fetch(`/api/conversations/${encodeURIComponent(selectedId)}`)
                    .then(async (response) => {
                      if (accessLost(response.status)) {
                        clearMessages(`${identityKey}:${selectedId}`);
                        if (response.status === 401) { loseAccess(); return; }
                        if (activeConversation.current !== selectedId) return;
                        setMessages([]); setLoadedConversationId(null); setSelectedId(null);
                        setConversations(current => current.filter(item => item.id !== selectedId));
                        setDraftFiles(current => { const next = { ...current }; delete next[selectedId]; return next; });
                        setError('Não foi possível abrir esta conversa.');
                        return;
                      }
                      if (!response.ok) return;
                      storeMessages(`${identityKey}:${selectedId}`, unwrapMessages(await response.json()));
                    })
                    .catch(() => undefined);
                }}
                onError={setError}
                onSend={navigation => { sendNavigation.current = { conversationId: selectedId, navigation }; }}
                onAccessLost={loseAccess}
                firstMessage={firstMessage?.conversationId === selectedId ? firstMessage.text : undefined}
                onFirstMessageSent={() => setFirstMessage(null)}
                draft={draft?.conversationId === selectedId ? draft.text : undefined}
                onDraftTaken={takeDraft}
              />
            ) : (
              <div className="grid flex-1 place-items-center px-6 text-center text-sm text-subtle-foreground">Nenhuma conversa disponível.</div>
            )}
          </div>

        </div>
      </div>
      </DocumentLinksContext.Provider>
    </TooltipProvider></UserNameContext>
  );
}

/**
 * A computer's quiet line above the conversation: its title, read from the list so a rename shows at
 * once, then "Arquivos desta conversa" at its right end; the Justisia logo in the sidebar collapses the panel. Novo pedido sits in
 * the sidebar, and a conversation is renamed or deleted from its row in Recentes or in the full list.
 */
function ConversationTitle({
  title,
  historyOpen,
  onToggleHistory,
  onNewConversation,
  children,
}: {
  title: string;
  historyOpen: boolean;
  onToggleHistory(): void;
  onNewConversation(): void;
  children?: ReactNode;
}) {
  const shell = useShell();
  const closeLabel = 'Fechar painel da Justisia';
  // An action shows its edge at rest (DESIGN.md, "Controls"); the close stays quiet, as every dismiss does.
  const buttonClass = "grid size-7 shrink-0 place-items-center rounded-[6px] border border-control-edge bg-card text-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-secondary active:bg-secondary-hover focus-visible:ring-2 focus-visible:ring-ring";
  const closeClass = "grid size-7 shrink-0 place-items-center rounded-[6px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <div className="lume-chat-title relative z-[1] hidden h-11 shrink-0 items-center gap-1 border-b border-border/70 bg-pane px-3 md:flex">
      <Hint label={historyOpen ? 'Voltar para a conversa atual' : 'Trocar ou ver histórico de conversas'} side="bottom" align="start">
        <button
          type="button"
          onClick={onToggleHistory}
          aria-label={historyOpen ? 'Voltar à conversa' : `Conversas: ${title}`}
          aria-pressed={historyOpen}
          className="inline-flex h-7 min-w-0 max-w-[68%] items-center gap-1.5 rounded-[6px] px-2 text-left text-[13px] font-medium text-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          {historyOpen ? (
            <ArrowLeftIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChatsIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <span className="min-w-0 truncate">{historyOpen ? 'Voltar à conversa' : title}</span>
          {!historyOpen && <CaretDownIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />}
        </button>
      </Hint>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {shell?.activity.state === 'attention' && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[5px] bg-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-warning-ink">
            <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
            aguardando
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <Hint label="Nova conversa" side="bottom" align="end">
          <button type="button" onClick={onNewConversation} aria-label="Nova conversa" className={buttonClass}>
            <PlusIcon className="size-[15px]" aria-hidden="true" />
          </button>
        </Hint>
        {children}
        {shell && (
          <>
            <span aria-hidden="true" className="mx-1 h-3.5 w-px bg-border" />
            <Hint label={closeLabel} side="bottom" align="end">
              <button type="button" onClick={() => shell.setPanel('collapsed')} aria-label={closeLabel} className={closeClass}>
                <XIcon className="size-[15px]" aria-hidden="true" />
              </button>
            </Hint>
          </>
        )}
      </div>
    </div>
  );
}

function ConversationCards(props: { conversations: Conversation[]; selectedId: string | null; onSelect: (id: string) => void; onDelete: (id: string) => void; onRename: (id: string, title: string) => void }) {
  return <ConversationList {...props} className="p-2" />;
}
