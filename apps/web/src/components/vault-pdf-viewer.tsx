'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  ArrowSquareOutIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CircleNotchIcon,
  DownloadSimpleIcon,
  FilePdfIcon,
  FileTextIcon,
  MinusCircleIcon,
  PlusIcon,
} from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Hint } from '@/components/ui/tooltip';
import { loadPdfjs } from '@/components/sign/pdfjs';
import { cn } from '@/lib/utils';

type ViewerState =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'pages'; doc: PDFDocumentProxy; blob: string }
  | { state: 'frame'; blob: string };

const ZOOM_STEPS = [0.75, 1, 1.25, 1.5, 2] as const;

type VaultPdfViewerProps = {
  documentId: string;
  title: string;
  status: string;
  errorMessage?: string | null;
  extractedText?: ReactNode;
};

/**
 * Native PDF reader for Vault / Library files. Renders crisp HiDPI pages lazily via pdf.js
 * (reusing the bundled `/pdf.worker.min.mjs`) with zoom, page navigation, and an automatic
 * browser-iframe fallback, keeping extracted text available as an optional secondary tab.
 */
export function VaultPdfViewer({
  documentId,
  title,
  status,
  errorMessage,
  extractedText,
}: VaultPdfViewerProps) {
  const [tab, setTab] = useState<'pdf' | 'text'>('pdf');
  const [viewer, setViewer] = useState<ViewerState>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [containerWidth, setContainerWidth] = useState(0);
  const [zoomIndex, setZoomIndex] = useState(1); // 100% (fit to column width)
  const [currentPage, setCurrentPage] = useState(1);

  const stageRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const downloadUrl = `/api/vault/documents/${encodeURIComponent(documentId)}/download`;
  const inlineUrl = `${downloadUrl}?inline=1`;
  const zoom = ZOOM_STEPS[zoomIndex] ?? 1;

  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const measure = () => {
      const next = Math.floor(element.clientWidth / 8) * 8;
      if (next > 0) setContainerWidth(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [tab]);

  useEffect(() => {
    const controller = new AbortController();
    let task: PDFDocumentLoadingTask | null = null;
    let blob: string | null = null;

    void (async () => {
      const response = await fetch(inlineUrl, {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error || 'Não foi possível abrir o PDF.');
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (controller.signal.aborted) return;

      blob = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      try {
        const pdfjs = await loadPdfjs();
        // pdf.js transfers the buffer to its worker; the Blob above keeps its own copy for fallback.
        task = pdfjs.getDocument({ data: bytes });
        const doc = await task.promise;
        if (controller.signal.aborted) return;
        setCurrentPage(1);
        setViewer({ state: 'pages', doc, blob });
      } catch {
        if (!controller.signal.aborted) setViewer({ state: 'frame', blob });
      }
    })().catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      const message =
        cause instanceof Error && !(cause instanceof TypeError)
          ? cause.message
          : 'Não foi possível carregar o PDF. Tente novamente ou baixe o arquivo original.';
      setViewer({ state: 'error', message });
    });

    return () => {
      controller.abort();
      void task?.destroy();
      if (blob) URL.revokeObjectURL(blob);
    };
  }, [inlineUrl, attempt]);

  const registerPage = useCallback((pageNum: number, node: HTMLDivElement | null) => {
    if (node) pageRefs.current.set(pageNum, node);
    else pageRefs.current.delete(pageNum);
  }, []);

  const totalPages = viewer.state === 'pages' ? viewer.doc.numPages : 0;

  useEffect(() => {
    if (tab !== 'pdf' || totalPages <= 1) return;
    const observer = new IntersectionObserver(
      (entries) => {
        let bestPage = 0;
        let bestRatio = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const num = Number((entry.target as HTMLElement).dataset.pageNumber);
          if (num && entry.intersectionRatio >= bestRatio) {
            bestRatio = entry.intersectionRatio;
            bestPage = num;
          }
        }
        if (bestPage > 0) setCurrentPage(bestPage);
      },
      { threshold: [0.2, 0.5, 0.8] },
    );
    for (const node of pageRefs.current.values()) observer.observe(node);
    return () => observer.disconnect();
  }, [tab, totalPages]);

  const jumpToPage = useCallback(
    (target: number) => {
      const clamped = Math.max(1, Math.min(totalPages, target));
      setCurrentPage(clamped);
      const node = pageRefs.current.get(clamped);
      node?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [totalPages],
  );

  // Reserve comfortable horizontal padding inside the reader desk; cap single-page base width for legibility.
  const horizontalPadding = containerWidth >= 640 ? 40 : 16;
  const baseWidth = Math.max(240, Math.min(containerWidth - horizontalPadding, 920));
  const pageWidth = Math.round(baseWidth * zoom);

  return (
    <section aria-label={`Visualização de ${title}`} className="flex min-w-0 flex-col gap-3">
      {/* Sticky reader toolbar */}
      <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card/95 px-3 py-2 shadow-(--shadow-sheet) backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-1.5">
          {extractedText && (
            <div role="tablist" aria-label="Modo de visualização" className="inline-flex items-center rounded-lg bg-muted p-0.5">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'pdf'}
                onClick={() => setTab('pdf')}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] font-medium transition-colors duration-150 ease-(--ease)',
                  tab === 'pdf'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <FilePdfIcon className="size-3.5" aria-hidden="true" />
                PDF
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'text'}
                onClick={() => setTab('text')}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] font-medium transition-colors duration-150 ease-(--ease)',
                  tab === 'text'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <FileTextIcon className="size-3.5" aria-hidden="true" />
                Texto extraído
              </button>
            </div>
          )}

          {tab === 'pdf' && totalPages > 0 && (
            <div className="flex items-center gap-0.5 pl-1">
              <Hint label="Página anterior" side="bottom">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Página anterior"
                  disabled={currentPage <= 1}
                  onClick={() => jumpToPage(currentPage - 1)}
                >
                  <CaretLeftIcon className="size-3.5" aria-hidden="true" />
                </Button>
              </Hint>
              <span className="px-1.5 text-[12.5px] tabular-nums text-muted-foreground">
                <strong className="font-medium text-foreground">{currentPage}</strong> / {totalPages}
              </span>
              <Hint label="Próxima página" side="bottom">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Próxima página"
                  disabled={currentPage >= totalPages}
                  onClick={() => jumpToPage(currentPage + 1)}
                >
                  <CaretRightIcon className="size-3.5" aria-hidden="true" />
                </Button>
              </Hint>
            </div>
          )}

          {status !== 'ready' && status !== 'failed' && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-0.5 text-[11.5px] font-medium text-brand-ink">
              <CircleNotchIcon className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Indexando para a Justisia
            </span>
          )}
          {status === 'failed' && (
            <span
              title={errorMessage ?? 'Falha na extração de texto'}
              className="inline-flex items-center rounded-full bg-destructive/10 px-2.5 py-0.5 text-[11.5px] font-medium text-destructive"
            >
              Texto não indexado
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {tab === 'pdf' && viewer.state === 'pages' && (
            <div className="mr-1 flex items-center gap-0.5 border-r border-border pr-2">
              <Hint label="Diminuir zoom" side="bottom">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Diminuir zoom"
                  disabled={zoomIndex <= 0}
                  onClick={() => setZoomIndex((index) => Math.max(0, index - 1))}
                >
                  <MinusCircleIcon className="size-4" aria-hidden="true" />
                </Button>
              </Hint>
              <Hint label="Ajustar à largura" side="bottom">
                <button
                  type="button"
                  onClick={() => setZoomIndex(1)}
                  className="min-w-[46px] rounded-[6px] px-1.5 py-1 text-center text-[12px] font-medium tabular-nums text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {Math.round(zoom * 100)}%
                </button>
              </Hint>
              <Hint label="Aumentar zoom" side="bottom">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Aumentar zoom"
                  disabled={zoomIndex >= ZOOM_STEPS.length - 1}
                  onClick={() => setZoomIndex((index) => Math.min(ZOOM_STEPS.length - 1, index + 1))}
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                </Button>
              </Hint>
            </div>
          )}

          <Hint label="Abrir PDF em nova aba" side="bottom">
            <Button asChild variant="ghost" size="sm" className="h-8 gap-1.5 px-2.5 text-[12.5px]">
              <a href={inlineUrl} target="_blank" rel="noopener noreferrer">
                <ArrowSquareOutIcon className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Nova aba</span>
              </a>
            </Button>
          </Hint>

          <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-[12.5px]">
            <a href={downloadUrl} download>
              <DownloadSimpleIcon className="size-3.5" aria-hidden="true" />
              <span>Baixar</span>
            </a>
          </Button>
        </div>
      </div>

      {tab === 'text' && extractedText ? (
        <div className="rounded-xl border border-border bg-card p-5 md:p-7">{extractedText}</div>
      ) : (
        <div
          ref={stageRef}
          aria-busy={viewer.state === 'loading'}
          className="min-w-0 overflow-x-auto rounded-2xl border border-border bg-pane/80 p-2 sm:p-5"
        >
          {viewer.state === 'loading' && (
            <div role="status" className="mx-auto grid max-w-[920px] gap-4">
              <div className="flex items-center justify-center gap-2 py-2 text-[13px] text-muted-foreground">
                <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Carregando PDF…
              </div>
              <div aria-hidden="true" className="aspect-[1/1.414] w-full rounded-md border border-border/60 bg-card/80" />
            </div>
          )}

          {viewer.state === 'error' && (
            <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-12 text-center">
              <p className="text-[14px] text-destructive">{viewer.message}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setViewer({ state: 'loading' });
                    setAttempt((value) => value + 1);
                  }}
                >
                  Tentar novamente
                </Button>
                <Button asChild size="sm">
                  <a href={downloadUrl} download>
                    Baixar original
                  </a>
                </Button>
              </div>
            </div>
          )}

          {viewer.state === 'frame' && (
            <iframe
              src={viewer.blob}
              title={title}
              className="h-[78dvh] w-full rounded-lg border-0 bg-white"
            />
          )}

          {viewer.state === 'pages' && (
            <div className="flex flex-col items-center gap-4">
              {Array.from({ length: viewer.doc.numPages }, (_, index) => (
                <PdfCanvasPage
                  key={index}
                  doc={viewer.doc}
                  number={index + 1}
                  total={viewer.doc.numPages}
                  width={pageWidth}
                  register={registerPage}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function PdfCanvasPage({
  doc,
  number,
  total,
  width,
  register,
}: {
  doc: PDFDocumentProxy;
  number: number;
  total: number;
  width: number;
  register: (pageNum: number, node: HTMLDivElement | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(1.414);
  const [near, setNear] = useState(number <= 3);
  const [accessibleText, setAccessibleText] = useState('');

  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      holderRef.current = node;
      register(number, node);
    },
    [number, register],
  );

  useEffect(() => {
    if (near || !holderRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: '1200px 0px' },
    );
    observer.observe(holderRef.current);
    return () => observer.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near || width <= 0) return;
    let task: RenderTask | null = null;
    let cancelled = false;
    void doc
      .getPage(number)
      .then(async (page) => {
        if (cancelled || !canvasRef.current) return;
        const natural = page.getViewport({ scale: 1 });
        setRatio(natural.height / natural.width);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const scale = (width / natural.width) * dpr;
        const viewport = page.getViewport({ scale });
        canvasRef.current.width = Math.floor(viewport.width);
        canvasRef.current.height = Math.floor(viewport.height);
        task = page.render({ canvas: canvasRef.current, viewport });
        await task.promise;
        if (!cancelled) {
          const content = await page.getTextContent();
          if (!cancelled) {
            setAccessibleText(
              content.items
                .map((item) => ('str' in item ? item.str : ''))
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim(),
            );
          }
        }
      })
      .catch(() => {
        /* A cancelled render rejects cleanly when width/zoom changes; the next pass redraws. */
      });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, number, width, near]);

  return (
    <div
      ref={setRef}
      data-page-number={number}
      className="relative shrink-0 overflow-hidden rounded-md border border-border/60 bg-white shadow-(--shadow-float)"
      style={{
        width: width > 0 ? width : '100%',
        aspectRatio: `1 / ${ratio}`,
      }}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="block size-full" />
      <div className="sr-only">
        <p>
          Página {number} de {total}.
        </p>
        {accessibleText && <p>{accessibleText}</p>}
      </div>
    </div>
  );
}
