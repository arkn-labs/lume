'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { ArrowUpIcon, AtIcon, BookOpenTextIcon, CalendarDotIcon, CameraIcon, CircleNotchIcon, ClockIcon, EnvelopeIcon, EraserIcon, FileMagnifyingGlassIcon, FileTextIcon, ImageIcon, LightningIcon, MagnifyingGlassIcon, MicrophoneIcon, PaperclipIcon, PencilLineIcon, PlusIcon, ScalesIcon, ScrollIcon, ShieldCheckIcon, SquareIcon, TrashIcon, XIcon } from '@/components/ui/icons';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ChatMentionIcon, ChatMentionView, ComposerMenu, composerOptionId, useMentionSearch, type ComposerMenuItem } from '@/components/lume-panel/chat-mention-view';
import { pastedImages } from '@/components/lume-panel/composer';
import { writePermissionMode } from '@/components/lume-panel/permission-mode';
import { honoredNewRequest, newRequestDraft, takeNewRequest } from './new-request';
import { Hint } from '@/components/ui/tooltip';
import { ChatCamera } from '@/components/chat-camera';
import { useVoiceRecorder, VoiceLevel } from '@/components/voice-recorder';
import { DOCUMENT_ACCEPT, IMAGE_ACCEPT, type Modalities } from '@/lib/ai-modalities';
import { selectAttachableFiles } from '@/lib/chat-attachment-selection';
import { CHAT_MENTION_KIND_LABELS, MAX_CHAT_MENTIONS, mentionKey, type ChatMention } from '@/lib/chat-mention-contract';
import { COMPOSER_COMMANDS } from '@/lib/composer-commands';
import { CHAT_WORKFLOWS } from '@/lib/chat-workflows';
import { TRIGGER_SIGILS, detectComposerTrigger, extendRangeForTrailingSpace, mentionsInText, rankItems, removeMentionFromText, replaceTextRange, type ComposerTrigger } from '@/lib/composer-trigger';
import { cn } from '@/lib/utils';

