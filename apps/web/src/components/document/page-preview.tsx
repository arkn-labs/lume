"use client";

import { useEffect, useState } from "react";
import { ArrowSquareOutIcon, CircleNotchIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type PreviewFormat = "pdf" | "docx";

const DOCX_PREVIEW_POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:";

export function buildDocxPreviewDocument(bodyHtml: string, styleHtml = ""): string {
  return `<!doctype html><html><head><meta charset="utf-8">`
    + `<meta http-equiv="Content-Security-Policy" content="${DOCX_PREVIEW_POLICY}">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1">`
    + `${styleHtml}`
    + `<style>`
    + `html,body{margin:0;padding:0;background:transparent}`
    + `body{padding:24px 16px;box-sizing:border-box;font-family:Georgia,serif}`
    + `.docx-wrapper{background:transparent!important;padding:0!important;display:flex;flex-direction:column;align-items:center;gap:16px}`
    + `.docx-wrapper>section.docx{box-shadow:0 2px 12px rgba(0,0,0,.12);margin:0!important;max-width:100%;box-sizing:border-box}`
    + `</style></head><body>${bodyHtml}</body></html>`;
}

/**
 * Renders the document exactly as it will be exported: real PDFcn/PDF pages in an iframe when
 * exporting PDF, or docx-preview pages in a sandboxed iframe when inspecting the Word output
 * (including any .docx letterhead). Read-only by design; editing happens in Editar.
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
  const [preferredMode, setPreferredMode] = useState<PreviewFormat | null>(null);
  const [forcePdfcn, setForcePdfcn] = useState(false);
  const mode: PreviewFormat = preferredMode ?? (hasWordTemplate ? "docx" : "pdf");
  const isArtifact = api.startsWith("/api/artifacts/");
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [docxHtml, setDocxHtml] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | null = null;
    async function render() {
      setState("loading");
      setErrorDetail("");
      setPdfUrl(null);
      setDocxHtml(null);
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
        if (controller.signal.aborted) return;
        const inertDoc = document.implementation.createHTMLDocument("");
        const bodyContainer = inertDoc.createElement("div");
        const styleContainer = inertDoc.createElement("div");
        await renderAsync(blob, bodyContainer, styleContainer, {
          inWrapper: true, breakPages: true, renderHeaders: true, renderFooters: true,
          renderAltChunks: false, renderFootnotes: false, renderEndnotes: false, renderComments: false,
          useBase64URL: true, className: "docx",
        });
        if (controller.signal.aborted) return;
        setDocxHtml(buildDocxPreviewDocument(bodyContainer.innerHTML, styleContainer.innerHTML));
        setState("ready");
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
                  <Button type="button" size="sm" variant="outline" onClick={() => setForcePdfcn(true)}>Ver com layout PDF (Justisia)</Button>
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
        <div className="relative flex min-h-0 flex-1 flex-col bg-muted">
          {state === "loading" && <p role="status" className="absolute inset-x-0 top-6 flex items-center justify-center gap-2 text-sm text-muted-foreground"><CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Montando as páginas…</p>}
          {state === "error" && <p role="alert" className="py-10 text-center text-sm text-destructive">Não foi possível montar a pré-visualização. Exporte o DOCX para conferir.</p>}
          {state === "ready" && docxHtml && (
            <iframe
              sandbox=""
              srcDoc={docxHtml}
              title="Pré-visualização das páginas"
              referrerPolicy="no-referrer"
              className="min-h-0 w-full flex-1 border-0 bg-muted"
            />
          )}
        </div>
      )}
    </div>
  );
}
