'use client';

/*
 * pdf.js 6 (`pdfjs-dist`, legacy build for older phones), loaded once on demand with its worker.
 * The portal's simple acceptance (`portal-signatures.tsx`) and the envelope signing share it.
 */
let pdfjsLoader: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null;

export function loadPdfjs() {
  pdfjsLoader ??= import('pdfjs-dist/legacy/build/pdf.mjs').then(pdfjs => {
    if (!pdfjs.GlobalWorkerOptions.workerSrc) {
      pdfjs.GlobalWorkerOptions.workerSrc = process.env.K5_RUNTIME === 'cloudflare'
        ? '/pdf.worker.min.mjs'
        : new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
    }
    return pdfjs;
  });
  pdfjsLoader.catch(() => { pdfjsLoader = null; });
  return pdfjsLoader;
}
