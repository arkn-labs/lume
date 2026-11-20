'use client';
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { SIGNATURE_ACCEPTANCE_TEXT, type ClientSignature } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Failure, Field } from '@/components/honorarios/fields';
import { ArrowSquareOutIcon, CheckCircleIcon, DownloadSimpleIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { dateTime, portalBytes, portalPost, toneClass, useAction, whenLabel } from './client';

/*
 * Reading and signing on one screen. The page fetches the document's bytes from the same URL the
 * "open" link used (`…/files/<id>?inline=1`); that GET is what records the first view on the server
 * (`downloadClientFile` sets `first_viewed_at`), so the form unlocks as soon as the pages arrive,
 * with no second tab. The pages are drawn with pdf.js on canvases, which phones, the WhatsApp
 * browser and iOS Safari all show; if pdf.js cannot start, the same bytes go to the browser's own
 * viewer in a frame, with a link to open them whole.
 */

let pdfjsLoader: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null;
function loadPdfjs() {
  pdfjsLoader ??= import('pdfjs-dist/legacy/build/pdf.mjs').then(pdfjs => {
    if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
    return pdfjs;
  });
  pdfjsLoader.catch(() => { pdfjsLoader = null; });
  return pdfjsLoader;
}

type Viewer = { state: 'loading' } | { state: 'error'; message: string } | { state: 'pages'; doc: PDFDocumentProxy; blob: string } | { state: 'frame'; blob: string };

/** The document's pages at the column's width, each drawn when it comes near the screen. */
function PdfDocument({ url, title, onBytes }: { url: string; title: string; onBytes: () => void }) {
  const [viewer, setViewer] = useState<Viewer>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [width, setWidth] = useState(0);
  const column = useRef<HTMLDivElement>(null);
  const loaded = useRef(onBytes);
  useEffect(() => { loaded.current = onBytes; }, [onBytes]);

  useEffect(() => {
    const element = column.current; if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width / 8) * 8));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let doc: PDFDocumentProxy | null = null, task: PDFDocumentLoadingTask | null = null, blob: string | null = null;
    void (async () => {
      const bytes = await portalBytes(`${url}?inline=1`, controller.signal);
      if (controller.signal.aborted) return;
      loaded.current();
      blob = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      try {
        const pdfjs = await loadPdfjs();
        // pdf.js takes the buffer to its worker; the Blob above already holds its own copy.
        task = pdfjs.getDocument({ data: bytes });
        doc = await task.promise;
        if (controller.signal.aborted) return;
        setViewer({ state: 'pages', doc, blob });
      } catch {
        if (!controller.signal.aborted) setViewer({ state: 'frame', blob });
      }
    })().catch(cause => { if (!controller.signal.aborted) setViewer({ state: 'error', message: cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Não foi possível abrir o documento.' }); });
    return () => { controller.abort(); void task?.destroy(); if (blob) URL.revokeObjectURL(blob); };
  }, [url, attempt]);

  return <div className="grid min-w-0 gap-3">
    <div ref={column} className="min-w-0 rounded-[18px] bg-muted p-2 sm:p-4" aria-busy={viewer.state === 'loading'}>
      {viewer.state === 'loading' && <div role="status" className="grid gap-3"><span className="sr-only">Abrindo o documento…</span>
        <div aria-hidden="true" className="aspect-[1/1.414] w-full rounded-md bg-card" /></div>}
      {viewer.state === 'error' && <div role="alert" className="grid justify-items-start gap-3 px-3 py-10">
        <p className="text-[15px] text-destructive">{viewer.message}</p>
        <Button variant="outline" className="min-h-11 rounded-full" onClick={() => { setViewer({ state: 'loading' }); setAttempt(value => value + 1); }}>Tentar novamente</Button>
      </div>}
      {viewer.state === 'frame' && <iframe src={viewer.blob} title={title} className="h-[75dvh] w-full rounded-md border-0 bg-white" />}
      {viewer.state === 'pages' && <div className="grid gap-3">
        {Array.from({ length: viewer.doc.numPages }, (_, index) => <PdfPage key={index} doc={viewer.doc} number={index + 1} total={viewer.doc.numPages} width={width - (width >= 600 ? 32 : 16)} />)}
      </div>}
    </div>
    {(viewer.state === 'pages' || viewer.state === 'frame') && <a href={`${url}?inline=1`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 w-fit items-center gap-2 text-[14px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
      <ArrowSquareOutIcon className="size-4" />Abrir em tela cheia<span className="sr-only"> (nova aba)</span>
    </a>}
  </div>;
}

function PdfPage({ doc, number, total, width }: { doc: PDFDocumentProxy; number: number; total: number; width: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(1.414);
  const [near, setNear] = useState(number <= 2);
  const [text, setText] = useState('');
  useEffect(() => {
    if (near || !holder.current) return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setNear(true); }, { rootMargin: '1200px 0px' });
    observer.observe(holder.current);
    return () => observer.disconnect();
  }, [near]);
  useEffect(() => {
    if (!near || width <= 0) return;
    let task: RenderTask | null = null, cancelled = false;
    void doc.getPage(number).then(async page => {
      if (cancelled || !canvas.current) return;
      const natural = page.getViewport({ scale: 1 });
      setRatio(natural.height / natural.width);
      // Sharp on a retina phone, but capped: iOS refuses canvases above ~16 million pixels.
      const scale = (width / natural.width) * Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale });
      canvas.current.width = Math.floor(viewport.width); canvas.current.height = Math.floor(viewport.height);
      task = page.render({ canvas: canvas.current, viewport });
      await task.promise;
      if (!cancelled) {
        const content = await page.getTextContent();
        if (!cancelled) setText(content.items.map(item => 'str' in item ? item.str : '').join(' ').replace(/\s+/g, ' ').trim());
      }
    }).catch(() => { /* a cancelled render rejects; the next width draws again */ });
    return () => { cancelled = true; task?.cancel(); };
  }, [doc, number, width, near]);
  return <div ref={holder} className="relative mx-auto w-full overflow-hidden rounded-md bg-white shadow-(--shadow-float)" style={{ aspectRatio: `1 / ${ratio}`, maxWidth: width > 0 ? width : undefined }}>
    <canvas ref={canvas} aria-hidden="true" className="block size-full" />
    {/* The canvas is a picture: screen readers get the page's text. */}
    <div className="sr-only"><p>Página {number} de {total}.</p>{text && <p>{text}</p>}</div>
  </div>;
}

/** Enviado, Aberto, Assinado: three marks filled as the record advances, with the state in words. */
function Steps({ item, viewed }: { item: ClientSignature; viewed: boolean }) {
  const steps = [['Enviado', true], ['Aberto', viewed], ['Assinado', item.state === 'signed']] as const;
  const reached = steps.filter(([, on]) => on).length;
  return <div className="grid gap-2">
    <ol className="flex items-center" aria-label={reached === 3 ? 'Enviado, aberto e assinado' : reached === 2 ? 'Aberto, falta assinar' : 'Enviado, falta abrir e assinar'}>
      {steps.map(([label, on], index) => <li key={label} className="flex min-w-0 flex-1 items-center gap-2 last:flex-none" aria-hidden="true">
        <span className="flex flex-col items-start gap-1.5">
          <span className={cn('size-2.5 rounded-full', on ? (reached === 3 ? 'bg-success' : 'bg-foreground') : 'border border-muted-foreground/50')} />
          <span className={cn('text-[12.5px]', on ? (reached === 3 ? 'text-success-ink' : 'text-foreground') : 'text-muted-foreground')}>{label}</span>
        </span>
        {index < 2 && <span className={cn('mb-5 h-px flex-1', steps[index + 1][1] ? 'bg-foreground/60' : 'bg-border')} />}
      </li>)}
    </ol>
  </div>;
}

/** The record of a signed document: what was kept, and the document to download. */
function Signed({ item, record, headingRef }: { item: ClientSignature; record: { signedAt: string; signerName: string; sha256: string }; headingRef: React.Ref<HTMLHeadingElement> }) {
  return <div className="grid min-w-0 gap-8">
    <div className="grid gap-3">
      <CheckCircleIcon className="size-10 text-success" weight="fill" />
      <h2 ref={headingRef} tabIndex={-1} className="text-[30px] leading-tight font-normal tracking-[-0.02em] text-success-ink outline-none md:text-[36px]">Documento assinado</h2>
      <p className="break-words text-[17px]">{item.title}</p>
    </div>
    <Steps item={{ ...item, state: 'signed' }} viewed />
    <dl className="grid gap-4 text-[15px] sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-x-6">
      <dt className="text-muted-foreground">Assinado por</dt><dd className="-mt-3 break-words sm:mt-0">{record.signerName}</dd>
      <dt className="text-muted-foreground">Quando</dt><dd className="-mt-3 tabular-nums sm:mt-0">{dateTime(record.signedAt)} <span className="text-muted-foreground">({whenLabel(record.signedAt)})</span></dd>
      <dt className="text-muted-foreground">Também guardado</dt><dd className="-mt-3 sm:mt-0">Seu IP e o navegador</dd>
      <dt className="text-muted-foreground">SHA-256</dt><dd className="-mt-3 font-mono text-[12.5px] break-all sm:mt-0">{record.sha256}</dd>
    </dl>
    <p className="max-w-[60ch] text-[13px] leading-relaxed text-muted-foreground">Aceite eletrônico simples, sem certificado ICP-Brasil. O escritório já foi avisado.</p>
    <Button asChild className="min-h-11 w-full rounded-full sm:w-fit">
      <a href={item.documentUrl} download><DownloadSimpleIcon className="size-4" />Baixar documento</a>
    </Button>
  </div>;
}

/**
 * A document the office asked the client to sign. The client reads it on the page, types the full
 * name and agrees; the server records the instant, the address, the browser and the hash of the
 * file. Once signed, the same view is the record.
 */
export function SignatureView({ base, item, reload, headingRef }: { base: string; item: ClientSignature; reload: () => void; headingRef: React.Ref<HTMLHeadingElement> }) {
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const [viewed, setViewed] = useState(Boolean(item.firstViewedAt));
  const [justSigned, setJustSigned] = useState<{ signedAt: string; signerName: string; sha256: string } | null>(null);
  const action = useAction();
  const doneHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (justSigned) doneHeading.current?.focus(); }, [justSigned]);

  const record = justSigned ?? (item.state === 'signed' && item.signedAt ? { signedAt: item.signedAt, signerName: item.signerName ?? '', sha256: item.documentSha256 } : null);
  if (record) return <Signed item={item} record={record} headingRef={justSigned ? doneHeading : headingRef} />;

  const words = name.trim().split(/\s+/).filter(Boolean).length;
  async function sign(event: React.FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      const result = await portalPost(`${base}/signatures/${encodeURIComponent(item.id)}`, { fullName: name, accept: agree }) as { signerName?: string; documentSha256?: string } | null;
      setJustSigned({ signedAt: new Date().toISOString(), signerName: result?.signerName ?? name.trim(), sha256: result?.documentSha256 ?? item.documentSha256 });
      reload();
    });
  }

  return <article className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start" aria-labelledby={`sign-${item.id}`}>
    <div className="grid min-w-0 gap-5 lg:order-2">
      <header className="grid gap-2">
        <h2 id={`sign-${item.id}`} ref={headingRef} tabIndex={-1} className="break-words text-[26px] leading-tight font-normal tracking-[-0.02em] outline-none md:text-[30px]">{item.title}</h2>
        <p className={cn('text-[13.5px]', toneClass.pending)}>{viewed ? 'Falta assinar' : 'Leia para assinar'}</p>
      </header>
      {item.message && <p className="break-words whitespace-pre-wrap text-[15px] leading-relaxed">{item.message}</p>}
      <Steps item={item} viewed={viewed} />
      <a href="#assinar" className="inline-flex min-h-11 w-fit items-center text-[14px] underline-offset-4 hover:underline lg:hidden">Ir para a assinatura</a>
    </div>
    <div className="min-w-0 lg:order-1 lg:row-span-2">
      <PdfDocument url={item.documentUrl} title={item.title} onBytes={() => { setViewed(true); if (!item.firstViewedAt) reload(); }} />
    </div>
    <form id="assinar" onSubmit={event => void sign(event)} className="grid min-w-0 scroll-mt-6 gap-5 lg:order-3 lg:sticky lg:top-6 lg:col-start-2" noValidate>
      <fieldset className="grid min-w-0 gap-5" disabled={action.pending}>
        <legend className="sr-only">Assinar {item.title}</legend>
        <Field label="Seu nome completo">{id => <Input id={id} className="min-h-11 text-[16px]" name="fullName" autoComplete="name" autoCapitalize="words" required minLength={5} maxLength={160} value={name} onChange={event => setName(event.target.value)} />}</Field>
        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[14px] leading-relaxed">
          <input type="checkbox" className="mt-1 size-5 shrink-0 accent-foreground" checked={agree} onChange={event => setAgree(event.target.checked)} />
          <span><strong className="font-medium">Li e concordo.</strong> {SIGNATURE_ACCEPTANCE_TEXT}</span>
        </label>
        <Button type="submit" className="min-h-12 w-full rounded-full text-[16px]" disabled={!viewed || words < 2 || !agree}>{action.pending ? 'Assinando…' : 'Assinar'}</Button>
        {!viewed ? <p className="text-[13px] text-muted-foreground">O botão libera quando o documento abrir.</p>
          : words < 2 && name.trim() ? <p className="text-[13px] text-muted-foreground">Digite nome e sobrenome.</p> : null}
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">Fica registrado: data e hora, IP, navegador e o SHA-256 do documento. Aceite eletrônico simples, sem certificado ICP-Brasil.</p>
      </fieldset>
      <Failure message={action.error} />
    </form>
  </article>;
}
