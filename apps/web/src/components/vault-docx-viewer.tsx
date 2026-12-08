'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  CircleNotchIcon,
  DownloadSimpleIcon,
  FileDocIcon,
  FileTextIcon,
  MinusCircleIcon,
  PlusIcon,
} from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Hint } from '@/components/ui/tooltip';
import { buildDocxPreviewDocument } from '@/components/document/page-preview';
import { cn } from '@/lib/utils';

type ViewerState =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; bodyHtml: string; styleHtml: string };

const ZOOM_STEPS = [0.75, 1, 1.25, 1.5] as const;

type VaultDocxViewerProps = {
  documentId: string;
  title: string;
  status: string;
  errorMessage?: string | null;
  extractedText?: ReactNode;
};

/**
 * Native DOCX reader for Vault / Library files. Renders real paginated Word pages (headers,
 * footers, tables, formatting and embedded images) inside a sandboxed CSP-locked iframe via
 * `docx-preview`, keeping extracted text available as an optional secondary tab.
 */
export function VaultDocxViewer({
  documentId,
  title,
  status,
  errorMessage,
  extractedText,
}: VaultDocxViewerProps) {
  const [tab, setTab] = useState<'docx' | 'text'>('docx');
  const [viewer, setViewer] = useState<ViewerState>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [zoomIndex, setZoomIndex] = useState(1); // 100%

  const downloadUrl = `/api/vault/documents/${encodeURIComponent(documentId)}/download`;
  const previewUrl = `${downloadUrl}?inline=1`;
  const zoom = ZOOM_STEPS[zoomIndex] ?? 1;

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      const response = await fetch(previewUrl, {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error || 'Não foi possível abrir o documento Word.');
      }
      const blob = await response.blob();
      if (controller.signal.aborted) return;

      const { renderAsync } = await import('docx-preview');
      if (controller.signal.aborted) return;

      const inertDoc = document.implementation.createHTMLDocument('');
      const bodyContainer = inertDoc.createElement('div');
      const styleContainer = inertDoc.createElement('div');
      await renderAsync(blob, bodyContainer, styleContainer, {
        inWrapper: true,
        breakPages: true,
        renderHeaders: true,
        renderFooters: true,
        renderAltChunks: false,
        renderFootnotes: true,
        renderEndnotes: true,
        renderComments: false,
        useBase64URL: true,
        className: 'docx',
      });
      if (controller.signal.aborted) return;

      setViewer({
        state: 'ready',
        bodyHtml: bodyContainer.innerHTML,
        styleHtml: styleContainer.innerHTML,
      });
    })().catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      const message =
        cause instanceof Error && !(cause instanceof TypeError)
          ? cause.message
          : 'Não foi possível montar a visualização deste arquivo Word. Tente novamente ou baixe o original.';
      setViewer({ state: 'error', message });
    });

    return () => {
      controller.abort();
    };
  }, [previewUrl, attempt]);

  const srcDoc = useMemo(() => {
    if (viewer.state !== 'ready') return null;
    const zoomStyle =
      zoom === 1
        ? ''
        : `<style>.docx-wrapper{zoom:${zoom};transform-origin:top center;}</style>`;
    return buildDocxPreviewDocument(viewer.bodyHtml, `${viewer.styleHtml}${zoomStyle}`);
  }, [viewer, zoom]);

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
                aria-selected={tab === 'docx'}
                onClick={() => setTab('docx')}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-[12.5px] font-medium transition-colors duration-150 ease-(--ease)',
                  tab === 'docx'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <FileDocIcon className="size-3.5" aria-hidden="true" />
                Documento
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
          {tab === 'docx' && viewer.state === 'ready' && (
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
              <Hint label="Tamanho padrão" side="bottom">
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
          aria-busy={viewer.state === 'loading'}
          className="min-w-0 overflow-hidden rounded-2xl border border-border bg-pane/80"
        >
          {viewer.state === 'loading' && (
            <div role="status" className="mx-auto grid max-w-[820px] gap-4 p-4 sm:p-6">
              <div className="flex items-center justify-center gap-2 py-2 text-[13px] text-muted-foreground">
                <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Carregando documento Word…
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

          {viewer.state === 'ready' && srcDoc && (
            <iframe
              sandbox=""
              srcDoc={srcDoc}
              title={title}
              referrerPolicy="no-referrer"
              className="block h-[78dvh] w-full border-0 bg-transparent"
            />
          )}
        </div>
      )}
    </section>
  );
}
