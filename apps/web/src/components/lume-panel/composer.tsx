"use client";

import { useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type SVGProps } from "react";
import { AuiIf, ComposerPrimitive, useAui, useAuiState } from "@assistant-ui/react";
import { ArrowUp, AtSign, Camera, FileText, Image as ImageIcon, LoaderCircle, Mic, Plus, Square, Trash2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Hint } from "@/components/ui/tooltip";
import { ChatCamera } from "@/components/chat-camera";
import { ChatAttachmentView } from "@/components/chat-attachment";
import { ChatMentionView, MentionMenu, useMentionSearch } from "./chat-mention-view";
import { PermissionModeControl } from "./permission-mode";
import { useVoiceRecorder, VoiceLevel } from "@/components/voice-recorder";
import { DOCUMENT_ACCEPT, IMAGE_ACCEPT, type Modalities } from "@/lib/ai-modalities";
import type { ChatAttachment } from "@/lib/chat-attachment-contract";
import {
  applyMentionSelection,
  findActiveMention,
  mentionKey,
  type ChatMention,
} from "@/lib/chat-mention-contract";
import { cn } from "@/lib/utils";

export type ComposerToolsProps = {
  conversationId: string | null;
  modalities: Modalities;
  /** Files still on their way to the server. */
  uploading: number;
  onPickFiles: (files: File[]) => void;
  onError: (message: string) => void;
  pendingFiles: ChatAttachment[];
  onRemoveFile: (id: string) => void;
  pendingMentions: ChatMention[];
  onAddMention: (mention: ChatMention) => void;
  onRemoveMention: (key: string) => void;
  activeCaseId: string | null;
  contextReady: boolean;
  contextLabel: string;
  runningTarget: string | null;
};

export type ComposerChip = { label: string; icon: ComponentType<SVGProps<SVGSVGElement>> };

type Voice = ReturnType<typeof useVoiceRecorder>;

const PHONE = "(max-width: 767px)";
const subscribePhone = (onChange: () => void) => {
  const media = window.matchMedia(PHONE);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};

const control = "grid size-[30px] shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-auto disabled:cursor-not-allowed disabled:text-subtle-foreground disabled:hover:bg-transparent max-md:size-11";
// Send is the ink circle; while it cannot send yet it stays ink, a shade lighter, never faded.
const round = "grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/50 max-md:size-11";
const menuItem = "flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent disabled:cursor-not-allowed disabled:text-subtle-foreground disabled:hover:bg-transparent md:min-h-9";

/**
 * A control that stays visible when the model cannot do the thing, and says why. A disabled button
 * takes no pointer events, so its hint sits on a wrapper; `bare` puts it on an enabled button.
 */
function HintedControl({ hint, bare, children }: { hint?: string; bare?: boolean; children: React.ReactElement }) {
  if (!hint) return children;
  return <Hint label={hint}>{bare ? children : <span className="inline-flex">{children}</span>}</Hint>;
}

const ATTACH_HINT = "Anexa documentos ou fotos só a esta conversa, até 6 por mensagem. Ctrl + V cola uma imagem copiada. Eles não vão para o Cofre.";
const MENTION_HINT = "Aponta ao Lume um caso, cliente, arquivo ou tarefa para ele usar nesta mensagem. Digitar @ no texto faz o mesmo.";
const MIC_HINT = "Grava a sua voz, transcreve e envia como mensagem. A gravação não fica guardada.";
const CONTEXT_HINT = "O Lume lê o que está aberto no canvas. Abra outro caso ou módulo para mudar o assunto.";