const icon = 'size-3.5 shrink-0 text-muted-foreground';
// Início starts a new conversation, so only the commands that make sense before one exists.
const COMMANDS = COMPOSER_COMMANDS.filter((command) => ['anexar', 'foto', 'gravar', 'manual', 'completo', 'limpar'].includes(command.id));
const COMMAND_ICONS: Record<string, ReactNode> = {
  anexar: <PaperclipIcon className={icon} aria-hidden="true" />,
  foto: <ImageIcon className={icon} aria-hidden="true" />,
  gravar: <MicrophoneIcon className={icon} aria-hidden="true" />,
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

const control = 'grid size-[30px] shrink-0 place-items-center rounded-[6px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-auto disabled:cursor-not-allowed disabled:text-subtle-foreground disabled:hover:bg-transparent max-md:size-11';
const headerControl = 'grid size-7 shrink-0 place-items-center rounded-[6px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring';
const round = 'grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:bg-primary/55 max-md:size-11';
const menuItem = 'flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent disabled:cursor-not-allowed disabled:text-subtle-foreground disabled:hover:bg-transparent md:min-h-9';
const MAX_HEIGHT = 240;

const ATTACH_HINT = 'Anexa documentos ou fotos a este pedido, até 6. Eles sobem quando a conversa começa.';
const MIC_HINT = 'Grava a sua voz, transcreve e envia como pedido. A gravação não fica guardada.';

/**
 * Início's composer: the panel's composer before a conversation exists. The same @ mentions, $ flows
 * and / actions, attachments, drag-and-drop and voice. Enter sends and Shift + Enter breaks the line.
 * Sending hands the text, its mentions and its files to `onSend`, which starts a new conversation in
 * the panel; the files upload into that conversation before its first message, and a recording
 * transcribes with no conversation yet.
 */
export function InicioComposer({
  caseId,
  busy,
  onSend,
  fresh = 0,
  active = true,
  onComposingChange,
  modalities,
  headerLeft,
  headerRight,
  showWorkflowButton = false,
  onBeforeWorkflow,
  footerLeft,
  bodyOverride,
}: {
  caseId: string | null;
  busy: boolean;
  onSend: (text: string, mentions: ChatMention[], files: File[]) => Promise<boolean>;
  /** The serial of the latest "Novo pedido"; a new one, taken once, clears and focuses the composer. */
  fresh?: number;
  /** Only the composer on screen takes a request; a hidden one waits until it shows. */
  active?: boolean;
  /** Whether the person is writing: the field has focus or holds text. */
  onComposingChange?: (composing: boolean) => void;
  modalities: Modalities;
  /** Optional left-side top bar slot (e.g. tab switcher: Nova conversa | Conversas). */
  headerLeft?: ReactNode;
  /** Optional right-side top bar slot (e.g. open full chat button). */
  headerRight?: ReactNode;
  /** When true, renders the `$` workflow/playbook trigger button in the header right bar. */
  showWorkflowButton?: boolean;
  /** Called before inserting `$` (e.g. to switch back to the composer tab). */
  onBeforeWorkflow?: () => void;
  /** Optional inline footer slot beside attachments (e.g. CaseScope & PermissionModeControl). */
  footerLeft?: ReactNode;
  /** Optional alternate body rendered inside the same card frame (e.g. Conversas tab panel). */
  bodyOverride?: ReactNode;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const menuId = useId();
  const [text, setText] = useState('');
  const [registry, setRegistry] = useState<ChatMention[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [caret, setCaret] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState<{ kind: ComposerTrigger['kind']; rangeStart: number } | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [accept, setAccept] = useState(DOCUMENT_ACCEPT);
  const selectLock = useRef(false);
  const attachPick = useRef<((kind: 'document' | 'image') => void) | null>(null);

  const showingOverride = Boolean(bodyOverride);
  const composing = !showingOverride && (focused || text !== '' || files.length > 0);
  useEffect(() => { onComposingChange?.(composing); }, [composing, onComposingChange]);

  // "Novo pedido": a request not yet taken clears the composer or writes its text, then the effect focuses it.
  const [taken, setTaken] = useState(honoredNewRequest);
  const [focusFor, setFocusFor] = useState(0);
  if (active && fresh > taken) {
    takeNewRequest(fresh);
    setTaken(fresh); setFocusFor(fresh);
    const draft = newRequestDraft();
    setText(draft); setRegistry([]); setFiles([]); setCaret(draft.length); setNotice('');
  }
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!focusFor || showingOverride || !input) return;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }, [focusFor, showingOverride]);

  // Grows with the text from two rows up to ten, then scrolls.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input || showingOverride) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, MAX_HEIGHT)}px`;
  }, [text, showingOverride]);

  const effectiveCaret = caret !== null && caret <= text.length ? caret : text.length;
  const rawTrigger = useMemo(() => detectComposerTrigger(text, effectiveCaret), [text, effectiveCaret]);
  const suppressed = Boolean(dismissed && rawTrigger && rawTrigger.kind === dismissed.kind && rawTrigger.rangeStart === dismissed.rangeStart && text[rawTrigger.rangeStart] === TRIGGER_SIGILS[rawTrigger.kind]);
  const trigger = showingOverride || suppressed ? null : rawTrigger;
  const mentionSearch = useMentionSearch({ open: trigger?.kind === 'mention', query: trigger?.kind === 'mention' ? trigger.query : '', caseId });
  const mentions = useMemo(() => mentionsInText(text, registry), [text, registry]);
  const mentionKeys = useMemo(() => new Set(mentions.map(mentionKey)), [mentions]);

  const availableCommands = useMemo(() => COMMANDS.filter((command) => {
    if (command.id === 'foto') return modalities.image;
    if (command.id === 'gravar') return modalities.audio;
    return true;
  }), [modalities.image, modalities.audio]);

  const menuItems = useMemo<ComposerMenuItem[]>(() => {
    if (!trigger) return [];
    if (trigger.kind === 'mention') return mentionSearch.items.map((item) => {
      const key = mentionKey(item);
      return { id: key, label: item.label, description: item.detail ?? CHAT_MENTION_KIND_LABELS[item.kind], icon: <ChatMentionIcon kind={item.kind} />, alreadySelected: mentionKeys.has(key) };
    });
    if (trigger.kind === 'command') return rankItems(availableCommands, trigger.query, { label: (item) => item.label, description: (item) => `${item.description} ${item.keywords}` })
      .map((item) => ({ id: item.id, label: item.label, description: item.description, icon: COMMAND_ICONS[item.id] }));
    return rankItems(CHAT_WORKFLOWS, trigger.query, { label: (item) => item.label, description: (item) => item.description })
      .map((item) => ({ id: item.id, label: item.label, description: item.description, icon: WORKFLOW_ICONS[item.id] }));
  }, [trigger, mentionSearch.items, mentionKeys, availableCommands]);
  const activeId = menuItems.find((item) => item.id === highlightedId)?.id ?? menuItems[0]?.id ?? null;

  function updateCaret(event: { currentTarget: HTMLTextAreaElement }) {
    const position = event.currentTarget.selectionStart ?? event.currentTarget.value.length;
    setCaret(position);
    if (dismissed) {
      const next = detectComposerTrigger(event.currentTarget.value, position);
      if (next && (next.kind !== dismissed.kind || next.rangeStart !== dismissed.rangeStart || event.currentTarget.value[next.rangeStart] !== TRIGGER_SIGILS[next.kind])) setDismissed(null);
    }
  }

  const placeCaret = useCallback((position: number) => {
    window.requestAnimationFrame(() => {
      const input = inputRef.current;
      if (input) { input.focus(); input.setSelectionRange(position, position); }
      selectLock.current = false;
    });
  }, []);

  function replace(current: ComposerTrigger, replacement: string) {
    const end = extendRangeForTrailingSpace(text, current.rangeEnd, replacement);
    const next = replaceTextRange(text, current.rangeStart, end, replacement);
    setText(next.text); setCaret(next.caret); setDismissed(null); setHighlightedId(null);
    return next;
  }

  /** Stages picked files for the first message; the upload itself waits for the conversation. */
  function stageFiles(picked: File[]) {
    const { accepted, problems } = selectAttachableFiles(picked, files.length);
    if (problems.length) setNotice(problems.join(' '));
    if (accepted.length) { setNotice(''); setFiles((current) => [...current, ...accepted]); }
  }

  function pick(kind: 'document' | 'image') {
    setAccept(kind === 'image' ? IMAGE_ACCEPT : DOCUMENT_ACCEPT);
    setAttachOpen(false);
    window.setTimeout(() => fileInput.current?.click(), 0);
  }
  useEffect(() => { attachPick.current = pick; });

  async function submit(message: string) {
    const trimmed = message.trim();
    if (!trimmed || busy) return;
    setNotice('');
    if (await onSend(trimmed, mentionsInText(trimmed, registry), files)) { setText(''); setRegistry([]); setFiles([]); setCaret(0); }
  }

  const voice = useVoiceRecorder({
    conversationId: null,
    onError: setNotice,
    onText: (spoken) => {
      const typed = text.trim();
      void submit(typed ? `${typed}\n\n${spoken}` : spoken);
    },
  });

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
    else if (id === 'anexar') attachPick.current?.('document');
    else if (id === 'foto') setCameraOpen(true);
    else if (id === 'gravar') void voice.start();
    else if (id === 'limpar') { setText(''); setRegistry([]); setFiles([]); placeCaret(0); return; }
    placeCaret(next.caret);
  }

  function removeMention(item: ChatMention) {
    setText((current) => removeMentionFromText(current, item.label));
    setRegistry((current) => current.filter((entry) => mentionKey(entry) !== mentionKey(item)));
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  const insertSigil = useCallback((sigil: '@' | '$') => {
    setText((current) => {
      const input = inputRef.current;
      const position = input?.selectionStart ?? current.length;
      const before = current.slice(0, position);
      const prefix = before.endsWith(sigil)
        ? before
        : before && !/\s$/.test(before)
          ? `${before} ${sigil}`
          : `${before}${sigil}`;
      setCaret(prefix.length);
      setDismissed(null);
      setHighlightedId(null);
      placeCaret(prefix.length);
      return prefix + current.slice(position);
    });
  }, [placeCaret]);

  const mentionButton = useCallback(() => insertSigil('@'), [insertSigil]);
  const workflowButton = useCallback(() => {
    if (showingOverride && onBeforeWorkflow) {
      onBeforeWorkflow();
      window.requestAnimationFrame(() => insertSigil('$'));
      return;
    }
    insertSigil('$');
  }, [insertSigil, onBeforeWorkflow, showingOverride]);

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    if (showingOverride || voice.state !== 'idle') return;
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (!dragging) setDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!dragging) return;
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.files?.length) return;
    event.preventDefault();
    setDragging(false);
    if (showingOverride || voice.state !== 'idle') return;
    stageFiles([...event.dataTransfer.files]);
  }

  const hasHeaderRight = Boolean(showWorkflowButton || headerRight);
  const hasHeader = Boolean(headerLeft || hasHeaderRight);
  const empty = !text.trim();
  const imageHint = modalities.image ? undefined : 'A Justisia não lê imagens nesta configuração.';
  const audioHint = modalities.audio ? undefined : 'A Justisia não aceita áudio nesta configuração.';

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        'horizon-composer-card relative flex min-w-0 flex-col rounded-2xl border border-border-strong bg-card shadow-(--shadow-float) transition-colors duration-150 ease-(--ease) focus-within:border-ring',
        dragging && 'border-brand ring-2 ring-brand/25',
      )}
    >
      {trigger && (
        <ComposerMenu
          id={menuId}
          kind={trigger.kind}
          query={trigger.query}
          items={menuItems}
          loading={trigger.kind === 'mention' ? mentionSearch.loading : false}
          error={trigger.kind === 'mention' ? mentionSearch.error : null}
          highlightedId={activeId}
          placement="bottom"
          onHighlight={setHighlightedId}
          onSelect={select}
          onClose={() => setDismissed({ kind: trigger.kind, rangeStart: trigger.rangeStart })}
        />
      )}

      {hasHeader && (
        <div className="flex min-w-0 items-center justify-between gap-2 border-b border-border/70 px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-1">{headerLeft}</div>
          {hasHeaderRight ? (
            <div className="flex shrink-0 items-center gap-1">
              {showWorkflowButton && (
                <Hint label="Inserir fluxo ou playbook ($)">
                  <button
                    type="button"
                    aria-label="Inserir fluxo ou playbook"
                    className={headerControl}
                    onClick={workflowButton}
                  >
                    <BookOpenTextIcon className="size-3.5" aria-hidden="true" />
                  </button>
                </Hint>
              )}
              {headerRight}
            </div>
          ) : null}
        </div>
      )}

      {showingOverride ? (
        <div className="min-w-0">{bodyOverride}</div>
      ) : (
        <div className="flex min-w-0 flex-col gap-2 px-4 pt-3 pb-2.5 max-md:px-3">
          {mentions.length > 0 && (
            <div className="flex flex-wrap gap-1.5" aria-label="Menções do pedido">
              {mentions.map((item) => (
                <ChatMentionView key={mentionKey(item)} data={item} onRemove={() => removeMention(item)} />
              ))}
            </div>
          )}
          {files.length > 0 && (
            <div className="flex flex-wrap gap-1.5" aria-label="Anexos do pedido">
              {files.map((file, index) => (
                <span key={`${file.name}-${file.lastModified}-${index}`} className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted py-1 pr-1 pl-2 text-xs text-foreground">
                  <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="max-w-40 truncate">{file.name}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">{Math.max(1, Math.round(file.size / 1024))} KB</span>
                  <button type="button" onClick={() => setFiles((current) => current.filter((_, item) => item !== index))} aria-label={`Remover anexo ${file.name}`} className="grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                    <XIcon className="size-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}
          {voice.state === 'transcribing' && (
            <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
              <CircleNotchIcon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Transcrevendo áudio…
            </p>
          )}
          <textarea
            ref={inputRef}
            rows={2}
            value={text}
            placeholder="Peça algo à Justisia… (@ mencionar, $ fluxos, / ações)"
            aria-label="Peça algo à Justisia"
            aria-controls={trigger ? menuId : undefined}
            aria-autocomplete="list"
            aria-haspopup="listbox"
            aria-activedescendant={trigger && activeId ? composerOptionId(menuId, activeId) : undefined}
            onChange={(event) => { setText(event.currentTarget.value); updateCaret(event); }}
            onSelect={updateCaret}
            onClick={updateCaret}
            onKeyUp={updateCaret}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onPaste={(event) => {
              const images = pastedImages(event.clipboardData);
              if (!images.length) return;
              event.preventDefault();
              if (!modalities.image) { setNotice('A Justisia não lê imagens nesta configuração.'); return; }
              if (voice.state === 'idle') stageFiles(images);
            }}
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
              if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void submit(text); }
            }}
            className="min-h-[3lh] w-full resize-none bg-transparent py-0.5 text-[15px] leading-normal text-foreground outline-none placeholder:text-subtle-foreground max-md:min-h-[2lh] max-md:text-base"
          />
          {notice && <p role="alert" className="text-xs text-destructive">{notice}</p>}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5 pt-0.5">
            {voice.state === 'recording' ? (
              <div className="flex w-full min-w-0 items-center gap-1">
                <Hint label="Descartar gravação">
                  <button type="button" onClick={voice.cancel} aria-label="Descartar gravação" className={control}>
                    <TrashIcon className="size-4" aria-hidden="true" />
                  </button>
                </Hint>
                <VoiceLevel analyser={voice.analyser} seconds={voice.seconds} />
                <Hint label="Parar gravação e enviar">
                  <button type="button" onClick={voice.finish} className={round} aria-label="Parar gravação e enviar">
                    <SquareIcon weight="fill" className="size-3.5" aria-hidden="true" />
                  </button>
                </Hint>
              </div>
            ) : (
              <>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                  <input
                    ref={fileInput}
                    type="file"
                    aria-label="Arquivo para anexar"
                    accept={accept}
                    className="sr-only"
                    multiple
                    onChange={(event) => {
                      const picked = [...(event.target.files ?? [])];
                      event.target.value = '';
                      if (picked.length) stageFiles(picked);
                    }}
                  />
                  <Popover open={attachOpen} onOpenChange={setAttachOpen}>
                    <Hint label={ATTACH_HINT}>
                      <span className="inline-flex">
                        <PopoverTrigger asChild>
                          <button type="button" className={control} aria-label="Anexar arquivos" disabled={voice.state !== 'idle'}>
                            <PlusIcon className="size-4" aria-hidden="true" />
                          </button>
                        </PopoverTrigger>
                      </span>
                    </Hint>
                    <PopoverContent align="start" side="bottom" className="w-64 p-1">
                      <Hint label={imageHint}>
                        <span className="flex">
                          <button type="button" onClick={() => { setAttachOpen(false); setCameraOpen(true); }} disabled={!modalities.image} className={menuItem}>
                            <CameraIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                            Tirar foto
                          </button>
                        </span>
                      </Hint>
                      <button type="button" onClick={() => pick('document')} className={menuItem}>
                        <FileTextIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                        Documento ou planilha
                      </button>
                      <Hint label={imageHint}>
                        <span className="flex">
                          <button type="button" onClick={() => pick('image')} disabled={!modalities.image} className={menuItem}>
                            <ImageIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                            Escolher imagem
                          </button>
                        </span>
                      </Hint>
                    </PopoverContent>
                  </Popover>
                  {cameraOpen && <ChatCamera onClose={() => setCameraOpen(false)} onPhoto={(file) => stageFiles([file])} />}
                  <Hint label="Digite @ para mencionar, / para ações e $ para fluxos.">
                    <button type="button" onClick={mentionButton} className={control} aria-label="Mencionar no contexto">
                      <AtIcon className="size-4" aria-hidden="true" />
                    </button>
                  </Hint>
                  {footerLeft ? (
                    <>
                      <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-border/80 max-sm:hidden" />
                      <div className="flex min-w-0 flex-wrap items-center gap-1">{footerLeft}</div>
                    </>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {voice.state === 'transcribing' ? (
                    <span className={round} aria-hidden="true">
                      <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" />
                    </span>
                  ) : (
                    <Hint label={audioHint ?? MIC_HINT}>
                      <span className="inline-flex">
                        <button
                          type="button"
                          onClick={() => void voice.start()}
                          disabled={!modalities.audio || voice.state !== 'idle'}
                          aria-label="Gravar áudio"
                          className={control}
                        >
                          <MicrophoneIcon className="size-4" aria-hidden="true" />
                        </button>
                      </span>
                    </Hint>
                  )}
                  <Hint label="Enter envia o pedido; Shift + Enter quebra a linha.">
                    <button
                      type="button"
                      onClick={() => void submit(text)}
                      disabled={busy || empty}
                      aria-disabled={busy || empty}
                      aria-label="Enviar pedido"
                      className={round}
                    >
                      {busy ? <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ArrowUpIcon className="size-4" aria-hidden="true" />}
                    </button>
                  </Hint>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
