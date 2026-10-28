"use client";

import { SIGN_IN_PATH } from "@/lib/access-paths";
import { useCanvasActive } from '@/components/lume/canvas-host';

import Link from "next/link";
import { useRouter } from "@/components/lume/canvas-navigation";
import { documentApi, documentHref, documentKey, type DocumentRef } from "@/lib/document-ref";
import { CanvasResourceReadError } from "@/lib/lume-workspace";
import { PublishDocument } from "./publish-document";
import { DeleteArtifactDialog } from "./delete-artifact-dialog";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ArrowLeftIcon, CaretRightIcon, ChatIcon, CircleNotchIcon, ClockCounterClockwiseIcon, DownloadSimpleIcon, SidebarSimpleIcon, TrashIcon, WarningCircleIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useStoredLayout } from "@/components/ui/resize-handle";
import { cn } from "@/lib/utils";
import { sectionTab, sectionTabRow } from "@/components/section-tabs";
import { CheckedCitations } from "./checked-citations";
import type { Typography } from "@/lib/document-export";
import type { RichEditorHandle } from "./rich-editor";
import { DocumentComments, useReviewComments, type ArtifactReference, type ValidationIssue } from "./document-comments";
import { DocumentConflictError, type DocumentDraftRevision } from '@/lib/document-drafts';
import { useDocumentDraft, useDocumentDrafts } from './document-drafts-provider';
import { useLumeState, useLumeWorkspace } from '@/components/lume/workspace-context';
import { NEW_NOTE_TITLE } from '@/lib/case-pages/contracts';

// The editor and the page renderer are the heavy parts; they load when a document opens.
const RichEditor = dynamic(() => import("./rich-editor").then((module) => module.RichEditor), {
  ssr: false, loading: () => <div className="grid flex-1 place-items-center text-sm text-muted-foreground">Abrindo editor…</div>,
});
const PagePreview = dynamic(() => import("./page-preview").then((module) => module.PagePreview), { ssr: false });

type Artifact = {
  id: string; title: string; content: string; version: number; status: string;
  references: ArtifactReference[]; validationIssues: ValidationIssue[]; conversationId: string | null;
};
type Tab = "edit" | "page";
type Version = { version: number; title: string; createdAt: string };

const AUTOSAVE_MS = 1500;
/** From `lg` the comments sit beside the text; below it they open in a sheet. */
const DESKTOP = "(min-width: 1024px)";
const subscribeDesktop = (listener: () => void) => {
  const media = window.matchMedia(DESKTOP);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
};
const emptyDraft = () => null;

function unwrap(value: unknown): Artifact | null {
  const body = value as { artifact?: Partial<Artifact>; page?: Partial<Artifact> } | null;
  const record = body?.artifact ?? body?.page;
  if (!record || typeof record.id !== "string") return null;
  return {
    id: record.id, title: record.title || "Documento sem título", content: record.content ?? "", version: record.version ?? 1,
    status: record.status ?? "draft", references: record.references ?? [], validationIssues: record.validationIssues ?? [],
    conversationId: record.conversationId ?? null,
  };
}

async function errorMessage(response: Response, fallback: string) {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? fallback;
}

/** Word's body typography as the editor's CSS; without a template, the plain export's Arial 11. */
function typographyStyle(typography: Typography | null): CSSProperties {
  const t = typography;
  const width = t?.pageWidthCm && t.marginLeftCm != null && t.marginRightCm != null ? t.pageWidthCm - t.marginLeftCm - t.marginRightCm : 16;
  return {
    "--doc-font": t?.fontFamily ? `"${t.fontFamily.replace(/"/g, "")}", ui-serif, Georgia, serif` : "Arial, Helvetica, sans-serif",
    "--doc-size": `${t?.fontSizePt ?? 11}pt`,
    "--doc-line": String(t?.lineHeight ?? 1.5),
    "--doc-align": t?.textAlign ?? "left",
    "--doc-indent": `${t?.firstLineIndentCm ?? 0}cm`,
    maxWidth: `${Math.max(width, 8)}cm`,
  } as CSSProperties;
}

