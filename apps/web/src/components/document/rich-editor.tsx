"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TableKit } from "@tiptap/extension-table";
import { ArrowUUpLeftIcon, ArrowUUpRightIcon, ArrowUpIcon, ChatTextIcon, CircleNotchIcon, ListBulletsIcon, ListNumbersIcon, QuotesIcon, TableIcon, TextBIcon, TextHTwoIcon, TextItalicIcon } from "@/components/ui/icons";
import { LumeLogo } from "@/components/lume-logo";
import { ChangeHighlight, changeHighlightKey, highlightDecorations } from "./change-highlight";
import { CommentMarks, commentDecorations, commentMarksKey, type CommentAnchor } from "./comment-marks";
import { blockTexts, changedBlocks } from "./change-blocks";
import { DecorationSet } from "@tiptap/pm/view";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useCanvasActive } from '@/components/lume/canvas-host';

export type RichEditorHandle = {
  /** Replaces the text without counting as an edit, e.g. after the Lume changed the document. */
  setMarkdown: (markdown: string) => void;
  focus: () => void;
  /** The text of each block, to compare with the next version when the Lume changes it. */
  blockTexts: () => string[];
  /** Scrolls to the text a comment sits on; false when the text is no longer there. */
  revealComment: (key: string) => boolean;
};

const HIGHLIGHT_MS = 6000;

/**
 * Word-like editing over the Markdown the document is stored in. Only what the DOCX export
 * reproduces is offered (headings, bold, italic, lists, quotes, tables), so the page and the Word
 * file agree.
 */
