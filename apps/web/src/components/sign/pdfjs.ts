'use client';

/*
 * pdf.js 6 (`pdfjs-dist`, legacy build for older phones), loaded once on demand with its worker.
 * The portal's simple acceptance (`portal-signatures.tsx`) and the envelope signing share it.
 */
let pdfjsLoader: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null;

export function loadPdfjs() {
  pdfjsLoader ??= import('pdfjs-dist/legacy/build/pdf.mjs').then(pdfjs => {
    if (!pdfjs.GlobalWorkerOptions.workerSrc) {
      // scripts/generate-service-worker.ts copies the worker into public/pdf.worker.min.mjs.
      // Avoiding new URL(..., import.meta.url) prevents Vite from emitting a duplicate 1.32 MB asset.
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    }
    return pdfjs;
  });
  pdfjsLoader.catch(() => { pdfjsLoader = null; });
  return pdfjsLoader;
}
