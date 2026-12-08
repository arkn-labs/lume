"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AuiIf, ComposerPrimitive, useAui, useAuiState } from "@assistant-ui/react";
import { ArrowUpIcon, AtIcon, BookOpenTextIcon, CalendarDotIcon, CameraIcon, ChatTextIcon, CircleNotchIcon, ClockIcon, EnvelopeIcon, EraserIcon, FileMagnifyingGlassIcon, FileTextIcon, ImageIcon, LightningIcon, MagnifyingGlassIcon, MicrophoneIcon, PaperclipIcon, PencilLineIcon, PlusIcon, ScalesIcon, ScrollIcon, ShieldCheckIcon, SquareIcon, TrashIcon, type AppIcon } from "@/components/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Hint } from "@/components/ui/tooltip";
import { ChatCamera } from "@/components/chat-camera";
import { ChatAttachmentView } from "@/components/chat-attachment";
import { CaseScopeControl } from "./case-scope";
import { ChatMentionIcon, ChatMentionView, ComposerMenu, composerOptionId, useMentionSearch, type ComposerMenuItem } from "./chat-mention-view";
import { PermissionModeControl, writePermissionMode } from "./permission-mode";
import { useVoiceRecorder, VoiceLevel } from "@/components/voice-recorder";
import { DOCUMENT_ACCEPT, IMAGE_ACCEPT, type Modalities } from "@/lib/ai-modalities";
import type { ChatAttachment } from "@/lib/chat-attachment-contract";
import { CHAT_MENTION_KIND_LABELS, mentionKey, type ChatMention } from "@/lib/chat-mention-contract";
import { COMPOSER_COMMANDS } from "@/lib/composer-commands";
import { CHAT_WORKFLOWS } from "@/lib/chat-workflows";
import { TRIGGER_SIGILS, detectComposerTrigger, extendRangeForTrailingSpace, mentionsInText, rankItems, removeMentionFromText, replaceTextRange, type ComposerTrigger } from "@/lib/composer-trigger";
import { cn } from "@/lib/utils";

export type ComposerToolsProps = {
  conversationId: string | null;
  modalities: Modalities;
  uploading: number;
  onPickFiles: (files: File[]) => void;
  onError: (message: string) => void;
  pendingFiles: ChatAttachment[];
  onRemoveFile: (id: string) => void;
  mentionRegistry: ChatMention[];
  onAddMention: (mention: ChatMention) => void;
  onRemoveMention: (key: string) => void;
  onClearMentions?: () => void;
  onNewConversation?: () => void;
  activeCaseId: string | null;
  contextReady: boolean;
  contextLabel: string;
  runningTarget: string | null;
  /** Sends an instruction to the turn already running; absent outside a live conversation. */
  onSteer?: (text: string) => void;
  /** Where the last steering stands: waiting for the next step, or already read by Justisia. */
  steeringStatus?: string | null;
};

export type ComposerChip = { label: string; icon: AppIcon };

type Voice = ReturnType<typeof useVoiceRecorder>;
type AttachPick = (kind: "document" | "image") => void;

const PHONE = "(max-width: 767px)";
const subscribePhone = (onChange: () => void) => {
  const media = window.matchMedia(PHONE);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};

const control = "grid size-[30px] shrink-0 place-items-center rounded-[6px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-auto disabled:cursor-not-allowed disabled:text-subtle-foreground disabled:hover:bg-transparent max-md:size-11";
const round = "grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-xs outline-none transition-all duration-150 ease-(--ease) hover:bg-primary/85 active:scale-[0.97] focus-visible:ring-3 focus-visible:ring-ring/50 max-md:size-11";
const menuItem = "flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent disabled:cursor-not-allowed disabled:text-subtle-foreground disabled:hover:bg-transparent md:min-h-9";

function HintedControl({ hint, bare, children }: { hint?: string; bare?: boolean; children: React.ReactElement }) {
  if (!hint) return children;
  return <Hint label={hint}>{bare ? children : <span className="inline-flex">{children}</span>}</Hint>;
}

