"use client";

import { SIGN_IN_PATH } from "@/lib/access-paths";
import { useCanvasActive } from '@/components/lume/canvas-host';

import Link from "next/link";
import { useRouter } from "@/components/lume/canvas-navigation";
import { NEW_DOCUMENT_TITLE, documentApi, documentHref, documentKey, type DocumentRef } from "@/lib/document-ref";
import { CanvasResourceReadError } from "@/lib/lume-workspace";
import { PublishDocument } from "./publish-document";
import { useAskSignature } from "@/components/sign/ask-signature";
import { DeleteArtifactDialog } from "./delete-artifact-dialog";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ArrowLeftIcon, ArrowsInIcon, ArrowsOutIcon, CaretDownIcon, CaretRightIcon, ChatCircleIcon, CheckIcon, CircleNotchIcon, ClockCounterClockwiseIcon, CopyIcon, FileDocIcon, FilePdfIcon, HardDriveIcon, PencilLineIcon, ShareNetworkIcon, SidebarSimpleIcon, TrashIcon, WarningCircleIcon, XIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SaveForm } from "@/components/agent-artifacts-panel";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { citationTone } from "@/lib/citations/labels";
import { useStoredLayout } from "@/components/ui/resize-handle";
import { cn } from "@/lib/utils";
import { CheckedCitations, useCheckedCitations } from "./checked-citations";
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
  /** The Lume's drafting model is still writing it ('running'), or could not ('failed'). */
  drafting: "running" | "failed" | null; draftingError: string | null;
};
type Tab = "edit" | "page";
type Version = { version: number; title: string; createdAt: string };
type FormatInfo = {
  typography: Typography | null;
  templateName: string | null;
  configuredTemplateName?: string | null;
  officeName?: string;
  includeOfficeHeader?: boolean;
  includeOfficeTemplate?: boolean;
};

const AUTOSAVE_MS = 3000;
/** How often a document the Lume is still drafting is read again. */
const DRAFTING_POLL_MS = 4000;
/** From `lg` the comments sit beside the text; below it they open in a sheet. */
const DESKTOP = "(min-width: 1024px)";
const subscribeDesktop = (listener: () => void) => {
  const media = window.matchMedia(DESKTOP);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
};
const emptyDraft = () => null;

