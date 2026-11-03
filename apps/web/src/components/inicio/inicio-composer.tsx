'use client';

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUpIcon, AtIcon, CalendarDotIcon, CircleNotchIcon, ClockIcon, EnvelopeIcon, EraserIcon, FileMagnifyingGlassIcon, LightningIcon, MagnifyingGlassIcon, PencilLineIcon, ScalesIcon, ScrollIcon, ShieldCheckIcon } from '@/components/ui/icons';
import { ChatMentionIcon, ChatMentionView, ComposerMenu, composerOptionId, useMentionSearch, type ComposerMenuItem } from '@/components/lume-panel/chat-mention-view';
import { writePermissionMode } from '@/components/lume-panel/permission-mode';
import { honoredNewRequest, newRequestDraft, takeNewRequest } from './new-request';
import { Hint } from '@/components/ui/tooltip';
import { CHAT_MENTION_KIND_LABELS, MAX_CHAT_MENTIONS, mentionKey, type ChatMention } from '@/lib/chat-mention-contract';
import { COMPOSER_COMMANDS } from '@/lib/composer-commands';
import { CHAT_WORKFLOWS } from '@/lib/chat-workflows';
import { TRIGGER_SIGILS, detectComposerTrigger, extendRangeForTrailingSpace, mentionsInText, rankItems, removeMentionFromText, replaceTextRange, type ComposerTrigger } from '@/lib/composer-trigger';

const icon = 'size-3.5 shrink-0 text-muted-foreground';
// Início starts a new conversation, so only the commands that make sense before one exists.
const COMMANDS = COMPOSER_COMMANDS.filter((command) => ['manual', 'completo', 'limpar'].includes(command.id));
const COMMAND_ICONS: Record<string, ReactNode> = {
  manual: <ShieldCheckIcon className={icon} aria-hidden="true" />,
  completo: <LightningIcon className={icon} aria-hidden="true" />,
  limpar: <EraserIcon className={icon} aria-hidden="true" />,
};
const WORKFLOW_ICONS: Record<string, ReactNode> = {
  resumo: <ScrollIcon className={icon} aria-hidden="true" />,
  cronologia: <ClockIcon className={icon} aria-hidden="true" />,
  minuta: <PencilLineIcon className={icon} aria-hidden="true" />,
  pesquisa: <MagnifyingGlassIcon className={icon} aria-hidden="true" />,
  revisao: <FileMagnifyingGlassIcon className={icon} aria-hidden="true" />,
  prazos: <CalendarDotIcon className={icon} aria-hidden="true" />,
  email: <EnvelopeIcon className={icon} aria-hidden="true" />,
  parecer: <ScalesIcon className={icon} aria-hidden="true" />,
};

const control = 'grid size-[30px] shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:size-11';
const round = 'grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:bg-primary/60 max-md:size-11';
const MAX_HEIGHT = 240;

/**
 * Início's composer: the panel's composer before a conversation exists. The same @ mentions, $ flows
 * and / actions (the ones that need no conversation), Enter sends and Shift + Enter breaks the line.
 * Sending hands the text and its mentions to `onSend`, which starts a new conversation in the panel.
 * Attachments wait for the conversation: they need one to upload into.
 */