function AttachMenu({ modalities, uploading, onPickFiles, voice }: ComposerToolsProps & { voice: Voice }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [accept, setAccept] = useState(DOCUMENT_ACCEPT);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const imageHint = modalities.image ? undefined : "O Lume não lê imagens nesta configuração.";

  function pick(kind: "document" | "image") {
    setAccept(kind === "image" ? IMAGE_ACCEPT : DOCUMENT_ACCEPT);
    setMenuOpen(false);
    // The accept attribute has to be applied before the dialog opens.
    window.setTimeout(() => fileInput.current?.click(), 0);
  }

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
            {uploading > 0 ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
          </button>
        </PopoverTrigger>
      </HintedControl>
      <PopoverContent align="start" side="top" className="w-64 p-1">
        <HintedControl hint={imageHint}>
          <button type="button" onClick={() => { setMenuOpen(false); setCameraOpen(true); }} disabled={!modalities.image} className={menuItem}><Camera className="size-4 text-muted-foreground" aria-hidden="true" />Tirar foto</button>
        </HintedControl>
        <button type="button" onClick={() => pick("document")} className={menuItem}><FileText className="size-4 text-muted-foreground" aria-hidden="true" />Documento ou planilha</button>
        <HintedControl hint={imageHint}>
          <button type="button" onClick={() => pick("image")} disabled={!modalities.image} className={menuItem}><ImageIcon className="size-4 text-muted-foreground" aria-hidden="true" />Escolher imagem</button>
        </HintedControl>
      </PopoverContent>
    </Popover>
    {cameraOpen && <ChatCamera onClose={() => setCameraOpen(false)} onPhoto={(file) => onPickFiles([file])} />}
  </>;
}

const PASTED_EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/**
 * The images on the clipboard, named so the person tells them apart in the chips: a screenshot comes
 * as "image.png". A copy from Excel or Word also carries a picture of the text; that one pastes as text.
 */
function pastedImages(data: DataTransfer): File[] {
  if (data.getData("text/plain").trim()) return [];
  const images = [...data.files].filter((file) => file.type.startsWith("image/"));
  const time = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }).replace(":", "h");
  return images.map((file, index) => {
    const extension = PASTED_EXTENSIONS[file.type];
    // Other formats keep their name, and the server says which ones it takes.
    if (!extension) return file;
    const name = `Imagem colada ${time}${images.length > 1 ? ` (${index + 1})` : ""}.${extension}`;
    return new File([file], name, { type: file.type, lastModified: file.lastModified });
  });
}

/** What the canvas shows, so the person knows what "isto" means to the Lume. */
function ContextChip({ chip, hint }: { chip: ComposerChip; hint: React.ReactNode }) {
  const Icon = chip.icon;
  return (
    <Hint label={hint}>
      {/* Focusable only so the keyboard can reach the hint; the chip itself does nothing. */}
      <span tabIndex={0} className="inline-flex h-[26px] max-w-full min-w-0 items-center gap-1.5 rounded-sm bg-muted px-[9px] text-[12.5px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:h-7 max-md:rounded-md">
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate"><span className="sr-only">O Lume vê: </span>{chip.label}</span>
      </span>
    </Hint>
  );
}

/**
 * The Lume's composer: the text, attachments, what the Lume sees, the microphone and send. A spoken
 * message joins whatever was typed and goes out as the person's own words.
 */