export const RichEditor = forwardRef<RichEditorHandle, {
  initialMarkdown: string;
  onChange: (markdown: string) => void;
  onSave?: () => void;
  style?: CSSProperties;
  label: string;
  /** Sends the selected text and what to change about it to the Lume; absent hides the option. */
  onAsk?: (request: { excerpt: string; instruction: string }) => Promise<void>;
  /** Saves the person's comment on the selected text; absent hides the option. */
  onComment?: (request: { quote: string; body: string }) => Promise<void>;
  /** Block texts of the version before this one; blocks not among them are marked for a moment. */
  highlightAgainst?: string[] | null;
  /** What sits above the text in the page column: the status line and the title. */
  before?: ReactNode;
  /** The open review comments, marked on the text they sit on. */
  comments?: readonly CommentAnchor[];
  /** The citations that checked out, underlined in green. */
  checkedCitations?: readonly string[];
  activeComment?: string | null;
  onCommentClick?: (key: string) => void;
  /** What sits beside the text from `lg`: the comments. */
  aside?: ReactNode;
}>(function RichEditor({ initialMarkdown, onChange, onSave, style, label, onAsk, onComment, highlightAgainst, before, comments, checkedCitations, activeComment = null, onCommentClick, aside }, ref) {
  const canvasActive = useCanvasActive();
  // The editor keeps the callbacks it was created with; these refs hand it the current ones.
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  useEffect(() => { onChangeRef.current = onChange; onSaveRef.current = onSave; });
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        code: false, codeBlock: false, strike: false, underline: false, link: false, horizontalRule: false,
      }),
      // Cells hold one paragraph of inline text: that is what a Markdown table can store.
      TableKit.configure({ table: { resizable: false } }),
      ChangeHighlight,
      CommentMarks,
      Markdown,
    ],
    content: initialMarkdown,
    contentType: "markdown",
    editorProps: {
      attributes: { "aria-label": label, "aria-multiline": "true", role: "textbox", spellcheck: "true", lang: "pt-BR" },
      handleKeyDown: (_view, event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); onSaveRef.current?.(); return true; }
        return false;
      },
    },
    onUpdate: ({ editor: current }) => onChangeRef.current(current.getMarkdown()),
  });

  useImperativeHandle(ref, () => ({
    setMarkdown: (markdown) => { editor?.commands.setContent(markdown, { contentType: "markdown", emitUpdate: false }); },
    focus: () => { editor?.commands.focus(); },
    blockTexts: () => editor ? blockTexts(editor.state.doc) : [],
    revealComment: (key) => {
      const mark = editor?.view.dom.querySelector(`[data-comment="${CSS.escape(key)}"]`);
      if (!mark) return false;
      mark.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      return true;
    },
  }), [editor]);

  // The comments' marks follow the text as it is edited, and are drawn again when the comments change.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta(commentMarksKey, commentDecorations(editor.state.doc, comments ?? [], activeComment, checkedCitations)));
  }, [editor, comments, activeComment, checkedCitations]);

  // Mark what changed, bring the first change into view, then let the marks go.
  useEffect(() => {
    if (!canvasActive || !editor || !highlightAgainst) return;
    const { doc } = editor.state;
    const first = changedBlocks(doc, highlightAgainst)[0];
    if (!first) return;
    editor.view.dispatch(editor.state.tr.setMeta(changeHighlightKey, highlightDecorations(doc, highlightAgainst)));
    const node = editor.view.nodeDOM(first.from);
    if (node instanceof HTMLElement) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      node.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
    }
    const timer = setTimeout(() => {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(changeHighlightKey, DecorationSet.empty));
    }, HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [canvasActive, editor, highlightAgainst]);

  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => current ? {
      heading: current.isActive("heading", { level: 2 }), bold: current.isActive("bold"), italic: current.isActive("italic"),
      bullet: current.isActive("bulletList"), ordered: current.isActive("orderedList"), quote: current.isActive("blockquote"),
      undo: current.can().undo(), redo: current.can().redo(), table: current.isActive("table"),
    } : null,
  });

  if (!editor) return <div className="min-h-[60dvh]" aria-busy="true" />;
  const chain = () => editor.chain().focus();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="sticky top-0 z-10 flex items-center gap-0.5 overflow-x-auto border-b border-border bg-background px-2 py-1 text-muted-foreground [scrollbar-width:none] md:flex-wrap md:justify-center md:overflow-visible md:px-6" role="toolbar" aria-label="Formatação">
        <Tool label="Título de seção" pressed={active?.heading} onClick={() => chain().toggleHeading({ level: 2 }).run()}><TextHTwoIcon /></Tool>
        <Tool label="Negrito" pressed={active?.bold} onClick={() => chain().toggleBold().run()}><TextBIcon /></Tool>
        <Tool label="Itálico" pressed={active?.italic} onClick={() => chain().toggleItalic().run()}><TextItalicIcon /></Tool>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
        <Tool label="Lista" pressed={active?.bullet} onClick={() => chain().toggleBulletList().run()}><ListBulletsIcon /></Tool>
        <Tool label="Lista numerada" pressed={active?.ordered} onClick={() => chain().toggleOrderedList().run()}><ListNumbersIcon /></Tool>
        <Tool label="Citação" pressed={active?.quote} onClick={() => chain().toggleBlockquote().run()}><QuotesIcon /></Tool>
        <Tool label="Inserir tabela" disabled={active?.table} onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><TableIcon /></Tool>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
        <Tool label="Desfazer" disabled={!active?.undo} onClick={() => chain().undo().run()}><ArrowUUpLeftIcon /></Tool>
        <Tool label="Refazer" disabled={!active?.redo} onClick={() => chain().redo().run()}><ArrowUUpRightIcon /></Tool>
        {active?.table && (
          <div className="flex flex-wrap items-center gap-0.5 md:ml-2 md:border-l md:pl-2" role="group" aria-label="Tabela">
            <TableAction onClick={() => chain().addRowAfter().run()}>+ linha</TableAction>
            <TableAction onClick={() => chain().addColumnAfter().run()}>+ coluna</TableAction>
            <TableAction onClick={() => chain().deleteRow().run()}>− linha</TableAction>
            <TableAction onClick={() => chain().deleteColumn().run()}>− coluna</TableAction>
            <TableAction onClick={() => chain().deleteTable().run()}>Excluir tabela</TableAction>
          </div>
        )}
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 pt-5 pb-24 md:px-10 md:pt-11 md:pb-[120px]">
          <div className="mx-auto flex w-full max-w-[640px] flex-col gap-[18px]">
            {before}
            <div className="document-prose w-full max-w-full" style={style}
              onClick={(event) => {
                const key = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-comment]")?.dataset.comment : undefined;
                if (key) onCommentClick?.(key);
              }}>
              <EditorContent editor={editor} />
              {(onAsk || onComment) && <SelectionMenu editor={editor} onAsk={onAsk} onComment={onComment} />}
            </div>
          </div>
        </div>
        {aside}
      </div>
    </div>
  );
});