const ATTACH_HINT = "Anexa documentos ou fotos só a esta conversa, até 6 por mensagem. Ctrl + V cola uma imagem copiada. Eles não vão para o Cofre.";
const MENTION_HINT = "Use @ para citar algo, / para ações e $ para roteiros.";
const MIC_HINT = "Grava a sua voz, transcreve e envia como mensagem. A gravação não fica guardada.";
const CONTEXT_HINT = "A Justisia lê o que está aberto no canvas. Abra outro caso ou módulo para mudar o assunto.";

const COMMAND_ICONS: Record<string, React.ReactNode> = {
  nova: <ChatTextIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  anexar: <PaperclipIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  foto: <ImageIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  gravar: <MicrophoneIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  manual: <ShieldCheckIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  completo: <LightningIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  limpar: <EraserIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
};

const WORKFLOW_ICONS: Record<string, React.ReactNode> = {
  resumo: <ScrollIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  cronologia: <ClockIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  minuta: <PencilLineIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  pesquisa: <MagnifyingGlassIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  revisao: <FileMagnifyingGlassIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  prazos: <CalendarDotIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  email: <EnvelopeIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
  parecer: <ScalesIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
};

function AttachMenu({ modalities, uploading, onPickFiles, voice, attachPickRef }: ComposerToolsProps & { voice: Voice; attachPickRef: { current: AttachPick | null } }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [accept, setAccept] = useState(DOCUMENT_ACCEPT);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const imageHint = modalities.image ? undefined : "A Justisia não lê imagens nesta configuração.";

  function pick(kind: "document" | "image") {
    setAccept(kind === "image" ? IMAGE_ACCEPT : DOCUMENT_ACCEPT);
    setMenuOpen(false);
    window.setTimeout(() => fileInput.current?.click(), 0);
  }
  useEffect(() => { attachPickRef.current = pick; });

  return <>
    <input ref={fileInput} type="file" aria-label="Arquivo para anexar" accept={accept} className="sr-only" multiple
      onChange={(event) => {
        const files = [...(event.target.files ?? [])];
        event.target.value = "";
        if (files.length) onPickFiles(files);
      }} />
    <Popover open={menuOpen} onOpenChange={setMenuOpen}>
      <HintedControl hint={ATTACH_HINT} bare={voice.state === "idle"}>
        <PopoverTrigger asChild>
          <button type="button" className={control} aria-label="Anexar arquivos" disabled={voice.state !== "idle"}>
            {uploading > 0 ? <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" /> : <PlusIcon className="size-4" />}
          </button>
        </PopoverTrigger>
      </HintedControl>
      <PopoverContent align="start" side="top" className="w-64 p-1">
        <HintedControl hint={imageHint}>
          <button type="button" onClick={() => { setMenuOpen(false); setCameraOpen(true); }} disabled={!modalities.image} className={menuItem}><CameraIcon className="size-4 text-muted-foreground" aria-hidden="true" />Tirar foto</button>
        </HintedControl>
        <button type="button" onClick={() => pick("document")} className={menuItem}><FileTextIcon className="size-4 text-muted-foreground" aria-hidden="true" />Documento ou planilha</button>
        <HintedControl hint={imageHint}>
          <button type="button" onClick={() => pick("image")} disabled={!modalities.image} className={menuItem}><ImageIcon className="size-4 text-muted-foreground" aria-hidden="true" />Escolher imagem</button>
        </HintedControl>
      </PopoverContent>
    </Popover>
    {cameraOpen && <ChatCamera onClose={() => setCameraOpen(false)} onPhoto={(file) => onPickFiles([file])} />}
  </>;
}

const PASTED_EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export function pastedImages(data: DataTransfer): File[] {
  if (data.getData("text/plain").trim()) return [];
  const images = [...data.files].filter((file) => file.type.startsWith("image/"));
  const time = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }).replace(":", "h");
  return images.map((file, index) => {
    const extension = PASTED_EXTENSIONS[file.type];
    if (!extension) return file;
    const name = `Imagem colada ${time}${images.length > 1 ? ` (${index + 1})` : ""}.${extension}`;
    return new File([file], name, { type: file.type, lastModified: file.lastModified });
  });
}

function ContextChip({ chip, hint }: { chip: ComposerChip; hint: React.ReactNode }) {
  const Icon = chip.icon;
  return (
    <Hint label={hint}>
      <span tabIndex={0} className="inline-flex h-[26px] max-w-full min-w-0 items-center gap-1.5 rounded-full border border-border/70 bg-muted/50 px-2.5 text-[12px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:border-border-strong hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:h-7 max-md:px-2">
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate max-md:sr-only">{chip.label}</span>
      </span>
    </Hint>
  );
}