export function Composer({ tools, chip }: { tools: ComposerToolsProps; chip?: ComposerChip | null }) {
  const aui = useAui();
  const composerText = useAuiState((state) => state.composer.text);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const [caretPos, setCaretPos] = useState<number | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const effectiveCaret = caretPos !== null && caretPos <= composerText.length ? caretPos : composerText.length;
  const activeDismissedAt = dismissedAt !== null && composerText[dismissedAt] === "@" ? dismissedAt : null;
  const selectedLabels = useMemo(() => tools.pendingMentions.map((item) => item.label), [tools.pendingMentions]);
  const activeMention = useMemo(
    () => findActiveMention(composerText, effectiveCaret, selectedLabels, activeDismissedAt),
    [composerText, effectiveCaret, selectedLabels, activeDismissedAt],
  );
  const mentionSearch = useMentionSearch({
    open: Boolean(activeMention),
    query: activeMention?.query ?? "",
    caseId: tools.activeCaseId,
  });
  const safeHighlightIndex =
    mentionSearch.items.length > 0 ? Math.min(highlightedIndex, mentionSearch.items.length - 1) : 0;

  function selectMention(item: ChatMention) {
    if (!activeMention) return;
    const next = applyMentionSelection(composerText, activeMention, item.label);
    tools.onAddMention(item);
    aui.composer().setText(next.text);
    setCaretPos(next.caret);
    setDismissedAt(null);
    setHighlightedIndex(0);
    window.requestAnimationFrame(() => {
      const input = inputRef.current;
      if (input) {
        input.focus();
        input.setSelectionRange(next.caret, next.caret);
      }
    });
  }

  function triggerMentionButton() {
    const current = aui.composer().getState().text;
    const input = inputRef.current;
    const pos = input?.selectionStart ?? current.length;
    const before = current.slice(0, pos);
    const after = current.slice(pos);
    if (before.endsWith("@")) {
      setDismissedAt(null);
      setCaretPos(pos);
      setHighlightedIndex(0);
      input?.focus();
      return;
    }
    const prefix = before.length > 0 && !/\s$/.test(before) ? `${before} @` : `${before}@`;
    const nextText = `${prefix}${after}`;
    const nextCaret = prefix.length;
    setDismissedAt(null);
    setHighlightedIndex(0);
    aui.composer().setText(nextText);
    setCaretPos(nextCaret);
    window.requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(nextCaret, nextCaret);
      }
    });
  }

  const voice = useVoiceRecorder({
    onError: tools.onError,
    conversationId: tools.conversationId,
    onText: (spoken) => {
      const composer = aui.composer();
      const typed = composer.getState().text.trim();
      composer.setText(typed ? `${typed}\n\n${spoken}` : spoken);
      // While a reply or an upload is still running, it waits in the composer instead.
      if (!aui.thread().getState().isRunning && !tools.uploading && tools.contextReady) composer.send();
    },
  });
  const audioHint = tools.modalities.audio ? undefined : "O Lume não aceita áudio nesta configuração.";
  // A phone gives the conversation the height: the composer starts at one line there.
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE).matches, () => false);
  return (
    <ComposerPrimitive.Root className="relative flex min-w-0 flex-col gap-1.5 rounded-xl border border-border-strong bg-card pt-3 pr-2.5 pb-2 pl-4 shadow-(--shadow-float) transition-colors duration-150 ease-(--ease) focus-within:border-ring max-md:px-3">
      {activeMention && (
        <MentionMenu
          query={activeMention.query}
          items={mentionSearch.items}
          loading={mentionSearch.loading}
          error={mentionSearch.error}
          activeIndex={safeHighlightIndex}
          selectedMentions={tools.pendingMentions}
          onHighlight={setHighlightedIndex}
          onSelect={selectMention}
          onClose={() => setDismissedAt(activeMention.start)}
        />
      )}
      {tools.pendingMentions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5" aria-label="Menções da próxima mensagem">
          {tools.pendingMentions.map((item) => (
            <ChatMentionView
              key={mentionKey(item)}
              data={item}
              onRemove={() => tools.onRemoveMention(mentionKey(item))}
            />
          ))}
        </div>
      )}
      {tools.pendingFiles.length > 0 && <div className="flex flex-wrap gap-2 pt-1" aria-label="Anexos da próxima mensagem">{tools.pendingFiles.map((file) => <ChatAttachmentView key={file.id} data={file} onRemove={() => tools.onRemoveFile(file.id)} />)}</div>}
      {tools.uploading > 0 && <p role="status" className="text-xs text-muted-foreground">{tools.uploading === 1 ? "Preparando anexo…" : `Preparando ${tools.uploading} anexos…`}</p>}
      {voice.state === "transcribing" && <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />Transcrevendo áudio…</p>}
      {tools.runningTarget && <p role="status" className="text-xs text-muted-foreground">Pedido em andamento · {tools.runningTarget}</p>}
      <ComposerPrimitive.Input
        ref={inputRef}
        minRows={phone ? 1 : 2}
        maxRows={10}
        placeholder="Peça algo ao Lume"
        aria-label="Peça algo ao Lume"
        addAttachmentOnPaste={false}
        onPaste={(event) => {
          const images = pastedImages(event.clipboardData);
          if (!images.length) return;
          event.preventDefault();
          if (!tools.modalities.image) { tools.onError("O Lume não lê imagens nesta configuração."); return; }
          if (voice.state === "idle") tools.onPickFiles(images);
        }}
        onChange={(event) => {
          setCaretPos(event.currentTarget.selectionStart ?? event.currentTarget.value.length);
          setHighlightedIndex(0);
        }}
        onSelect={(event) => setCaretPos(event.currentTarget.selectionStart ?? event.currentTarget.value.length)}
        onClick={(event) => setCaretPos(event.currentTarget.selectionStart ?? event.currentTarget.value.length)}
        onKeyUp={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "Home" || event.key === "End") {
            setCaretPos(event.currentTarget.selectionStart ?? event.currentTarget.value.length);
          }
        }}
        onKeyDownCapture={(event) => {
          if (activeMention) {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setDismissedAt(activeMention.start);
              return;
            }
            if (mentionSearch.items.length > 0) {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                event.stopPropagation();
                setHighlightedIndex((index) => (index + 1) % mentionSearch.items.length);
                return;
              }
              if (event.key === "ArrowUp") {
                event.preventDefault();
                event.stopPropagation();
                setHighlightedIndex((index) => (index - 1 + mentionSearch.items.length) % mentionSearch.items.length);
                return;
              }
              if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
                const target = mentionSearch.items[safeHighlightIndex] ?? mentionSearch.items[0];
                if (target) {
                  event.preventDefault();
                  event.stopPropagation();
                  selectMention(target);
                  return;
                }
              }
            }
          }
          if (event.key === "Enter" && !event.shiftKey && !tools.contextReady) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        className="max-h-[25dvh] w-full resize-none bg-transparent py-0.5 text-[14.5px] leading-normal text-foreground outline-none placeholder:text-subtle-foreground max-md:text-base"
      />
      <div className="grid min-w-0 grid-cols-[auto_auto_minmax(0,1fr)_auto_auto_auto] items-center gap-1">
        <AttachMenu {...tools} voice={voice} />
        {voice.state !== "recording" && (
          <HintedControl hint={MENTION_HINT} bare={voice.state === "idle"}>
            <button
              type="button"
              onClick={triggerMentionButton}
              disabled={voice.state !== "idle"}
              className={control}
              aria-label="Mencionar no contexto"
            >
              <AtSign className="size-4" aria-hidden="true" />
            </button>
          </HintedControl>
        )}
        <span className="col-start-3 row-start-1 min-w-0">
          {voice.state === "recording" ? <VoiceLevel analyser={voice.analyser} seconds={voice.seconds} /> : <span aria-label="Contexto da próxima mensagem" className="block min-w-0">{tools.contextReady && chip ? <ContextChip chip={chip} hint={<>{CONTEXT_HINT}<br />{tools.contextLabel}</>} /> : <span className="block truncate text-xs text-muted-foreground">Carregando contexto…</span>}</span>}
        </span>
        <span className="col-start-4 row-start-1"><PermissionModeControl disabled={voice.state !== "idle"} /></span>
        <span className="col-start-5 row-start-1">
        {voice.state === "recording" ? (
          <Hint label="Descartar gravação"><button type="button" onClick={voice.cancel} aria-label="Descartar gravação" className={control}><Trash2 className="size-4" /></button></Hint>
        ) : (
          <HintedControl hint={audioHint ?? MIC_HINT} bare={tools.modalities.audio && voice.state === "idle"}>
            <button type="button" onClick={() => void voice.start()} disabled={!tools.modalities.audio || voice.state !== "idle"} aria-label="Gravar áudio" className={control}><Mic className="size-4" /></button>
          </HintedControl>
        )}
        </span>
        <span className="col-start-6 row-start-1">
        {voice.state === "recording" ? (
          <Hint label="Parar gravação e enviar"><button type="button" onClick={voice.finish} className={round} aria-label="Parar gravação e enviar"><Square className="size-3.5 fill-current" /></button></Hint>
        ) : voice.state === "transcribing" ? (
          <span className={cn(round, "bg-primary/85")} aria-hidden="true"><LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" /></span>
        ) : <>
          <AuiIf condition={(state) => state.thread.isRunning}>
            <Hint label="Interrompe a resposta do Lume."><ComposerPrimitive.Cancel className={round} aria-label="Parar resposta"><Square className="size-3.5 fill-current" /></ComposerPrimitive.Cancel></Hint>
          </AuiIf>
          <AuiIf condition={(state) => !state.thread.isRunning}>
            <Hint label="Enter envia a mensagem; Shift + Enter quebra a linha."><ComposerPrimitive.Send disabled={tools.uploading > 0 || !tools.contextReady} className={cn(round, "disabled:cursor-default disabled:bg-primary/85", (tools.uploading > 0 || !tools.contextReady) && "bg-primary/85")} aria-label="Enviar mensagem"><ArrowUp className="size-4" /></ComposerPrimitive.Send></Hint>
          </AuiIf>
        </>}
        </span>
      </div>
    </ComposerPrimitive.Root>
  );
}