function TableAction({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <Button type="button" variant="ghost" size="sm" className="px-2 text-[13px] md:min-h-8" onClick={onClick}>{children}</Button>;
}

function Tool({ label, pressed, disabled, onClick, children }: { label: string; pressed?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Hint label={label} side="bottom">
      <Button type="button" variant="ghost" size="icon-sm" className={cn("size-11 md:size-[30px]", pressed && "bg-selected text-foreground")}
        aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
        {children}
      </Button>
    </Hint>
  );
}

/**
 * A selection gets two actions: comment on it, as in a shared document, or ask the Lume to change
 * just that. A request goes to the conversation with the excerpt, and the Lume answers by editing.
 */
function SelectionMenu({ editor, onAsk, onComment }: {
  editor: Editor;
  onAsk?: (request: { excerpt: string; instruction: string }) => Promise<void>;
  onComment?: (request: { quote: string; body: string }) => Promise<void>;
}) {
  const active = useCanvasActive();
  const [open, setOpen] = useState<{ mode: "ask" | "comment"; text: string } | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function start(mode: "ask" | "comment") {
    const { from, to } = editor.state.selection;
    // A comment names the passage it sits on, so it keeps the passage short.
    setOpen({ mode, text: editor.state.doc.textBetween(from, to, "\n").trim().slice(0, mode === "comment" ? 500 : 4000).trim() });
    setValue("");
    setError("");
  }
  function reset() { setOpen(null); setValue(""); setError(""); }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!open || !value.trim()) return;
    setBusy(true);
    setError("");
    try {
      if (open.mode === "comment") await onComment?.({ quote: open.text, body: value.trim() });
      else await onAsk?.({ excerpt: open.text, instruction: value.trim() });
      reset();
      editor.commands.setTextSelection(editor.state.selection.to);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : open.mode === "comment" ? "Não foi possível comentar." : "Não foi possível enviar o pedido.");
    } finally { setBusy(false); }
  }

  const comment = open?.mode === "comment";
  const field = comment ? "Comentário sobre o trecho selecionado" : "O que mudar no trecho selecionado";
  return (
    <BubbleMenu editor={editor} options={{ placement: "bottom-start", offset: 8 }}
      shouldShow={({ state }) => active && (open !== null || (!state.selection.empty && state.doc.textBetween(state.selection.from, state.selection.to).trim().length > 0))}
      className="z-20 rounded-lg border bg-popover text-popover-foreground shadow-[var(--shadow-float)]">
      {open === null ? (
        <div className="flex items-center gap-0.5 p-0.5">
          {onComment && (
            <Hint label="Anota o trecho para você. Só você vê; o comentário vai para a Justisia quando você usa “Enviar à Justisia”." side="top">
              <Button type="button" variant="ghost" size="sm" className="md:min-h-8" onMouseDown={(event) => event.preventDefault()} onClick={() => start("comment")}>
                <ChatTextIcon className="size-4" aria-hidden="true" />Comentar
              </Button>
            </Hint>
          )}
          {onAsk && (
            <Hint label="Manda o trecho à Justisia, no painel, com o seu pedido: mudar, revisar ou explicar." side="top">
              <Button type="button" variant="ghost" size="sm" className="md:min-h-8" onMouseDown={(event) => event.preventDefault()} onClick={() => start("ask")}>
                <LumeLogo className="h-3.5" />Pedir à Justisia
              </Button>
            </Hint>
          )}
        </div>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="grid w-[min(22rem,calc(100vw-2rem))] gap-1.5 p-2">
          <label className="sr-only" htmlFor="document-selection">{field}</label>
          <div className="flex items-center gap-1">
            <input id="document-selection" autoFocus value={value} onChange={(event) => setValue(event.target.value)} maxLength={2000} disabled={busy}
              onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); reset(); editor.commands.focus(); } }}
              placeholder={comment ? "Comente este trecho" : "O que pedir sobre este trecho?"} className="h-11 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm outline-none placeholder:text-subtle-foreground focus-visible:ring-2 focus-visible:ring-ring md:h-9" />
            <Button type="submit" size="icon-lg" disabled={busy || !value.trim()} aria-label={comment ? "Salvar comentário" : "Enviar à Justisia"}>
              {busy ? <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ArrowUpIcon aria-hidden="true" />}
            </Button>
          </div>
          {error && <p role="alert" className="px-1 text-xs text-destructive">{error}</p>}
        </form>
      )}
    </BubbleMenu>
  );
}