export function Composer({ tools, chip, useCaseScope = false }: { tools: ComposerToolsProps; chip?: ComposerChip | null; useCaseScope?: boolean }) {
  const aui = useAui();
  const composerText = useAuiState((state) => state.composer.text);
  const isRunning = useAuiState((state) => state.thread.isRunning);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const attachPickRef = useRef<AttachPick | null>(null);
  const selectLockRef = useRef(false);
  const menuId = useId();
  const [caretPos, setCaretPos] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState<{ kind: ComposerTrigger["kind"]; rangeStart: number } | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const voice = useVoiceRecorder({
    onError: tools.onError,
    conversationId: tools.conversationId,
    onText: (spoken) => {
      const composer = aui.composer();
      const typed = composer.getState().text.trim();
      const text = typed ? `${typed}\n\n${spoken}` : spoken;
      composer.setText(text);
      if (aui.thread().getState().isRunning) {
        if (tools.onSteer) { tools.onSteer(text); composer.setText(""); }
      } else if (!tools.uploading && tools.contextReady) composer.send();
    },
  });

  const effectiveCaret = caretPos !== null && caretPos <= composerText.length ? caretPos : composerText.length;
  const rawTrigger = useMemo(() => detectComposerTrigger(composerText, effectiveCaret), [composerText, effectiveCaret]);
  const suppressed = Boolean(dismissed && rawTrigger && rawTrigger.kind === dismissed.kind && rawTrigger.rangeStart === dismissed.rangeStart && composerText[rawTrigger.rangeStart] === TRIGGER_SIGILS[rawTrigger.kind]);
  const activeTrigger = suppressed ? null : rawTrigger;

  const mentionSearch = useMentionSearch({
    open: activeTrigger?.kind === "mention",
    query: activeTrigger?.kind === "mention" ? activeTrigger.query : "",
    caseId: tools.activeCaseId,
  });

  const derivedMentions = useMemo(() => mentionsInText(composerText, tools.mentionRegistry), [composerText, tools.mentionRegistry]);
  const derivedKeys = useMemo(() => new Set(derivedMentions.map(mentionKey)), [derivedMentions]);

  const availableCommands = useMemo(() => COMPOSER_COMMANDS.filter((command) => {
    if (command.id === "nova") return Boolean(tools.onNewConversation);
    if (command.id === "foto") return tools.modalities.image;
    if (command.id === "gravar") return tools.modalities.audio;
    return true;
  }), [tools.onNewConversation, tools.modalities.image, tools.modalities.audio]);

  const menuItems = useMemo<ComposerMenuItem[]>(() => {
    if (!activeTrigger) return [];
    if (activeTrigger.kind === "mention") {
      return mentionSearch.items.map((item) => {
        const key = mentionKey(item);
        return { id: key, label: item.label, description: item.detail ?? CHAT_MENTION_KIND_LABELS[item.kind], icon: <ChatMentionIcon kind={item.kind} />, alreadySelected: derivedKeys.has(key) };
      });
    }
    if (activeTrigger.kind === "command") {
      return rankItems(availableCommands, activeTrigger.query, { label: (item) => item.label, description: (item) => `${item.description} ${item.keywords}` })
        .map((item) => ({ id: item.id, label: item.label, description: item.description, icon: COMMAND_ICONS[item.id] }));
    }
    return rankItems(CHAT_WORKFLOWS, activeTrigger.query, { label: (item) => item.label, description: (item) => item.description })
      .map((item) => ({ id: item.id, label: item.label, description: item.description, icon: WORKFLOW_ICONS[item.id] }));
  }, [activeTrigger, mentionSearch.items, derivedKeys, availableCommands]);

  const effectiveHighlightedId = menuItems.find((item) => item.id === highlightedId)?.id ?? menuItems[0]?.id ?? null;

  function updateCaret(event: { currentTarget: HTMLTextAreaElement }) {
    const caret = event.currentTarget.selectionStart ?? event.currentTarget.value.length;
    setCaretPos(caret);
    if (dismissed) {
      const next = detectComposerTrigger(event.currentTarget.value, caret);
      if (next && (next.kind !== dismissed.kind || next.rangeStart !== dismissed.rangeStart || event.currentTarget.value[next.rangeStart] !== TRIGGER_SIGILS[next.kind])) setDismissed(null);
    }
  }

  function restoreCaret(caret: number) {
    window.requestAnimationFrame(() => {
      const input = inputRef.current;
      if (input) { input.focus(); input.setSelectionRange(caret, caret); }
      selectLockRef.current = false;
    });
  }

  function applyReplacement(trigger: ComposerTrigger, replacement: string, expectedText: string): { text: string; caret: number } | null {
    const current = aui.composer().getState().text;
    if (current.slice(trigger.rangeStart, trigger.rangeEnd) !== expectedText) return null;
    const end = extendRangeForTrailingSpace(current, trigger.rangeEnd, replacement);
    const next = replaceTextRange(current, trigger.rangeStart, end, replacement);
    aui.composer().setText(next.text);
    setCaretPos(next.caret);
    return next;
  }

  /** Hands the typed words to the turn in flight and clears the composer for the next ones. */
  function steerNow() {
    const text = aui.composer().getState().text;
    if (!text.trim() || !tools.onSteer) return;
    tools.onSteer(text);
    aui.composer().setText("");
    setCaretPos(0);
  }

  function runCommand(id: string) {
    if (id === "nova") tools.onNewConversation?.();
    else if (id === "anexar") attachPickRef.current?.("document");
    else if (id === "foto") attachPickRef.current?.("image");
    else if (id === "gravar") void voice.start();
    else if (id === "manual") writePermissionMode("manual");
    else if (id === "completo") writePermissionMode("complete");
    else if (id === "limpar") {
      aui.composer().setText("");
      tools.onClearMentions?.();
      setCaretPos(0);
    }
  }

  function selectMenuItem(id: string) {
    if (!activeTrigger || selectLockRef.current) return;
    const trigger = activeTrigger;
    const expectedText = composerText.slice(trigger.rangeStart, trigger.rangeEnd);
    selectLockRef.current = true;
    if (trigger.kind === "mention") {
      const item = mentionSearch.items.find((entry) => mentionKey(entry) === id);
      if (!item) { selectLockRef.current = false; return; }
      const next = applyReplacement(trigger, `@${item.label} `, expectedText);
      if (!next) { selectLockRef.current = false; return; }
      tools.onAddMention(item);
      setDismissed(null); setHighlightedId(null);
      restoreCaret(next.caret);
      return;
    }
    if (trigger.kind === "workflow") {
      const workflow = CHAT_WORKFLOWS.find((entry) => entry.id === id);
      if (!workflow) { selectLockRef.current = false; return; }
      const next = applyReplacement(trigger, `$${workflow.id} `, expectedText);
      if (!next) { selectLockRef.current = false; return; }
      setDismissed(null); setHighlightedId(null);
      restoreCaret(next.caret);
      return;
    }
    const next = applyReplacement(trigger, "", expectedText);
    if (!next) { selectLockRef.current = false; return; }
    setDismissed(null); setHighlightedId(null);
    runCommand(id);
    restoreCaret(next.caret);
  }

  function removeMention(item: ChatMention) {
    const current = aui.composer().getState().text;
    aui.composer().setText(removeMentionFromText(current, item.label));
    tools.onRemoveMention(mentionKey(item));
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  function triggerSigilButton(sigil: "@" | "$") {
    const current = aui.composer().getState().text;
    const input = inputRef.current;
    const pos = input?.selectionStart ?? current.length;
    const before = current.slice(0, pos);
    const after = current.slice(pos);
    if (before.endsWith(sigil)) {
      setDismissed(null); setCaretPos(pos); setHighlightedId(null); input?.focus(); return;
    }
    const prefix = before.length > 0 && !/\s$/.test(before) ? `${before} ${sigil}` : `${before}${sigil}`;
    const nextText = `${prefix}${after}`;
    const nextCaret = prefix.length;
    setDismissed(null); setHighlightedId(null);
    aui.composer().setText(nextText);
    setCaretPos(nextCaret);
    window.requestAnimationFrame(() => {
      if (inputRef.current) { inputRef.current.focus(); inputRef.current.setSelectionRange(nextCaret, nextCaret); }
    });
  }

  const audioHint = tools.modalities.audio ? undefined : "A Justisia não aceita áudio nesta configuração.";
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE).matches, () => false);
  return (
    <ComposerPrimitive.Root className="horizon-composer-card relative flex min-w-0 flex-col gap-2 rounded-2xl px-4 pt-3 pb-2.5 focus-within:ring-1 focus-within:ring-ring/25 max-md:px-3">
      {activeTrigger && (
        <ComposerMenu
          id={menuId}
          kind={activeTrigger.kind}
          query={activeTrigger.query}
          items={menuItems}
          loading={activeTrigger.kind === "mention" ? mentionSearch.loading : false}
          error={activeTrigger.kind === "mention" ? mentionSearch.error : null}
          highlightedId={effectiveHighlightedId}
          onHighlight={setHighlightedId}
          onSelect={selectMenuItem}
          onClose={() => setDismissed({ kind: activeTrigger.kind, rangeStart: activeTrigger.rangeStart })}
        />
      )}
      {derivedMentions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5" aria-label="Menções da próxima mensagem">
          {derivedMentions.map((item) => (
            <ChatMentionView key={mentionKey(item)} data={item} onRemove={() => removeMention(item)} />
          ))}
        </div>
      )}
      {tools.pendingFiles.length > 0 && <div className="flex flex-wrap gap-2 pt-1" aria-label="Anexos da próxima mensagem">{tools.pendingFiles.map((file) => <ChatAttachmentView key={file.id} data={file} onRemove={() => tools.onRemoveFile(file.id)} />)}</div>}
      {tools.uploading > 0 && <p role="status" className="text-xs text-muted-foreground">{tools.uploading === 1 ? "Preparando anexo…" : `Preparando ${tools.uploading} anexos…`}</p>}
      {voice.state === "transcribing" && <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><CircleNotchIcon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />Transcrevendo áudio…</p>}
      {tools.runningTarget && <p role="status" className="text-xs text-muted-foreground">Pedido em andamento em {tools.runningTarget}</p>}
      {tools.steeringStatus && <p role="status" className="text-xs text-brand-ink">{tools.steeringStatus}</p>}
      <ComposerPrimitive.Input
        ref={inputRef}
        minRows={phone ? 1 : 2}
        maxRows={10}
        placeholder="Peça algo à Justisia… (@ mencionar, $ fluxos, / ações)"
        aria-label="Peça algo à Justisia"
        aria-expanded={Boolean(activeTrigger)}
        aria-controls={activeTrigger ? menuId : undefined}
        aria-activedescendant={activeTrigger && effectiveHighlightedId ? composerOptionId(menuId, effectiveHighlightedId) : undefined}
        aria-autocomplete="list"
        aria-haspopup="listbox"
        addAttachmentOnPaste={false}
        onPaste={(event) => {
          const images = pastedImages(event.clipboardData);
          if (!images.length) return;
          event.preventDefault();
          if (!tools.modalities.image) { tools.onError("A Justisia não lê imagens nesta configuração."); return; }
          if (voice.state === "idle") tools.onPickFiles(images);
        }}
        // No onChange here: a state update in it runs before the primitive saves the text, so React
        // writes the old text back and the caret jumps to the end. onSelect already follows every key.
        onSelect={updateCaret}
        onClick={updateCaret}
        onKeyUp={updateCaret}
        onKeyDownCapture={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (activeTrigger) {
            if (event.key === "Escape") {
              event.preventDefault(); event.stopPropagation();
              setDismissed({ kind: activeTrigger.kind, rangeStart: activeTrigger.rangeStart });
              return;
            }
            if (menuItems.length > 0) {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault(); event.stopPropagation();
                const currentIndex = Math.max(0, menuItems.findIndex((item) => item.id === effectiveHighlightedId));
                const delta = event.key === "ArrowDown" ? 1 : -1;
                setHighlightedId(menuItems[(currentIndex + delta + menuItems.length) % menuItems.length]!.id);
                return;
              }
              if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
                const target = menuItems.find((item) => item.id === effectiveHighlightedId) ?? menuItems[0];
                if (target) { event.preventDefault(); event.stopPropagation(); selectMenuItem(target.id); return; }
              }
            } else if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault(); event.stopPropagation(); return;
            }
          }
          if (event.key === "Enter" && !event.shiftKey && isRunning && tools.onSteer && composerText.trim()) {
            event.preventDefault(); event.stopPropagation();
            steerNow();
            return;
          }
          if (event.key === "Enter" && !event.shiftKey && !tools.contextReady) {
            event.preventDefault(); event.stopPropagation();
          }
        }}
        className="max-h-[25dvh] w-full resize-none bg-transparent py-0.5 text-[15px] leading-normal text-foreground outline-none placeholder:text-subtle-foreground max-md:text-base"
      />
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5 pt-0.5">
        {voice.state === "recording" ? (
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
              <AttachMenu {...tools} voice={voice} attachPickRef={attachPickRef} />
              <HintedControl hint={MENTION_HINT} bare={voice.state === "idle"}>
                <button type="button" onClick={() => triggerSigilButton("@")} disabled={voice.state !== "idle"} className={control} aria-label="Mencionar no contexto">
                  <AtIcon className="size-4" aria-hidden="true" />
                </button>
              </HintedControl>
              <HintedControl hint="Inserir fluxo ou playbook ($)" bare={voice.state === "idle"}>
                <button type="button" onClick={() => triggerSigilButton("$")} disabled={voice.state !== "idle"} className={control} aria-label="Inserir fluxo ou playbook">
                  <BookOpenTextIcon className="size-4" aria-hidden="true" />
                </button>
              </HintedControl>
              <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-border/80 max-sm:hidden" />
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                {useCaseScope ? (
                  <CaseScopeControl disabled={voice.state !== "idle"} />
                ) : (
                  <span aria-label="Contexto da próxima mensagem" className="block min-w-0">
                    {tools.contextReady && chip ? (
                      <ContextChip chip={chip} hint={<>{CONTEXT_HINT}<br />{tools.contextLabel}</>} />
                    ) : (
                      <span className="block truncate text-xs text-muted-foreground">Carregando contexto…</span>
                    )}
                  </span>
                )}
                <PermissionModeControl disabled={voice.state !== "idle"} />
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {voice.state === "transcribing" ? (
                <span className={cn(round, "bg-primary/85")} aria-hidden="true">
                  <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" />
                </span>
              ) : (
                <HintedControl hint={audioHint ?? MIC_HINT} bare={tools.modalities.audio && voice.state === "idle"}>
                  <button type="button" onClick={() => void voice.start()} disabled={!tools.modalities.audio || voice.state !== "idle"} aria-label="Gravar áudio" className={control}>
                    <MicrophoneIcon className="size-4" aria-hidden="true" />
                  </button>
                </HintedControl>
              )}
              {voice.state !== "transcribing" && (
                isRunning && composerText.trim() && tools.onSteer ? (
                  <span className="flex items-center gap-1">
                    <Hint label="Interrompe a resposta da Justisia."><ComposerPrimitive.Cancel className={control} aria-label="Parar resposta"><SquareIcon weight="fill" className="size-3.5" /></ComposerPrimitive.Cancel></Hint>
                    <Hint label="A Justisia lê no próximo passo, sem parar o que está fazendo."><button type="button" onClick={steerNow} className={round} aria-label="Enviar instrução agora"><ArrowUpIcon className="size-4" /></button></Hint>
                  </span>
                ) : (
                  <>
                    <AuiIf condition={(state) => state.thread.isRunning}>
                      <Hint label="Interrompe a resposta da Justisia."><ComposerPrimitive.Cancel className={round} aria-label="Parar resposta"><SquareIcon weight="fill" className="size-3.5" /></ComposerPrimitive.Cancel></Hint>
                    </AuiIf>
                    <AuiIf condition={(state) => !state.thread.isRunning}>
                      <Hint label="Enter envia a mensagem; Shift + Enter quebra a linha."><ComposerPrimitive.Send disabled={tools.uploading > 0 || !tools.contextReady} className={cn(round, "disabled:cursor-default disabled:opacity-45 disabled:hover:bg-primary", (tools.uploading > 0 || !tools.contextReady) && "opacity-45")} aria-label="Enviar mensagem"><ArrowUpIcon className="size-4" /></ComposerPrimitive.Send></Hint>
                    </AuiIf>
                  </>
                )
              )}
            </div>
          </>
        )}
      </div>
    </ComposerPrimitive.Root>
  );
}