function unwrap(value: unknown, fallbackContent?: string): Artifact | null {
  const body = value as { artifact?: Partial<Artifact>; page?: Partial<Artifact> } | null;
  const record = body?.artifact ?? body?.page;
  if (!record || typeof record.id !== "string") return null;
  return {
    id: record.id, title: record.title || "Documento sem título", content: record.content ?? fallbackContent ?? "", version: record.version ?? 1,
    status: record.status ?? "draft", references: record.references ?? [], validationIssues: record.validationIssues ?? [],
    conversationId: record.conversationId ?? null,
    drafting: record.drafting === "running" || record.drafting === "failed" ? record.drafting : null, draftingError: record.draftingError ?? null,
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
  const [configuredTemplateName, setConfiguredTemplateName] = useState<string | null>(null);
  const [officeName, setOfficeName] = useState("");
  const [includeOfficeHeader, setIncludeOfficeHeader] = useState(false);
  const [includeOfficeTemplate, setIncludeOfficeTemplate] = useState(true);
  const [brandingBusy, setBrandingBusy] = useState(false);
  const [previewRevision, setPreviewRevision] = useState(0);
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
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // What the Copiar menu opened: the release to a case, a copy in the Drive, or the versions.
  const [opened, setOpened] = useState<"publish" | "drive" | "versions" | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState("");
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  // A menu item that opens a dialog or the versions keeps the focus there instead of on the caret.
  const followUp = useRef(false);

  const editorRef = useRef<RichEditorHandle>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const artifactEtagRef = useRef<string | null>(null);
  // A note or document "Novo" just made opens with its title selected, so the person names it first.
  const namedNew = useRef(false);
  useEffect(() => {
    if (phase !== 'ready' || namedNew.current || !storedArtifact) return;
    namedNew.current = true;
    if (storedArtifact.title === (shared ? NEW_NOTE_TITLE : NEW_DOCUMENT_TITLE) && !storedArtifact.content.trim() && !storedArtifact.drafting) { titleRef.current?.focus(); titleRef.current?.select(); }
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
      throw new DocumentConflictError('Este documento mudou em outro lugar. Suas alterações estão salvas. Escolha qual versão manter.');
    }
    return response;
  }, [draft, resource, router, shared, workspace]);

  const apply = useCallback((next: Artifact, read: DocumentDraftRevision) => {
    const previous = draft.getSnapshot();
    if (!draft.replace(next, read)) return;
    setArtifact(next);
    if (!previous || previous.content !== next.content || previous.title !== next.title) {
      setEditorSeed(next.content);
      setEditorKey((key) => key + 1);
    }
    setLumeChanged(false);
    setError("");
    setPhase("ready");
  }, [draft]);

  const applyFormat = useCallback((body: FormatInfo) => {
    setTypography(body.typography);
    setTemplateName(body.templateName);
    if (body.configuredTemplateName !== undefined) setConfiguredTemplateName(body.configuredTemplateName);
    if (body.officeName !== undefined) setOfficeName(body.officeName);
    if (body.includeOfficeHeader !== undefined) setIncludeOfficeHeader(body.includeOfficeHeader);
    if (body.includeOfficeTemplate !== undefined) setIncludeOfficeTemplate(body.includeOfficeTemplate);
  }, []);

  const fetchFormat = useCallback((signal?: AbortSignal) => {
    const read = draft.captureRevision();
    return request(`${api}/format`, { signal, cache: "no-store" })
      .then(async (response) => response.ok ? await response.json() as FormatInfo : null)
      .then((body) => { if (body && !signal?.aborted && draft.isValid(read)) applyFormat(body); })
      .catch(() => undefined);
  }, [api, applyFormat, draft, request]);

  const fetchArtifact = useCallback(async (signal?: AbortSignal) => {
    const read = draft.captureRevision();
    const response = await request(`${api}`, { signal, cache: "no-store" });
    if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível abrir o documento."));
    const etag = response.headers.get("etag");
    if (etag) artifactEtagRef.current = etag;
    const next = unwrap(await response.json());
    if (!draft.isValid(read)) throw new DOMException('Recurso invalidado.', 'AbortError');
    if (!next) throw new Error("O documento retornou dados incompletos.");
    return next;
  }, [api, draft, request]);

  const pollDraftingArtifact = useCallback(async (signal?: AbortSignal) => {
    const read = draft.captureRevision();
    const headers: HeadersInit | undefined = artifactEtagRef.current ? { "If-None-Match": artifactEtagRef.current } : undefined;
    const response = await request(`${api}`, { signal, cache: "no-store", headers });
    if (response.status === 304) return null;
    if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível abrir o documento."));
    const etag = response.headers.get("etag");
    if (etag) artifactEtagRef.current = etag;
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
    void fetchFormat(controller.signal);
    return () => controller.abort();
  }, [active, draft, fetchArtifact, fetchFormat, fail]);

  // A document the Lume is still drafting is read again until its text arrives (or the drafting fails).
  const drafting = storedArtifact?.drafting === "running";
  useEffect(() => {
    if (!active || !drafting) return;
    const controller = new AbortController();
    const poll = () => {
      if (document.visibilityState === "hidden") return;
      const read = draft.captureRevision();
      pollDraftingArtifact(controller.signal).then((next) => {
        if (next && !controller.signal.aborted && next.drafting !== "running") apply(next, read);
      }, () => undefined);
    };
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer !== null || document.visibilityState === "hidden") return;
      timer = setInterval(poll, DRAFTING_POLL_MS);
    };
    const stop = () => {
      if (timer === null) return;
      clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        stop();
      } else {
        poll();
        start();
      }
    };
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      controller.abort();
    };
  }, [active, drafting, draft, pollDraftingArtifact, apply]);

  /** Saves what is on screen. `snapshot` also records a version in the history. */
  const save = useCallback((snapshot: boolean, leaving = false) => draft.save(async sent => {
    const read = draft.captureRevision();
    const body = JSON.stringify(sent);
    const response = await request(`${api}?fields=meta`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, cache: 'no-store', body,
      keepalive: leaving && new TextEncoder().encode(body).byteLength <= 64 * 1024,
    });
    if (!response.ok) throw new Error(await errorMessage(response, 'Não foi possível salvar o documento.'));
    const next = unwrap(await response.json(), sent.content);
    if (!draft.isValid(read)) throw new DOMException('Recurso invalidado.', 'AbortError');
    if (!next) throw new Error('O documento retornou dados incompletos.');
    artifactEtagRef.current = null;
    setArtifact((prev) => ({
      ...next,
      content: next.content || prev?.content || sent.content,
    }));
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
      void fetchFormat().then(() => setPreviewRevision((value) => value + 1));
      if (draft.getSnapshot()?.state !== "saved") setLumeChanged(true);
      else void load(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [revision, draft, fetchFormat, load]);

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
    if (!await save(true)) throw new Error("Salve o documento antes de pedir à Justisia.");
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

  async function updateBranding(patch: { includeOfficeHeader?: boolean; includeOfficeTemplate?: boolean }) {
    if (brandingBusy) return;
    setBrandingBusy(true);
    setExportError("");
    try {
      const read = draft.captureRevision();
      const response = await request(`${api}/format`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(patch),
      });
      if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível atualizar as opções de cabeçalho."));
      const body = await response.json() as FormatInfo;
      if (!draft.isValid(read)) return;
      applyFormat(body);
      setPreviewRevision((value) => value + 1);
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : "Não foi possível atualizar as opções de cabeçalho.");
    } finally {
      setBrandingBusy(false);
    }
  }

  // "Pedir assinatura": the version on screen is saved as a version of its own, and the new envelope
  // starts on it, under the case's client (or one the person picks when there is no case or client).
  const askSignature = useAskSignature();
  const [asking, setAsking] = useState(false);
  async function requestSignature() {
    if (shared || !artifact || asking) return;
    setAsking(true);
    setExportError("");
    try {
      const read = draft.captureRevision();
      if (!await save(true) || !draft.isValid(read)) return;
      const saved = draft.getSnapshot();
      const version = saved?.version ?? artifact.version;
      const name = saved?.title.trim() || artifact.title;
      await askSignature.start({ caseId: artifactCase?.caseId ?? null, subject: `${name}, versão ${version}`, anyClient: true,
        params: { sig: artifact.id, versao: String(version), nome: name } });
    } catch (cause) { setExportError(cause instanceof Error ? cause.message : "Não foi possível preparar o pedido de assinatura."); }
    finally { setAsking(false); }
  }

  async function download(format: "pdf" | "docx") {
    if (exporting || !artifact) return;
    setExporting(format);
    setExportError("");
    try {
      const read = draft.captureRevision();
      if (!await save(true)) return;
      const params = new URLSearchParams({
        format,
        version: String(draft.getSnapshot()?.version ?? artifact.version),
        officeHeader: String(includeOfficeHeader),
      });
      if (!shared) params.set("officeTemplate", String(includeOfficeTemplate));
      const response = await request(`${api}/export?${params.toString()}`, { cache: "no-store" });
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
  const anchors = useMemo(() => comments.open.flatMap(item => {
    if (!item.quote) return [];
    const tone = item.citationStatus ? citationTone[item.citationStatus] : null;
    return [{ key: item.key, quote: item.quote, tone: tone === 'warning' || tone === 'danger' ? tone : undefined }];
  }), [comments.open]);
  const stored = useCheckedCitations(shared || !artifact ? null : api, artifact?.version ?? 0, citationRun);
  const checkedCitations = useMemo(() => stored?.review?.artifactVersion === artifact?.version ? stored?.review?.items.filter(item => item.status === 'verified').map(item => item.text) ?? [] : [], [stored, artifact?.version]);
  const desktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches, () => true);
  // A comment chosen in the list shows its text; one chosen in the text shows its card.
  const showComment = useCallback((key: string, from: 'list' | 'text') => {
    setActiveComment(key);
    // A phone reaches the comments from Ver as well, and the text it marks is in Editar.
    if (from === 'list') { setTab('edit'); setCommentsOpen(false); requestAnimationFrame(() => editorRef.current?.revealComment(key)); }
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
          <Button asChild variant="outline" className="mt-4"><Link href="/app/agents">Voltar à conversa</Link></Button>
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
    citations={shared ? null : <CheckedCitations stored={stored} version={artifact.version} />} />;
  const status = saveState === "saving" ? "Salvando…" : saveState === "dirty" ? "Alterações não salvas" : saveState === "conflict" ? "Conflito de versão"
    : saveState === "error" ? "Não salvo" : "Salvo";
  const caseHref = artifactCase ? `/app/vault/cases/${encodeURIComponent(artifactCase.caseId)}` : null;
  // Beside the conversation (`panel`), or widened from there (`maximized`), the document closes back to
  // the conversation. Opened as a page from the Drive or a case, it shows its trail and closes back there.
  const layout = workspace.canvasLayout;
  const fromConversation = layout === "panel" || layout === "maximized";
  const back = shared ? { href: `/app/vault/cases/${encodeURIComponent(resource.caseId)}?section=pages`, label: "Voltar ao caso" }
    : caseHref ? { href: `${caseHref}?section=artifacts`, label: "Voltar ao caso" }
    : artifact.conversationId ? { href: `/app/agents?conversationId=${encodeURIComponent(artifact.conversationId)}`, label: "Voltar à conversa" }
    : { href: "/app/vault", label: "Voltar ao Cofre" };
  const backHref = back.href;
  // The draft goes first, so neither the navigation's save nor the editor's last flush can save
  // a document that no longer exists; then the canvas leaves it and closes its place.
  const handleDeleted = () => {
    setConfirmingDelete(false);
    setPhase("loading");
    invalidateDraft(key);
    if (fromConversation) { void workspace.closeCanvas(); return; }
    void workspace.navigate(backHref).then((moved) => {
      if (moved) workspace.controller.dispatch({ type: 'close', key });
      else setPhase("missing");
    });
  };
  const close = () => { if (fromConversation) void workspace.closeCanvas(); else void workspace.navigate(backHref); };
  const closeLabel = fromConversation ? "Fechar documento" : back.label;

  // Copies what is on screen as text, in the editor's Markdown, so it pastes as written.
  async function copyText() {
    try {
      await navigator.clipboard.writeText(draft.getSnapshot()?.content ?? artifact?.content ?? "");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { setExportError("Não foi possível copiar o texto. Selecione-o no editor e copie."); }
  }
  const openFollowUp = (what: "publish" | "drive" | "versions") => { followUp.current = true; setNotice(""); setOpened(what); };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex min-h-14 shrink-0 items-center gap-1.5 border-b px-2 md:min-h-12 md:px-3">
        {/* On a phone the document fills the screen; its way back leads to the conversation or the page it came from. */}
        <Button type="button" variant="ghost" size="icon-lg" aria-label={fromConversation ? "Voltar à conversa" : back.label} className="md:hidden" onClick={close}><ArrowLeftIcon /></Button>
        <div role="tablist" aria-label="Modo do documento" className="hidden shrink-0 items-center rounded-full bg-muted p-0.5 sm:flex">
          {([["page", "Ver", "Mostra o documento como fica nas páginas da exportação."], ["edit", "Editar", "Escreva e formate o texto. Os comentários ficam ao lado."]] as const).map(([value, label, hint]) => (
            <Hint key={value} label={hint} side="bottom" align="start">
              <button type="button" role="tab" aria-selected={tab === value} aria-controls={`document-${value}`} id={`document-tab-${value}`}
                onClick={() => void openTab(value)}
                className={cn("h-7 rounded-full px-3 text-[13px] outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring",
                  tab === value ? "bg-background font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}>
                {label}
              </button>
            </Hint>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col px-1.5">
          <label className="min-w-0">
            <span className="sr-only">Título do documento</span>
            <input ref={titleRef} value={title} onChange={(event) => changeTitle(event.target.value)} maxLength={200} placeholder={shared ? "Título da nota" : "Título do documento"}
              className="w-full truncate bg-transparent text-[15px] leading-tight font-medium outline-none placeholder:text-subtle-foreground focus-visible:underline focus-visible:decoration-brand focus-visible:underline-offset-4" />
          </label>
          <span className={cn("truncate text-[12.5px]", exporting || saveState === "saving" ? "text-muted-foreground" : saveState === "conflict" || saveState === "error" ? "font-medium text-destructive" : saveState === "dirty" ? "font-medium text-warning-ink" : "font-medium text-success-ink")} aria-live="polite">
            {exporting ? `Exportando ${exporting.toUpperCase()}…` : status}
          </span>
        </div>
        <Versions open={opened === "versions"} onOpenChange={(next) => setOpened(next ? "versions" : null)} api={api} request={request} current={artifact.version} beforeRestore={async () => {
          const read = draft.captureRevision();
          return await save(true) && draft.isValid(read) ? { version: draft.getSnapshot()?.version ?? artifact.version, read } : null;
        }} onRestored={(read) => void load(true, read)}>
          {/* Copiar, and beside it the caret with the rest of what can be done with the document. */}
          <div className="flex shrink-0 items-center rounded-full sm:border sm:border-input">
            <Hint label="Copia o texto do documento, em Markdown." side="bottom">
              <Button type="button" variant="ghost" size="sm" className="rounded-r-none rounded-l-full pl-3 max-sm:hidden md:min-h-8" onClick={() => void copyText()}>
                {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}<span>{copied ? "Copiado" : "Copiar"}</span>
              </Button>
            </Hint>
            <span aria-hidden="true" className="h-4 w-px bg-input max-sm:hidden" />
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button ref={menuTriggerRef} type="button" variant="ghost" size="icon-sm" className="rounded-l-none rounded-r-full max-sm:size-11 max-sm:rounded-full md:w-8" aria-label="Mais ações do documento" disabled={exporting !== null}>
                  {exporting ? <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <CaretDownIcon aria-hidden="true" />}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} className="w-60"
                onCloseAutoFocus={(event) => { if (followUp.current) { event.preventDefault(); followUp.current = false; } }}>
                <DropdownMenuItem className="sm:hidden" onSelect={() => void copyText()}><CopyIcon aria-hidden="true" />Copiar texto</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void download("pdf")}><FilePdfIcon aria-hidden="true" />Exportar PDF</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void download("docx")}><FileDocIcon aria-hidden="true" />Exportar DOCX</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem checked={includeOfficeHeader} disabled={brandingBusy}
                  onCheckedChange={(checked) => void updateBranding({ includeOfficeHeader: Boolean(checked) })}>
                  Nome do escritório no PDF
                </DropdownMenuCheckboxItem>
                {!shared && configuredTemplateName && (
                  <DropdownMenuCheckboxItem checked={includeOfficeTemplate} disabled={brandingBusy}
                    onCheckedChange={(checked) => void updateBranding({ includeOfficeTemplate: Boolean(checked) })}>
                    Usar timbrado ({configuredTemplateName})
                  </DropdownMenuCheckboxItem>
                )}
                <DropdownMenuSeparator />
                {!shared && <DropdownMenuItem onSelect={() => openFollowUp("publish")}><ShareNetworkIcon aria-hidden="true" />Liberar para o caso</DropdownMenuItem>}
                {!shared && <DropdownMenuItem disabled={asking || artifact.drafting === "running" || !(draftState?.content ?? artifact.content).trim()} onSelect={() => { followUp.current = true; void requestSignature(); }}>
                  <PencilLineIcon aria-hidden="true" />Pedir assinatura
                </DropdownMenuItem>}
                {!shared && artifact.conversationId && <DropdownMenuItem onSelect={() => openFollowUp("drive")}><HardDriveIcon aria-hidden="true" />Salvar cópia no Cofre</DropdownMenuItem>}
                <DropdownMenuItem onSelect={() => openFollowUp("versions")}><ClockCounterClockwiseIcon aria-hidden="true" />Versões</DropdownMenuItem>
                {!shared && <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => { followUp.current = true; setConfirmingDelete(true); }}><TrashIcon aria-hidden="true" />Excluir</DropdownMenuItem>
                </>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </Versions>
        <span className="hidden md:contents">
          {layout === "panel" ? (
            <Hint label="O documento ocupa toda a área e a conversa se recolhe." side="bottom">
              <Button type="button" variant="ghost" size="icon" aria-label="Ampliar documento" onClick={() => workspace.maximizeCanvas(true)}><ArrowsOutIcon /></Button>
            </Hint>
          ) : layout === "maximized" ? (
            <Hint label="Devolve a conversa ao lado do documento." side="bottom">
              <Button type="button" variant="ghost" size="icon" aria-label="Restaurar painel" onClick={() => workspace.maximizeCanvas(false)}><ArrowsInIcon /></Button>
            </Hint>
          ) : (
            <Hint label="Abre a conversa com a Justisia ao lado do documento." side="bottom">
              <Button type="button" variant="ghost" size="icon" aria-label="Mostrar a conversa ao lado" onClick={() => workspace.maximizeCanvas(false)}><ChatCircleIcon /></Button>
            </Hint>
          )}
          <Hint label={fromConversation ? "Salva e fecha o documento. A conversa volta ao centro." : back.label} side="bottom" align="end">
            <Button type="button" variant="ghost" size="icon" aria-label={closeLabel} onClick={close}><XIcon /></Button>
          </Hint>
        </span>
      </header>
      {!shared && askSignature.dialog}
      {!shared && <DeleteArtifactDialog artifactId={artifact.id} version={artifact.version} open={confirmingDelete}
        onOpenChange={setConfirmingDelete} onDeleted={handleDeleted} returnFocusTo={menuTriggerRef} />}
      {!shared && <PublishDocument artifactId={artifact.id} beforePublish={() => save(true)} showTrigger={false}
        open={opened === "publish"} onOpenChange={(next) => { setOpened(next ? "publish" : null); if (!next) requestAnimationFrame(() => menuTriggerRef.current?.focus()); }} />}
      {!shared && artifact.conversationId && (
        <Dialog open={opened === "drive"} onOpenChange={(next) => { setOpened(next ? "drive" : null); if (!next) requestAnimationFrame(() => menuTriggerRef.current?.focus()); }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Salvar cópia no Cofre</DialogTitle>
              <DialogDescription>Uma cópia em PDF ou DOCX vai para a pasta escolhida. Este documento continua particular.</DialogDescription>
            </DialogHeader>
            <SaveForm conversationId={artifact.conversationId} source={{ kind: "document", id: artifact.id, version: artifact.version }}
              initialIncludeOfficeHeader={includeOfficeHeader} initialIncludeOfficeTemplate={includeOfficeTemplate}
              configuredTemplateName={configuredTemplateName}
              onCancel={() => setOpened(null)}
              onSaved={(copy) => { setOpened(null); setNotice(`${copy.name} foi salvo em ${copy.place}.`); requestAnimationFrame(() => menuTriggerRef.current?.focus()); }} />
          </DialogContent>
        </Dialog>
      )}
      {layout === "page" && !shared && artifactCase && caseHref && (
        <nav aria-label="Trilha" className="flex flex-wrap items-center gap-1 border-b px-4 py-2 text-[13px] text-muted-foreground">
          <Link href="/app/vault" className="rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Cofre</Link>
          <CaretRightIcon className="size-3.5" aria-hidden="true" />
          <Link href={caseHref} className="max-w-56 truncate rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{artifactCase.caseName}</Link>
        </nav>
      )}
      {notice && <p role="status" className="border-b px-4 py-2 text-[13px] text-muted-foreground">{notice}</p>}
      {exportError && <p role="alert" className="border-b px-4 py-3 text-sm text-destructive">{exportError}</p>}

      <div className="flex min-h-[42px] shrink-0 items-center gap-2.5 border-b px-4 text-[13px] text-muted-foreground max-sm:min-h-[52px]">
        {/* Below `sm` the header has no room for Ver/Editar; they sit on this line. */}
        <div role="tablist" aria-label="Modo do documento" className="flex shrink-0 items-center rounded-full bg-muted p-0.5 sm:hidden">
          {([["page", "Ver"], ["edit", "Editar"]] as const).map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={tab === value} aria-controls={`document-${value}`}
              onClick={() => void openTab(value)}
              className={cn("h-9 rounded-full px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring", tab === value ? "bg-background font-medium text-foreground shadow-xs" : "text-muted-foreground")}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-2 max-sm:invisible">
          <span className="truncate">{shared ? "Compartilhado com quem tem acesso à pasta e às fontes utilizadas." : "Só você vê."}</span>
          {!shared && templateName && includeOfficeTemplate ? (
            <Hint label="Clique para omitir o timbrado do escritório neste documento." side="bottom">
              <button type="button" disabled={brandingBusy}
                onClick={() => void updateBranding({ includeOfficeTemplate: false, includeOfficeHeader: false })}
                className="shrink-0 truncate rounded-full underline decoration-border-strong underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                Timbrado: {templateName}
              </button>
            </Hint>
          ) : (
            <Hint label={includeOfficeHeader ? "Clique para remover o nome do escritório do cabeçalho do PDF." : "Clique para incluir o nome do escritório no cabeçalho do PDF."} side="bottom">
              <button type="button" aria-pressed={includeOfficeHeader} disabled={brandingBusy}
                onClick={() => void updateBranding({ includeOfficeHeader: !includeOfficeHeader })}
                className={cn("shrink-0 truncate rounded-full underline decoration-border-strong underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", includeOfficeHeader ? "font-medium text-foreground" : "text-muted-foreground")}>
                {includeOfficeHeader ? `Cabeçalho: ${officeName || "Com escritório"}` : "Sem nome do escritório"}
              </button>
            </Hint>
          )}
        </div>
        {!shared && <button type="button" onClick={() => openFollowUp("publish")} className="inline-flex min-h-8 shrink-0 items-center rounded-full font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring max-sm:hidden">Liberar para o caso</button>}
        {!shared && (tab === "edit" || !desktop) && (
          <Hint label={!desktop ? "Abre os comentários do documento." : commentsShown ? "Recolhe a coluna de comentários para ampliar o texto." : "Mostra a coluna de comentários ao lado do texto."} side="bottom" align="end">
            <Button type="button" variant="ghost" size={desktop && commentsShown ? "icon-sm" : "sm"} aria-label={desktop && commentsShown ? "Recolher comentários" : undefined} className="shrink-0 font-medium text-foreground md:min-h-8" onClick={toggleComments}
              {...(desktop ? { "aria-expanded": commentsShown, "aria-controls": "document-comments" } : { "aria-haspopup": "dialog" as const, "aria-expanded": commentsOpen })}>
              {desktop && <SidebarSimpleIcon className="-scale-x-100" aria-hidden="true" />}
              {!(desktop && commentsShown) && <>Comentários{commentCount > 0 && ` (${commentCount})`}</>}
            </Button>
          </Hint>
        )}
      </div>

      {asked && !lumeChanged && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-[13px] text-brand-ink" role="status">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-brand" />
          <span className="min-w-0 flex-1">Pedido enviado à Justisia. A resposta segue no painel, e o que ela mudar aparece aqui.</span>
        </div>
      )}
      {(lumeChanged || saveState === 'conflict') && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-[13px] text-brand-ink" role="status">
          <WarningCircleIcon aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">{lumeChanged ? 'A Justisia alterou este documento enquanto você editava.' : 'Este documento mudou em outro lugar. Suas alterações estão salvas.'}</span>
          <Button size="sm" variant="outline" className="md:min-h-8" onClick={() => void load(true)}>{lumeChanged ? 'Ver versão da Justisia' : 'Ver versão salva'}</Button>
          <Button size="sm" variant="ghost" className="md:min-h-8" onClick={() => void keepMine()}>Manter a minha</Button>
        </div>
      )}
      {(error || draftState?.error) && (
        <p className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-sm text-destructive" role="alert">
          <WarningCircleIcon className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1">{draftState?.error || error}</span>
          {saveState === "error" && <Button size="sm" variant="outline" className="md:min-h-8" onClick={() => void save(true)}>Tentar salvar novamente</Button>}
        </p>
      )}

      {artifact.drafting === "failed" && artifact.draftingError && (
        <p className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-sm text-destructive" role="alert">
          <WarningCircleIcon className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1">{artifact.draftingError}</span>
        </p>
      )}
      {drafting && (
        <div className="grid flex-1 place-items-center px-6 text-center" role="status" aria-live="polite">
          <div className="flex max-w-sm flex-col items-center gap-2">
            <CircleNotchIcon className="size-5 animate-spin text-brand-ink motion-reduce:animate-none" aria-hidden="true" />
            <p className="text-[15px] text-foreground">A Justisia está redigindo este documento.</p>
            <p className="text-sm text-muted-foreground">O texto aparece aqui quando ficar pronto, em alguns minutos. Você pode continuar a conversa enquanto isso.</p>
          </div>
        </div>
      )}
      <div id="document-edit" role="tabpanel" aria-labelledby="document-tab-edit" hidden={drafting || tab !== "edit"} className="flex min-h-0 flex-1 flex-col data-[hidden]:hidden" data-hidden={drafting || tab !== "edit" || undefined}>
        <RichEditor key={editorKey} ref={editorRef} initialMarkdown={editorSeed} onChange={changeContent} onSave={() => void save(true)}
          style={typographyStyle(typography)} label="Texto do documento" onAsk={ask} highlightAgainst={highlightAgainst}
          before={includeOfficeHeader && !(!shared && templateName && includeOfficeTemplate) && officeName ? (
            <div aria-label="Prévia do cabeçalho do PDF" className="border-b border-border pb-2 text-[12px] tracking-[0.01em] text-muted-foreground">
              {officeName}
            </div>
          ) : undefined}
          onComment={shared ? undefined : ({ quote, body }) => comments.add(quote, body)}
          comments={shared ? undefined : anchors} checkedCitations={shared ? undefined : checkedCitations} activeComment={activeComment} onCommentClick={(key) => showComment(key, 'text')}
          aside={!shared && desktop ? <aside id="document-comments" aria-label="Comentários do documento" hidden={!commentsShown} className={cn("flex w-[340px] shrink-0 flex-col border-l", !commentsShown && "hidden")}>{commentPanel}</aside> : undefined} />
      </div>
      {!shared && !desktop && (
        <Sheet open={commentsOpen} onOpenChange={setCommentsOpen}>
          <SheetContent side="bottom" className="flex max-h-[min(88dvh,900px)] flex-col gap-0 p-0">
            <SheetTitle className="px-4 pt-4 pr-14 font-heading text-[20px] font-normal">Comentários</SheetTitle>
            {commentPanel}
          </SheetContent>
        </Sheet>
      )}
      {tab === "page" && !drafting && (
        <div id="document-page" role="tabpanel" aria-labelledby="document-tab-page" className="flex min-h-0 flex-1 flex-col">
          <PagePreview api={api} version={artifact.version} hasWordTemplate={Boolean(!shared && templateName && includeOfficeTemplate)}
            includeOfficeHeader={includeOfficeHeader} includeOfficeTemplate={includeOfficeTemplate}
            previewRevision={previewRevision} request={request} />
        </div>
      )}
    </div>
  );
}

/** The document's versions, opened from the Copiar menu and anchored to it (`children`). */
function Versions({ open, onOpenChange, api, current, request, beforeRestore, onRestored, children }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  api: string; current: number; request: (url: string, init?: RequestInit) => Promise<Response>;
  beforeRestore: () => Promise<{ version: number; read: DocumentDraftRevision } | null>;
  onRestored: (read: DocumentDraftRevision) => void;
  children: React.ReactNode;
}) {
  const setOpen = onOpenChange;
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");

  // Each opening lists the versions again.
  const [shown, setShown] = useState(open);
  if (open !== shown) { setShown(open); if (open) { setVersions(null); setError(""); } }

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
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>{children}</PopoverAnchor>
      <PopoverContent align="end" className="w-80 p-0" aria-label="Versões do documento">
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
