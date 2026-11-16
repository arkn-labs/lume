"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowSquareOutIcon, CircleNotchIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type PreviewFormat = "pdf" | "docx";

/**
 * Renders the document exactly as it will be exported: real PDFcn/PDF pages in an iframe when
 * exporting PDF, or docx-preview pages when inspecting the Word output (including any .docx
 * letterhead). Read-only by design; editing happens in Editar.
 */
export function PagePreview({
  api,
  version,
  hasWordTemplate = false,
  includeOfficeHeader = false,
  includeOfficeTemplate = true,
  previewRevision = 0,
  request = fetch,
}: {
  api: string;
  version: number;
  hasWordTemplate?: boolean;
  includeOfficeHeader?: boolean;
  includeOfficeTemplate?: boolean;
  previewRevision?: number;
  request?: (url: string, init?: RequestInit) => Promise<Response>;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const [preferredMode, setPreferredMode] = useState<PreviewFormat | null>(null);
  const [forcePdfcn, setForcePdfcn] = useState(false);
  const mode: PreviewFormat = preferredMode ?? (hasWordTemplate ? "docx" : "pdf");
  const isArtifact = api.startsWith("/api/artifacts/");
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | null = null;
    async function render() {
      setState("loading");
      setErrorDetail("");
      setPdfUrl(null);
      try {
        if (mode === "pdf") {
          const params = new URLSearchParams({
            format: "pdf",
            version: String(version),
            officeHeader: String(includeOfficeHeader),
          });
          if (isArtifact) {
            params.set("officeTemplate", String(includeOfficeTemplate));
            if (!hasWordTemplate || forcePdfcn) params.set("engine", "pdfcn");
          }
          const response = await request(`${api}/export?${params.toString()}`, { signal: controller.signal, cache: "no-store" });
          if (!response.ok) {
            const body = (await response.json().catch(() => null)) as { error?: string } | null;
            throw new Error(body?.error ?? "Não foi possível gerar a pré-visualização em PDF.");
          }
          const blob = await response.blob();
          if (controller.signal.aborted) return;
          objectUrl = URL.createObjectURL(blob);
          setPdfUrl(objectUrl);
          setState("ready");
          return;
        }
        const params = new URLSearchParams({ format: "docx", version: String(version) });
        if (isArtifact) params.set("officeTemplate", String(includeOfficeTemplate));
        const response = await request(`${api}/export?${params.toString()}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Não foi possível montar a pré-visualização em DOCX.");
        const blob = await response.blob();
        const { renderAsync } = await import("docx-preview");
        const target = pagesRef.current;
        if (!target || controller.signal.aborted) return;
        target.replaceChildren();
        await renderAsync(blob, target, target, {
          inWrapper: true, breakPages: true, renderHeaders: true, renderFooters: true,
          renderFootnotes: false, renderEndnotes: false, renderComments: false, useBase64URL: true,
          className: "docx",
        });
        fit();
        if (!controller.signal.aborted) setState("ready");
      } catch (cause) {
        if (controller.signal.aborted) return;
        setErrorDetail(cause instanceof Error ? cause.message : "");
        setState("error");
      }
    }
    void render();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, version, mode, hasWordTemplate, includeOfficeHeader, includeOfficeTemplate, previewRevision, forcePdfcn, isArtifact, request]);

  // Pages keep their real size and are scaled down to the panel, so line breaks match Word.
  function fit() {
    const frame = frameRef.current, pages = pagesRef.current;
    const page = pages?.querySelector<HTMLElement>("section.docx");
    if (!frame || !pages || !page) return;
    pages.style.zoom = "1"; // measure the page at its real size
    const available = frame.clientWidth - 32;
    const scale = Math.min(1, available / page.offsetWidth);
    pages.style.zoom = String(scale);
  }
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || mode !== "docx") return;
    const observer = new ResizeObserver(() => fit());
    observer.observe(frame);
    return () => observer.disconnect();
  }, [mode]);

  const brandingSummary = hasWordTemplate && (!forcePdfcn || mode === "docx")
    ? "Com timbrado"
    : includeOfficeHeader
      ? "Com nome do escritório"
      : "Sem nome do escritório";

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-muted">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-4 py-1.5 text-[12.5px] text-muted-foreground">
        <div role="group" aria-label="Formato da pré-visualização" className="flex items-center rounded-full bg-muted p-0.5">
          {(["pdf", "docx"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => { setForcePdfcn(false); setPreferredMode(value); }}
              className={cn(
                "h-7 rounded-full px-3 text-[12.5px] uppercase outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring max-sm:h-8",
                mode === value ? "bg-background font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {value}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span>{brandingSummary}</span>
          {mode === "pdf" && pdfUrl && (
            <a
              href={pdfUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Abrir PDF<ArrowSquareOutIcon className="size-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      {mode === "pdf" ? (
        <div className="relative flex min-h-0 flex-1 flex-col">
          {state === "loading" && (
            <p role="status" className="absolute inset-x-0 top-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Montando o PDF…
            </p>
          )}
          {state === "error" && (
            <div role="alert" className="flex flex-col items-center gap-3 px-6 py-10 text-center text-sm">
              <p className="text-destructive">{errorDetail || "Não foi possível montar a pré-visualização em PDF."}</p>
              {hasWordTemplate && !forcePdfcn && (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setForcePdfcn(true)}>Ver com layout PDF (Signum)</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setPreferredMode("docx")}>Voltar para DOCX</Button>
                </div>
              )}
            </div>
          )}
          {state === "ready" && pdfUrl && (
            <iframe src={pdfUrl} title="Pré-visualização em PDF" className="min-h-0 w-full flex-1 border-0 bg-white" />
          )}
        </div>
      ) : (
        <div ref={frameRef} className="document-pages relative min-h-0 font-serif flex-1 overflow-auto bg-muted px-4 py-6">
          {state === "loading" && <p role="status" className="absolute inset-x-0 top-6 flex items-center justify-center gap-2 text-sm text-muted-foreground"><CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Montando as páginas…</p>}
          {state === "error" && <p role="alert" className="py-10 text-center text-sm text-destructive">Não foi possível montar a pré-visualização. Exporte o DOCX para conferir.</p>}
          <div ref={pagesRef} aria-label="Pré-visualização das páginas" className={state === "ready" ? "" : "invisible"} />
        </div>
      )}
    </div>
  );
}