export function InicioComposer({ caseId, busy, onSend, fresh = 0, active = true, onComposingChange }: {
  caseId: string | null;
  busy: boolean;
  onSend: (text: string, mentions: ChatMention[]) => Promise<boolean>;
  /** The serial of the latest "Novo pedido"; a new one, taken once, clears and focuses the composer. */
  fresh?: number;
  /** Only the composer on screen takes a request; a hidden one waits until it shows. */
  active?: boolean;
  /** Whether the person is writing: the field has focus or holds text. */
  onComposingChange?: (composing: boolean) => void;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const menuId = useId();
  const [text, setText] = useState('');
  const [registry, setRegistry] = useState<ChatMention[]>([]);
  const [caret, setCaret] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState<{ kind: ComposerTrigger['kind']; rangeStart: number } | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [focused, setFocused] = useState(false);
  const selectLock = useRef(false);

  const composing = focused || text !== '';
  useEffect(() => { onComposingChange?.(composing); }, [composing, onComposingChange]);

  // "Novo pedido": a request not yet taken clears the composer or writes its text, then the effect focuses it.
  const [taken, setTaken] = useState(honoredNewRequest);
  const [focusFor, setFocusFor] = useState(0);
  if (active && fresh > taken) {
    takeNewRequest(fresh);
    setTaken(fresh); setFocusFor(fresh);
    const draft = newRequestDraft();
    setText(draft); setRegistry([]); setCaret(draft.length); setNotice('');
  }
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!focusFor || !input) return;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }, [focusFor]);

  // Grows with the text from two rows up to ten, then scrolls.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, MAX_HEIGHT)}px`;
  }, [text]);

  const effectiveCaret = caret !== null && caret <= text.length ? caret : text.length;
  const rawTrigger = useMemo(() => detectComposerTrigger(text, effectiveCaret), [text, effectiveCaret]);
  const suppressed = Boolean(dismissed && rawTrigger && rawTrigger.kind === dismissed.kind && rawTrigger.rangeStart === dismissed.rangeStart && text[rawTrigger.rangeStart] === TRIGGER_SIGILS[rawTrigger.kind]);
  const trigger = suppressed ? null : rawTrigger;
  const mentionSearch = useMentionSearch({ open: trigger?.kind === 'mention', query: trigger?.kind === 'mention' ? trigger.query : '', caseId });
  const mentions = useMemo(() => mentionsInText(text, registry), [text, registry]);
  const mentionKeys = useMemo(() => new Set(mentions.map(mentionKey)), [mentions]);

  const menuItems = useMemo<ComposerMenuItem[]>(() => {
    if (!trigger) return [];
    if (trigger.kind === 'mention') return mentionSearch.items.map((item) => {
      const key = mentionKey(item);
      return { id: key, label: item.label, description: item.detail ?? CHAT_MENTION_KIND_LABELS[item.kind], icon: <ChatMentionIcon kind={item.kind} />, alreadySelected: mentionKeys.has(key) };
    });
    if (trigger.kind === 'command') return rankItems(COMMANDS, trigger.query, { label: (item) => item.label, description: (item) => `${item.description} ${item.keywords}` })
      .map((item) => ({ id: item.id, label: item.label, description: item.description, icon: COMMAND_ICONS[item.id] }));
    return rankItems(CHAT_WORKFLOWS, trigger.query, { label: (item) => item.label, description: (item) => item.description })
      .map((item) => ({ id: item.id, label: item.label, description: item.description, icon: WORKFLOW_ICONS[item.id] }));
  }, [trigger, mentionSearch.items, mentionKeys]);
  const activeId = menuItems.find((item) => item.id === highlightedId)?.id ?? menuItems[0]?.id ?? null;

  function updateCaret(event: { currentTarget: HTMLTextAreaElement }) {
    const position = event.currentTarget.selectionStart ?? event.currentTarget.value.length;
    setCaret(position);
    if (dismissed) {
      const next = detectComposerTrigger(event.currentTarget.value, position);
      if (next && (next.kind !== dismissed.kind || next.rangeStart !== dismissed.rangeStart || event.currentTarget.value[next.rangeStart] !== TRIGGER_SIGILS[next.kind])) setDismissed(null);
    }
  }

  function placeCaret(position: number) {
    window.requestAnimationFrame(() => {
      const input = inputRef.current;
      if (input) { input.focus(); input.setSelectionRange(position, position); }
      selectLock.current = false;
    });
  }

  function replace(current: ComposerTrigger, replacement: string) {
    const end = extendRangeForTrailingSpace(text, current.rangeEnd, replacement);
    const next = replaceTextRange(text, current.rangeStart, end, replacement);
    setText(next.text); setCaret(next.caret); setDismissed(null); setHighlightedId(null);
    return next;
  }

  function select(id: string) {
    if (!trigger || selectLock.current) return;
    selectLock.current = true;
    if (trigger.kind === 'mention') {
      const item = mentionSearch.items.find((entry) => mentionKey(entry) === id);
      if (!item) { selectLock.current = false; return; }
      if (!mentionKeys.has(id) && mentions.length >= MAX_CHAT_MENTIONS) { setNotice(`Mencione até ${MAX_CHAT_MENTIONS} itens por mensagem.`); selectLock.current = false; return; }
      setRegistry((current) => current.some((entry) => mentionKey(entry) === id) ? current : [...current, item]);
      placeCaret(replace(trigger, `@${item.label} `).caret);
      return;
    }
    if (trigger.kind === 'workflow') {
      const workflow = CHAT_WORKFLOWS.find((entry) => entry.id === id);
      if (!workflow) { selectLock.current = false; return; }
      placeCaret(replace(trigger, `$${workflow.id} `).caret);
      return;
    }
    const next = replace(trigger, '');
    if (id === 'manual') writePermissionMode('manual');
    else if (id === 'completo') writePermissionMode('complete');
    else if (id === 'limpar') { setText(''); setRegistry([]); placeCaret(0); return; }
    placeCaret(next.caret);
  }

  function removeMention(item: ChatMention) {
    setText((current) => removeMentionFromText(current, item.label));
    setRegistry((current) => current.filter((entry) => mentionKey(entry) !== mentionKey(item)));
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  function mentionButton() {
    const input = inputRef.current;
    const position = input?.selectionStart ?? text.length;
    const before = text.slice(0, position);
    const prefix = before.endsWith('@') ? before : before && !/\s$/.test(before) ? `${before} @` : `${before}@`;
    setText(prefix + text.slice(position)); setCaret(prefix.length); setDismissed(null); setHighlightedId(null);
    placeCaret(prefix.length);
  }

  async function send() {
    const message = text.trim();
    if (!message || busy) return;
    setNotice('');
    if (await onSend(message, mentions)) { setText(''); setRegistry([]); setCaret(0); }
  }

  const empty = !text.trim();
  return (
    <div className="relative flex min-w-0 flex-col gap-1.5 rounded-2xl border border-border-strong bg-card pt-3.5 pr-3 pb-2.5 pl-4 shadow-(--shadow-float) transition-colors duration-150 ease-(--ease) focus-within:border-ring max-md:px-3">
      {trigger && (
        <ComposerMenu id={menuId} kind={trigger.kind} query={trigger.query} items={menuItems}
          loading={trigger.kind === 'mention' ? mentionSearch.loading : false} error={trigger.kind === 'mention' ? mentionSearch.error : null}
          highlightedId={activeId} onHighlight={setHighlightedId} onSelect={select}
          onClose={() => setDismissed({ kind: trigger.kind, rangeStart: trigger.rangeStart })} />
      )}
      {mentions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5" aria-label="Menções do pedido">
          {mentions.map((item) => <ChatMentionView key={mentionKey(item)} data={item} onRemove={() => removeMention(item)} />)}
        </div>
      )}
      <textarea ref={inputRef} rows={2} value={text} placeholder="Peça algo ao Lume" aria-label="Peça algo ao Lume"
        aria-controls={trigger ? menuId : undefined} aria-autocomplete="list" aria-haspopup="listbox"
        aria-activedescendant={trigger && activeId ? composerOptionId(menuId, activeId) : undefined}
        onChange={(event) => { setText(event.currentTarget.value); updateCaret(event); }}
        onSelect={updateCaret} onClick={updateCaret} onKeyUp={updateCaret}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (trigger) {
            if (event.key === 'Escape') { event.preventDefault(); setDismissed({ kind: trigger.kind, rangeStart: trigger.rangeStart }); return; }
            if (menuItems.length) {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const index = Math.max(0, menuItems.findIndex((item) => item.id === activeId));
                setHighlightedId(menuItems[(index + (event.key === 'ArrowDown' ? 1 : -1) + menuItems.length) % menuItems.length]!.id);
                return;
              }
              if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey && activeId) { event.preventDefault(); select(activeId); return; }
            } else if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); return; }
          }
          if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(); }
        }}
        className="min-h-[3lh] w-full resize-none bg-transparent py-0.5 text-[15px] leading-normal text-foreground outline-none placeholder:text-subtle-foreground max-md:min-h-[2lh] max-md:text-base" />
      {notice && <p role="alert" className="text-xs text-destructive">{notice}</p>}
      <div className="flex min-w-0 items-center gap-1">
        <Hint label="Digite @ para mencionar, / para ações e $ para fluxos.">
          <button type="button" onClick={mentionButton} className={control} aria-label="Mencionar no contexto"><AtIcon className="size-4" aria-hidden="true" /></button>
        </Hint>
        <span className="flex-1" />
        <Hint label="Enter envia o pedido; Shift + Enter quebra a linha.">
          <button type="button" onClick={() => void send()} disabled={busy || empty} aria-disabled={busy || empty} aria-label="Enviar pedido" className={round}>
            {busy ? <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ArrowUpIcon className="size-4" aria-hidden="true" />}
          </button>
        </Hint>
      </div>
    </div>
  );
}