export type DocumentAsk = { document: DocumentRef; title: string; excerpt: string; instruction: string };
export type DocumentCaseTrail = { caseId: string; caseName: string };
export function DocumentWorkspace({ resource, artifactCase = null }: { resource: DocumentRef; artifactCase?: DocumentCaseTrail | null }) {
  return <DocumentEditor key={documentKey(resource)} resource={resource} artifactCase={artifactCase} />;
}

function DocumentEditor({ resource, artifactCase }: { resource: DocumentRef; artifactCase: DocumentCaseTrail | null }) {
  const active = useCanvasActive();
  const router = useRouter();
  const api = documentApi(resource);
  const key = documentKey(resource);
  const shared = resource.kind === "case-page";
  const workspace = useLumeWorkspace();
  const canvasState = useLumeState();
  const revision = canvasState.revisions[key] ?? 0;
  const draft = useDocumentDraft(key);
  const { register, invalidate: invalidateDraft } = useDocumentDrafts();
  const draftState = useSyncExternalStore(draft.subscribe, draft.getSnapshot, emptyDraft);
  const [storedArtifact, setArtifact] = useState<Artifact | null>(null);
  const artifact = storedArtifact && draftState ? { ...storedArtifact, version: draftState.version } : null;
  const [phase, setPhase] = useState<"loading" | "ready" | "missing">("loading");
  const title = draftState?.title ?? '';
  const saveState = draftState?.state ?? 'saved';
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("edit");
  const [typography, setTypography] = useState<Typography | null>(null);
  const [templateName, setTemplateName] = useState<string | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  // What the editor starts from; replaced (with a new key) whenever the stored text is reloaded.
  const [editorSeed, setEditorSeed] = useState("");
  const [lumeChanged, setLumeChanged] = useState(false);
  const [asked, setAsked] = useState(false);
  // The previous version's blocks, when a reload came from the Lume, so its changes can be marked.
  const [highlightAgainst, setHighlightAgainst] = useState<string[] | null>(null);
  const [rechecking, setRechecking] = useState(false);
  // Bumped after each recheck, so the checked citations read the new result.
  const [citationRun, setCitationRun] = useState(0);
  const [activeComment, setActiveComment] = useState<string | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  // From `lg` the column can fold away for a wider text; the choice is kept in this browser.
  const [foldedComments, setFoldedComments] = useStoredLayout("document-comments");
  // A comment chosen in the text opens a folded column for this visit without changing the choice.
  const [peeking, setPeeking] = useState(false);
  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);
  const [exportError, setExportError] = useState("");
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const deleteTriggerRef = useRef<HTMLElement | null>(null);

  const editorRef = useRef<RichEditorHandle>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  // A note "Adicionar" just made opens with its title selected, so the person names it first.
  const namedNew = useRef(false);
  useEffect(() => {
    if (phase !== 'ready' || namedNew.current || !shared || !storedArtifact) return;
    namedNew.current = true;
    if (storedArtifact.title === NEW_NOTE_TITLE && !storedArtifact.content.trim()) { titleRef.current?.focus(); titleRef.current?.select(); }
  }, [phase, shared, storedArtifact]);

  const request = useCallback(async (url: string, init?: RequestInit) => {
    const read = draft.captureRevision();
    const access = workspace.controller.captureResourceAccess({ kind: 'document', document: resource, href: documentHref(resource), title: draft.getSnapshot()?.title ?? '' });
    if (!draft.isValid(read)) throw new DOMException('Recurso invalidado.', 'AbortError');
    const response = await fetch(url, init);
    if (!draft.isValid(read)) throw new DOMException('Recurso invalidado.', 'AbortError');
    if (response.status === 401) { window.dispatchEvent(new Event('lume:session-ended')); router.replace(SIGN_IN_PATH); router.refresh(); throw new CanvasResourceReadError(401); }
    if (shared && (response.status === 403 || response.status === 404)) {
      workspace.invalidateResource(access);
      throw new CanvasResourceReadError(response.status);
    }
    if (response.status === 409) {
      draft.conflict();
      throw new DocumentConflictError('Este documento mudou em outro lugar. Suas alterações foram preservadas. Escolha qual versão manter.');
    }
    return response;
  }, [draft, resource, router, shared, workspace]);

  const apply = useCallback((next: Artifact, read: DocumentDraftRevision) => {
    if (!draft.replace(next, read)) return;
    setArtifact(next);
    setEditorSeed(next.content);
    setEditorKey((key) => key + 1);
    setLumeChanged(false);
    setError("");
    setPhase("ready");
  }, [draft]);

  const fetchArtifact = useCallback(async (signal?: AbortSignal) => {
    const read = draft.captureRevision();
    const response = await request(`${api}`, { signal, cache: "no-store" });
    if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível abrir o documento."));
    const next = unwrap(await response.json());
    if (!draft.isValid(read)) throw new DOMException('Recurso invalidado.', 'AbortError');
    if (!next) throw new Error("O documento retornou dados incompletos.");
    return next;
  }, [api, draft, request]);

  const fail = useCallback((cause: unknown) => {
    if (cause instanceof DOMException && cause.name === 'AbortError') return;
    setError(cause instanceof Error ? cause.message : "Não foi possível abrir o documento.");
    setPhase((current) => current === "ready" ? current : "missing");
  }, []);

  const load = useCallback((highlight = false, read = draft.captureRevision()) => {
    const previous = highlight ? editorRef.current?.blockTexts() ?? null : null;
    return draft.waitForSave().then(() => fetchArtifact()).then((next) => {
      apply(next, read); setHighlightAgainst(previous);
    }, fail);
  }, [draft, fetchArtifact, apply, fail]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const read = draft.captureRevision();
    const previousContent = draft.getSnapshot()?.content;
    void draft.waitForSave().then(() => fetchArtifact(controller.signal)).then(next => {
      if (controller.signal.aborted || !draft.isValid(read)) return;
      draft.open(next, read);
      const current = draft.getSnapshot();
      setArtifact(next);
      setEditorSeed(current?.content ?? next.content);
      if (previousContent !== current?.content) editorRef.current?.setMarkdown(current?.content ?? next.content);
      setPhase('ready');
    }, (cause) => { if (!controller.signal.aborted) fail(cause); });
    request(`${api}/format`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => response.ok ? await response.json() as { typography: Typography | null; templateName: string | null } : null)
      .then((body) => { if (body && !controller.signal.aborted && draft.isValid(read)) { setTypography(body.typography); setTemplateName(body.templateName); } })
      .catch(() => undefined);
    return () => controller.abort();
  }, [active, api, draft, fetchArtifact, fail, request]);

  /** Saves what is on screen. `snapshot` also records a version in the history. */
  const save = useCallback((snapshot: boolean, leaving = false) => draft.save(async sent => {
    const read = draft.captureRevision();
    const body = JSON.stringify(sent);
    const response = await request(`${api}`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, cache: 'no-store', body,
      keepalive: leaving && new TextEncoder().encode(body).byteLength <= 64 * 1024,
    });
    if (!response.ok) throw new Error(await errorMessage(response, 'Não foi possível salvar o documento.'));
    const next = unwrap(await response.json());
    if (!draft.isValid(read)) throw new DOMException('Recurso invalidado.', 'AbortError');
    if (!next) throw new Error('O documento retornou dados incompletos.');
    setArtifact(next);
    setError('');
    return { version: next.version };
  }, snapshot), [api, draft, request]);

  useEffect(() => register(key, () => save(true)), [key, register, save]);

  // Autosave after a pause in typing.
  useEffect(() => {
    if (saveState !== "dirty" || confirmingDelete) return;
    const timer = setTimeout(() => void save(false), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [saveState, draftState?.content, draftState?.title, save, editorKey, confirmingDelete]);


  // Lifecycle saves share the autosave lock and update its version, including when the
  // page is restored from the back/forward cache. Unmount still finishes a queued save.
  useEffect(() => {
    const flush = () => { void save(true, true); };
    const onHide = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [draft, save]);

  // The Lume changed the document: reload, unless the person has words the reload would discard.
  const seenRevision = useRef(revision);
  useEffect(() => {
    if (revision === seenRevision.current) return;
    seenRevision.current = revision;
    const frame = requestAnimationFrame(() => {
      setAsked(false);
      if (draft.getSnapshot()?.state !== "saved") setLumeChanged(true);
      else void load(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [revision, draft, load]);

  async function keepMine() {
    // The Lume's version stays in the history; the person's text becomes the newest version.
    try {
      await draft.waitForSave();
      const latest = await fetchArtifact();
      draft.rebase(latest.version);
      setLumeChanged(false);
      await save(true);
    } catch (cause) { fail(cause); }
  }

  // The Lume reads the stored text, so what is on screen is saved as a version first.
  async function ask(request: { excerpt: string; instruction: string }) {
    if (!await save(true)) throw new Error("Salve o documento antes de pedir ao Lume.");
    await workspace.ask({ document: resource, title: draft.getSnapshot()?.title.trim() || "Documento sem título", ...request });
    setAsked(true);
  }

  async function recheckCitations() {
    setRechecking(true);
    try {
      if (!await save(true)) return;
      const response = await fetch(`${api}/citations`, { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível conferir as citações."));
      setCitationRun(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível conferir as citações.");
    } finally { setRechecking(false); }
  }

  function changeContent(markdown: string) {
    draft.edit({ content: markdown });
  }
  function changeTitle(value: string) {
    draft.edit({ title: value });
  }

  async function openTab(next: Tab) {
    if (next === "page" && !await save(true)) return;
    setTab(next);
  }

  async function download(format: "pdf" | "docx") {
    if (exporting || !artifact) return;
    setExportMenuOpen(false);
    setExporting(format);
    setExportError("");
    try {
      const read = draft.captureRevision();
      if (!await save(true)) return;
      const response = await request(`${api}/export?format=${format}&version=${draft.getSnapshot()?.version}`, { cache: "no-store" });
      if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível exportar o documento."));
      const blob = await response.blob();
      if (!draft.isValid(read)) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${draft.getSnapshot()?.title.replace(/[\\/:*?"<>|]/g, "-") || "documento"}.${format}`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) { setExportError(cause instanceof Error ? cause.message : "Não foi possível exportar o documento."); }
    finally { setExporting(null); }
  }

  const comments = useReviewComments({
    artifactId: artifact?.id ?? '', version: artifact?.version ?? 0, enabled: active && !shared && !!artifact, refresh: rechecking,
    onSend: async (message) => { await ask({ excerpt: '', instruction: message }); },
  });
  const anchors = useMemo(() => comments.open.flatMap(item => item.quote ? [{ key: item.key, quote: item.quote }] : []), [comments.open]);
  const desktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches, () => true);
  // A comment chosen in the list shows its text; one chosen in the text shows its card.
  const showComment = useCallback((key: string, from: 'list' | 'text') => {
    setActiveComment(key);
    if (from === 'list') { setCommentsOpen(false); requestAnimationFrame(() => editorRef.current?.revealComment(key)); }
    else if (!window.matchMedia(DESKTOP).matches) setCommentsOpen(true);
    else setPeeking(true);
  }, []);

  if (phase === "loading") {
    return <div className="grid flex-1 place-items-center text-sm text-muted-foreground" role="status"><span className="flex items-center gap-2"><CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Abrindo documento…</span></div>;
  }
  if (phase === "missing" || !artifact) {
    return (
      <div className="grid flex-1 place-items-center px-6 text-center">
        <div>
          <p className="text-sm text-destructive">{error || "Documento não encontrado."}</p>
          <Button asChild variant="outline" className="mt-4"><Link href="/app/agents">Voltar ao Lume</Link></Button>
        </div>
      </div>
    );
  }

  const commentCount = comments.items ? comments.open.length : 0;
  const commentsShown = foldedComments !== "1" || peeking;
  function toggleComments() {
    if (!desktop) { setCommentsOpen(true); return; }
    setPeeking(false);
    setFoldedComments(commentsShown ? "1" : null);
  }
  const commentPanel = <DocumentComments comments={comments} dirty={saveState !== "saved"} rechecking={rechecking} onRecheck={() => void recheckCitations()}
    active={activeComment} onActivate={(key) => showComment(key, 'list')} references={artifact.references ?? []}
    citations={shared ? null : <CheckedCitations api={api} version={artifact.version} refresh={citationRun} />} />;
  const status = saveState === "saving" ? "Salvando…" : saveState === "dirty" ? "Alterações não salvas" : saveState === "conflict" ? "Conflito de versão"
    : saveState === "error" ? "Não salvo" : "Salvo";
  const caseHref = artifactCase ? `/app/vault/cases/${encodeURIComponent(artifactCase.caseId)}` : null;
  const back = shared ? { href: `/app/vault/cases/${encodeURIComponent(resource.caseId)}?section=pages`, label: "Voltar ao caso" }
    : caseHref ? { href: `${caseHref}?section=artifacts`, label: "Voltar ao caso" }
    : artifact.conversationId ? { href: `/app/agents?conversationId=${encodeURIComponent(artifact.conversationId)}`, label: "Voltar à conversa" }
    : { href: "/app/vault", label: "Voltar aos casos" };
  const backHref = back.href;
  // The draft goes first, so neither the navigation's save nor the editor's last flush can save
  // a document that no longer exists; then the canvas leaves it and closes its place.
  const handleDeleted = () => {
    setConfirmingDelete(false);
    setPhase("loading");
    invalidateDraft(key);
    void workspace.navigate(backHref).then((moved) => {
      if (moved) workspace.controller.dispatch({ type: 'close', key });
      else setPhase("missing");
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex min-h-14 shrink-0 items-center gap-1.5 border-b px-2 md:px-4">
        <Hint label={back.label} side="bottom"><Button asChild variant="ghost" size="icon-lg" aria-label={back.label}><Link href={backHref}><ArrowLeftIcon /></Link></Button></Hint>
        <label className="min-w-0 flex-1">
          <span className="sr-only">Título do documento</span>
          <input ref={titleRef} value={title} onChange={(event) => changeTitle(event.target.value)} maxLength={200} placeholder={shared ? "Título da nota" : "Título do documento"}
            className="w-full truncate bg-transparent text-[22px] leading-tight tracking-[-0.02em] outline-none placeholder:text-subtle-foreground focus-visible:underline focus-visible:decoration-brand focus-visible:underline-offset-4 md:text-[26px]" />
        </label>
        <span className={cn("hidden shrink-0 text-xs sm:inline", saveState === "conflict" || saveState === "error" ? "text-destructive" : "text-muted-foreground")} aria-live="polite">{status}</span>
        <Versions api={api} request={request} current={artifact.version} beforeRestore={async () => {
          const read = draft.captureRevision();
          return await save(true) && draft.isValid(read) ? { version: draft.getSnapshot()?.version ?? artifact.version, read } : null;
        }} onRestored={(read) => void load(true, read)} />
        {!shared && <PublishDocument artifactId={artifact.id} beforePublish={() => save(true)} />}
        {!shared && (
          <Hint label="Exclui definitivamente este documento e todo o seu histórico." side="bottom">
            <Button type="button" variant="ghost" aria-label="Excluir documento" className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={(event) => { deleteTriggerRef.current = event.currentTarget; setConfirmingDelete(true); }}>
              <TrashIcon aria-hidden="true" /><span className="hidden sm:inline">Excluir</span>
            </Button>
          </Hint>
        )}
        <Popover open={exportMenuOpen} onOpenChange={setExportMenuOpen}>
          <Hint label="Baixa o documento em PDF ou DOCX. A edição atual é salva antes." side="bottom" align="end"><PopoverTrigger asChild><Button disabled={exporting !== null} aria-label={exporting ? `Exportando ${exporting.toUpperCase()}` : "Exportar documento"}>{exporting ? <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <DownloadSimpleIcon aria-hidden="true" />}<span className="hidden sm:inline">{exporting ? "Exportando…" : "Exportar"}</span></Button></PopoverTrigger></Hint>
          <PopoverContent align="end" className="grid w-44 gap-1 p-1">
            <Button variant="ghost" className="justify-start" onClick={() => void download("pdf")}>Exportar PDF</Button>
            <Button variant="ghost" className="justify-start" onClick={() => void download("docx")}>Exportar DOCX</Button>
          </PopoverContent>
        </Popover>
      </header>
      {!shared && <DeleteArtifactDialog artifactId={artifact.id} version={artifact.version} open={confirmingDelete}
        onOpenChange={setConfirmingDelete} onDeleted={handleDeleted} returnFocusTo={deleteTriggerRef} />}
      {!shared && artifactCase && caseHref && (
        <nav aria-label="Trilha" className="flex flex-wrap items-center gap-1 border-b px-4 py-2 text-[13px] text-muted-foreground">
          <Link href="/app/vault" className="rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Casos</Link>
          <CaretRightIcon className="size-3.5" aria-hidden="true" />
          <Link href={caseHref} className="max-w-56 truncate rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{artifactCase.caseName}</Link>
          <CaretRightIcon className="size-3.5" aria-hidden="true" />
          <Link href={`${caseHref}?section=artifacts`} className="rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Artefatos</Link>
        </nav>
      )}
      <p className="border-b px-4 py-2 text-xs text-muted-foreground">{shared ? "Compartilhado com quem tem acesso à pasta e às fontes utilizadas." : "Particular. Só você pode acessar este documento."}</p>
      {exportError && <p role="alert" className="border-b px-4 py-3 text-sm text-destructive">{exportError}</p>}

      <div className={cn(sectionTabRow, "shrink-0 items-center px-4")} role="tablist" aria-label="Modo do documento">
        {([["edit", "Editar", "Escreva e formate o texto. Os comentários ficam ao lado."], ["page", "Página", "Mostra como o documento fica nas páginas da exportação."]] as const).map(([value, label, hint]) => (
          <Hint key={value} label={hint} side="bottom" align="start">
            <button type="button" role="tab" aria-selected={tab === value} aria-controls={`document-${value}`} id={`document-tab-${value}`}
              onClick={() => void openTab(value)}
              className={sectionTab(tab === value, "max-md:h-11")}>
              {label}
            </button>
          </Hint>
        ))}
        <span className="ml-auto hidden truncate pl-3 text-xs text-subtle-foreground md:inline">{templateName ? `Modelo: ${templateName}` : "Sem modelo de documento"}</span>
        {!shared && tab === "edit" && (
          <Hint label={!desktop ? "Abre os comentários do documento." : commentsShown ? "Recolhe a coluna de comentários para ampliar o texto." : "Mostra a coluna de comentários ao lado do texto."} side="bottom" align="end">
            <Button type="button" variant="ghost" size="sm" className="ml-auto md:ml-2 md:min-h-8" onClick={toggleComments}
              {...(desktop ? { "aria-expanded": commentsShown, "aria-controls": "document-comments" } : { "aria-haspopup": "dialog" as const, "aria-expanded": commentsOpen })}>
              {desktop ? <SidebarSimpleIcon className="-scale-x-100" aria-hidden="true" /> : <ChatIcon aria-hidden="true" />}
              Comentários{commentCount > 0 && <span className="font-mono text-xs text-muted-foreground">{commentCount}</span>}
            </Button>
          </Hint>
        )}
      </div>

      {asked && !lumeChanged && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-[13px] text-brand-ink" role="status">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-brand" />
          <span className="min-w-0 flex-1">Pedido enviado ao Lume. A resposta segue no painel, e o que ele mudar aparece aqui.</span>
        </div>
      )}
      {(lumeChanged || saveState === 'conflict') && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-[13px] text-brand-ink" role="status">
          <WarningCircleIcon aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">{lumeChanged ? 'O Lume alterou este documento enquanto você editava.' : 'Este documento mudou em outro lugar. Suas alterações foram preservadas.'}</span>
          <Button size="sm" variant="outline" className="md:min-h-8" onClick={() => void load(true)}>{lumeChanged ? 'Ver versão do Lume' : 'Ver versão salva'}</Button>
          <Button size="sm" variant="ghost" className="md:min-h-8" onClick={() => void keepMine()}>Manter a minha</Button>
        </div>
      )}
      {(error || draftState?.error) && (
        <p className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-sm text-destructive" role="alert">
          <WarningCircleIcon className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1">{draftState?.error || error}</span>
          {saveState === "error" && <Button size="sm" variant="outline" className="md:min-h-8" onClick={() => void save(true)}>Tentar salvar novamente</Button>}
        </p>
      )}

      <div id="document-edit" role="tabpanel" aria-labelledby="document-tab-edit" hidden={tab !== "edit"} className="flex min-h-0 flex-1 flex-col data-[hidden]:hidden" data-hidden={tab !== "edit" || undefined}>
        <RichEditor key={editorKey} ref={editorRef} initialMarkdown={editorSeed} onChange={changeContent} onSave={() => void save(true)}
          style={typographyStyle(typography)} label="Texto do documento" onAsk={ask} highlightAgainst={highlightAgainst}
          onComment={shared ? undefined : ({ quote, body }) => comments.add(quote, body)}
          comments={shared ? undefined : anchors} activeComment={activeComment} onCommentClick={(key) => showComment(key, 'text')}
          aside={!shared && desktop ? <aside id="document-comments" aria-label="Comentários do documento" hidden={!commentsShown} className={cn("flex w-[320px] shrink-0 flex-col border-l", !commentsShown && "hidden")}>{commentPanel}</aside> : undefined} />
      </div>
      {!shared && !desktop && (
        <Sheet open={commentsOpen} onOpenChange={setCommentsOpen}>
          <SheetContent side="bottom" className="flex max-h-[min(88dvh,900px)] flex-col gap-0 p-0">
            <SheetTitle className="sr-only">Comentários do documento</SheetTitle>
            {commentPanel}
          </SheetContent>
        </Sheet>
      )}
      {tab === "page" && (
        <div id="document-page" role="tabpanel" aria-labelledby="document-tab-page" className="flex min-h-0 flex-1 flex-col">
          <PagePreview api={api} version={artifact.version} request={request} />
        </div>
      )}
    </div>
  );
}

function Versions({ api, current, request, beforeRestore, onRestored }: {
  api: string; current: number; request: (url: string, init?: RequestInit) => Promise<Response>;
  beforeRestore: () => Promise<{ version: number; read: DocumentDraftRevision } | null>;
  onRestored: (read: DocumentDraftRevision) => void;
}) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    request(`${api}/versions`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível listar as versões."));
        setVersions(((await response.json()) as { versions: Version[] }).versions);
      })
      .catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Não foi possível listar as versões."); });
    return () => controller.abort();
  }, [open, api, request]);

  async function restore(version: number) {
    setBusy(version);
    setError("");
    try {
      const saved = await beforeRestore();
      if (saved === null) {
        setError("Salve as alterações antes de restaurar uma versão.");
        return;
      }
      const response = await request(`${api}/restore`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(api.startsWith('/api/cases/') ? { version: saved.version, restoreVersion: version } : { version }),
      });
      if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível restaurar a versão."));
      setOpen(false);
      onRestored(saved.read);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível restaurar a versão.");
    } finally { setBusy(null); }
  }

  const when = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }); };

  return (
    <Popover open={open} onOpenChange={(next) => { if (next) { setVersions(null); setError(""); } setOpen(next); }}>
      <Hint label="Versões anteriores do documento. Você pode restaurar uma." side="bottom">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-lg" aria-label="Versões"><ClockCounterClockwiseIcon /></Button>
        </PopoverTrigger>
      </Hint>
      <PopoverContent align="end" className="w-80 p-0">
        <p className="border-b px-4 py-3 text-sm font-medium">Versões</p>
        <div className="max-h-80 overflow-y-auto">
          {!versions && !error && <p role="status" className="px-4 py-3 text-sm text-muted-foreground">Carregando…</p>}
          {error && <p role="alert" className="px-4 py-3 text-sm text-destructive">{error}</p>}
          {versions?.length === 0 && <p className="px-4 py-3 text-sm text-subtle-foreground">Nenhuma versão registrada.</p>}
          {versions && versions.length > 0 && (
            <div className="divide-y">
              {versions.map((item) => (
                <div key={item.version} className="flex items-center gap-2 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">Versão {item.version}{item.version === current ? " · atual" : ""}</p>
                    <p className="text-xs text-muted-foreground">{when(item.createdAt)}</p>
                  </div>
                  {item.version !== current && (
                    <Button size="sm" variant="ghost" className="md:min-h-8" disabled={busy !== null} onClick={() => void restore(item.version)}>
                      {busy === item.version && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}Restaurar
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
