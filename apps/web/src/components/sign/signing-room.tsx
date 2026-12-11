'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { SegmentedBar, textAction } from '@/components/canvas/canvas-controls';
import { Button } from '@/components/ui/button';
import { ArrowDownIcon, ArrowSquareOutIcon, CheckIcon, PencilLineIcon, WarningCircleIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { DeclineDialog, MarkDialog, ValueDialog } from './field-dialogs';
import {
  answered, fieldLabel, isMark, isToggle, missingRequired, readingOrder, serverAnswered, submissions,
  type FieldAnswer, type SignActionResult, type SignField, type SignerAction,
} from './fields';
import { script } from './fonts';
import { loadPdfjs } from './pdfjs';
import { sha256Hex, SignRequestError } from './sign-api';
import { breakable } from './sign-outcome';

/*
 * Reading, filling and signing an envelope on one page, for the portal and for `/sign`. pdf.js
 * draws each page on a canvas at the column's width; the signer's own fields sit over it at their
 * page-relative coordinates, so the placement follows any width and the browser's zoom. "Assinar"
 * unlocks once the person has scrolled to the end of the document, filled what is required and
 * ticked the consent. If pdf.js cannot start, the browser's viewer shows the same bytes and the
 * fields become a list.
 */

type Source = { bytes: Uint8Array; sha256: string | null };
type Viewer =
  | { state: 'loading' } | { state: 'error'; message: string }
  | { state: 'pages'; doc: PDFDocumentProxy; ratios: number[]; blob: string } | { state: 'frame'; blob: string };

export type SigningRoomProps = {
  title: string;
  signerName: string;
  fields: SignField[];
  consent: string;
  expiresAt: string | null;
  /** Fetches the original PDF and the digest the server registered for it. */
  loadSource: (signal: AbortSignal) => Promise<Source>;
  act: (action: SignerAction) => Promise<SignActionResult>;
  onResult: (result: SignActionResult) => void;
  /** Returns true when the caller handled the refusal (an ended session, a closed link). */
  onRefusal?: (error: SignRequestError) => boolean;
  /** Answers kept by the caller, so a new code check does not lose what was filled. */
  draft?: Map<string, FieldAnswer>;
  headingRef?: React.Ref<HTMLHeadingElement>;
  /** One line above the title, such as the office's name. */
  eyebrow?: string;
};

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function deadlineLabel(expiresAt: string | null) {
  if (!expiresAt) return null;
  const end = new Date(expiresAt), hours = (end.getTime() - Date.now()) / 3_600_000;
  const day = end.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', ...(end.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  const time = end.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (hours <= 0) return { text: `Prazo terminou em ${day}`, tone: 'text-destructive font-medium' };
  if (hours <= 48) return { text: `Assine até ${day} às ${time}`, tone: 'text-warning-ink font-medium' };
  return { text: `Assine até ${day}`, tone: 'text-muted-foreground' };
}

function fieldState(field: SignField, answer: FieldAnswer | undefined) {
  const done = answered(field, answer);
  const needed = field.required || field.type === 'signature';
  return { done, needed, text: done ? 'preenchido' : needed ? 'falta preencher' : 'opcional' };
}

/** What a field shows on the page: the empty prompt, or the answer in place. */
function FieldFace({ field, answer }: { field: SignField; answer: FieldAnswer | undefined }) {
  const { done, needed } = fieldState(field, answer);
  if (isToggle(field.type)) return done ? <CheckIcon aria-hidden="true" className="size-[80cqmin] text-foreground" /> : null;
  // A data URL drawn on this device: nothing for next/image to optimize.
  // eslint-disable-next-line @next/next/no-img-element
  if (answer?.kind === 'drawn') return <img src={answer.preview} alt="" className="size-full object-contain" />;
  const value = answer?.kind === 'text' ? answer.value : field.value;
  if (done && value) return <span className={cn('block max-w-full truncate px-[3cqh] text-foreground', isMark(field.type) ? `${script.className} text-[min(64cqh,40px)] leading-none` : 'text-[min(58cqh,14px)] leading-none')}>{value}</span>;
  if (done) return <span className="text-[min(50cqh,12px)] text-success-ink">Assinado</span>;
  return <span className={cn('block max-w-full truncate px-[3cqh] text-[min(50cqh,13px)] leading-none font-medium', needed ? 'text-brand-ink' : 'text-muted-foreground')}>
    {field.type === 'signature' ? 'Assine aqui' : field.type === 'initials' ? 'Rubrique' : fieldLabel[field.type]}
  </span>;
}

function FieldBox({ field, answer, index, total, current, onOpen }: { field: SignField; answer: FieldAnswer | undefined; index: number; total: number; current: boolean; onOpen: (field: SignField) => void }) {
  const { done, needed, text } = fieldState(field, answer);
  return <button type="button" data-field={field.id} onClick={() => onOpen(field)}
    aria-label={`${fieldLabel[field.type]}, campo ${index + 1} de ${total}, página ${field.page}, ${text}`}
    aria-pressed={isToggle(field.type) ? done : undefined}
    style={{ left: `${field.x * 100}%`, top: `${field.y * 100}%`, width: `${field.width * 100}%`, height: `${field.height * 100}%` }}
    className={cn('group absolute flex items-center justify-center overflow-visible rounded-[3px] outline-none [container-type:size] transition-[background-color,box-shadow] duration-150 ease-(--ease)',
      'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
      done ? 'bg-success/8 ring-1 ring-success/60 hover:bg-success/12'
        : needed ? 'border-[1.5px] border-dashed border-brand bg-brand-soft hover:bg-brand/15'
          : 'border border-dashed border-border-strong bg-white/60 hover:bg-muted',
      current && 'ring-2 ring-ring ring-offset-1')}>
    {/* A tiny box still takes a 44px touch: the hit area grows past it without moving the drawing. */}
    <span aria-hidden="true" className="absolute top-1/2 left-1/2 h-11 min-h-full w-11 min-w-full -translate-x-1/2 -translate-y-1/2" />
    <FieldFace field={field} answer={answer} />
  </button>;
}

/** One PDF page drawn at the column's width once it nears the screen; `children` sit over it in page-relative coordinates. Shared with the office's envelope editor. */
export function Page({ doc, number, total, width, ratio, children }: { doc: PDFDocumentProxy; number: number; total: number; width: number; ratio: number; children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const holder = useRef<HTMLDivElement>(null);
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
      // Sharp on a retina phone, but capped: iOS refuses canvases above ~16 million pixels.
      const viewport = page.getViewport({ scale: (width / natural.width) * Math.min(window.devicePixelRatio || 1, 2) });
      canvas.current.width = Math.floor(viewport.width); canvas.current.height = Math.floor(viewport.height);
      task = page.render({ canvas: canvas.current, viewport });
      await task.promise;
      if (cancelled) return;
      const content = await page.getTextContent();
      if (!cancelled) setText(content.items.map(item => 'str' in item ? item.str : '').join(' ').replace(/\s+/g, ' ').trim());
    }).catch(() => { /* a cancelled render rejects; the next width draws again */ });
    return () => { cancelled = true; task?.cancel(); };
  }, [doc, number, width, near]);
  return <div ref={holder} data-page={number} className="relative mx-auto w-full rounded-md bg-white shadow-(--shadow-float)" style={{ aspectRatio: `1 / ${ratio}`, maxWidth: width > 0 ? width : undefined }}>
    <canvas ref={canvas} aria-hidden="true" className="block size-full rounded-md" />
    <div className="sr-only"><p>Página {number} de {total}.</p>{text && <p>{text}</p>}</div>
    {children}
  </div>;
}

export function SigningRoom({ title, signerName, fields, consent, expiresAt, loadSource, act, onResult, onRefusal, draft, headingRef, eyebrow }: SigningRoomProps) {
  const ordered = useMemo(() => readingOrder(fields), [fields]);
  const [answers, setAnswers] = useState<Map<string, FieldAnswer>>(() => new Map(draft));
  const [viewer, setViewer] = useState<Viewer>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [width, setWidth] = useState(0);
  const [source, setSource] = useState<{ sha256: string } | null>(null);
  const [readToEnd, setReadToEnd] = useState(false);
  const [agree, setAgree] = useState(false);
  const [editing, setEditing] = useState<SignField | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [pending, setPending] = useState<'sign' | 'decline' | null>(null);
  const [error, setError] = useState('');
  const [declineError, setDeclineError] = useState('');
  const column = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const returnFocus = useRef<string | null>(null);
  /** The marks adopted on this device, applied to the next empty box of the same kind with one tap. */
  const adopted = useRef<{ signature?: FieldAnswer; initials?: FieldAnswer }>({});

  useEffect(() => {
    for (const field of ordered) {
      const answer = answers.get(field.id);
      if (answer && (field.type === 'signature' || field.type === 'initials')) adopted.current[field.type] ??= answer;
    }
  // Seeds once from the caller's draft.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!draft) return;
    draft.clear();
    for (const [id, answer] of answers) draft.set(id, answer);
  }, [answers, draft]);

  useEffect(() => {
    const element = column.current; if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width / 8) * 8));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const load = useRef(loadSource);
  useEffect(() => { load.current = loadSource; }, [loadSource]);
  useEffect(() => {
    const controller = new AbortController();
    let doc: PDFDocumentProxy | null = null, task: PDFDocumentLoadingTask | null = null, blob: string | null = null;
    void (async () => {
      const { bytes, sha256 } = await load.current(controller.signal);
      if (controller.signal.aborted) return;
      const local = await sha256Hex(bytes);
      if (sha256 && sha256 !== local) throw new Error('O arquivo recebido não confere com o registrado. Recarregue a página.');
      setSource({ sha256: sha256 ?? local });
      blob = URL.createObjectURL(new Blob([bytes.slice()], { type: 'application/pdf' }));
      try {
        const pdfjs = await loadPdfjs();
        task = pdfjs.getDocument({ data: bytes });
        doc = await task.promise;
        // Every page's shape up front, so a box on page 9 is in place before page 9 is drawn.
        const ratios = await Promise.all(Array.from({ length: doc.numPages }, (_, index) => doc!.getPage(index + 1)
          .then(page => { const view = page.getViewport({ scale: 1 }); return view.height / view.width; })));
        if (controller.signal.aborted) return;
        setViewer({ state: 'pages', doc, ratios, blob });
      } catch {
        if (!controller.signal.aborted) { setViewer({ state: 'frame', blob }); setReadToEnd(true); }
      }
    })().catch(cause => {
      if (controller.signal.aborted) return;
      if (cause instanceof SignRequestError && onRefusal?.(cause)) return;
      setViewer({ state: 'error', message: cause instanceof Error ? cause.message : 'Não foi possível abrir o documento.' });
    });
    return () => { controller.abort(); void task?.destroy(); if (blob) URL.revokeObjectURL(blob); };
  // `onRefusal` is read when a load fails; a new callback does not reload the document.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // Reaching the end of the last page counts as having read the document.
  useEffect(() => {
    if (viewer.state !== 'pages' || readToEnd || !end.current) return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setReadToEnd(true); });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [viewer.state, readToEnd]);

  const missing = missingRequired(ordered, answers);
  const needed = ordered.filter(field => field.required || field.type === 'signature');
  const doneCount = needed.length - missing.length;
  const noSignature = !ordered.some(field => field.type === 'signature');
  const ready = readToEnd && !missing.length && agree && Boolean(source) && !noSignature;

  const focusField = useCallback((id: string) => {
    const element = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(id)}"]`);
    if (!element) return;
    element.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    element.focus({ preventScroll: true });
    setCurrent(id);
  }, []);

  function next() {
    const from = current ? ordered.findIndex(field => field.id === current) : -1;
    const after = [...ordered.slice(from + 1), ...ordered.slice(0, from + 1)];
    const target = after.find(field => missing.includes(field)) ?? after.find(field => !answered(field, answers.get(field.id)));
    if (target) { focusField(target.id); return; }
    form.current?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    form.current?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus({ preventScroll: true });
  }

  function set(field: SignField, answer: FieldAnswer | null) {
    setAnswers(state => { const copy = new Map(state); if (answer) copy.set(field.id, answer); else copy.delete(field.id); return copy; });
    setError('');
  }

  function open(field: SignField) {
    setCurrent(field.id);
    if (isToggle(field.type)) { set(field, { kind: 'checked', checked: !answered(field, answers.get(field.id)) }); return; }
    const kind = field.type === 'signature' || field.type === 'initials' ? field.type : null;
    const known = kind ? adopted.current[kind] : undefined;
    if (kind && known && !answered(field, answers.get(field.id))) { set(field, known); return; }
    returnFocus.current = field.id;
    setEditing(field);
  }

  function closeEditor() { setEditing(null); }
  const restoreFocus = () => { const id = returnFocus.current; returnFocus.current = null; if (id) focusField(id); };

  function adopt(answer: FieldAnswer) {
    if (!editing) return;
    const kind = editing.type as 'signature' | 'initials';
    const previous = adopted.current[kind];
    adopted.current[kind] = answer;
    // A new mark replaces the old one everywhere it was used, so the document carries one signature.
    setAnswers(state => {
      const copy = new Map(state);
      for (const field of ordered) if (field.type === kind && (field.id === editing.id || (previous && copy.get(field.id) === previous))) copy.set(field.id, answer);
      return copy;
    });
    setError('');
    closeEditor();
  }

  async function run(action: SignerAction, kind: 'sign' | 'decline') {
    if (pending) return;
    setPending(kind); setError(''); setDeclineError('');
    try { onResult(await act(action)); }
    catch (cause) {
      if (cause instanceof SignRequestError && onRefusal?.(cause)) return;
      const message = cause instanceof Error ? cause.message : 'Não foi possível concluir. Tente novamente.';
      if (kind === 'decline') setDeclineError(message); else setError(message);
    } finally { setPending(null); }
  }

  function sign(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || !source) return;
    void run({ action: 'sign', consent: true, sourceSha256: source.sha256, fields: submissions(ordered, answers) }, 'sign');
  }

  const deadline = deadlineLabel(expiresAt);
  const progressText = noSignature ? 'Sem campo de assinatura' : missing.length ? `${doneCount} de ${needed.length} campos` : 'Campos preenchidos';
  const hint = noSignature ? 'O escritório não marcou onde você assina. Fale com o escritório.'
    : !readToEnd ? 'Role o documento até o fim para assinar.'
      : missing.length ? `Falta${missing.length > 1 ? 'm' : ''} ${missing.length} campo${missing.length > 1 ? 's' : ''}.`
        : !agree ? 'Marque o consentimento.' : '';
  const progress = <>
    <SegmentedBar units label={`${doneCount} de ${needed.length} campos obrigatórios preenchidos`}
      parts={[{ value: doneCount, tone: 'success' }, { value: missing.length, tone: 'muted' }]} />
    <p className={cn('text-[13px]', missing.length ? 'text-muted-foreground' : 'font-medium text-success-ink')}>{progressText}</p>
  </>;
  const blob = viewer.state === 'pages' || viewer.state === 'frame' ? viewer.blob : null;
  const editingAnswer = editing ? answers.get(editing.id) : undefined;

  // A long name ("FG_Associados_Modelo_Peca_Processual (2)") steps down a size, so the 320px column holds it in two or three lines.
  const longTitle = title.length > 36;
  // `minmax(0, 1fr)` on a phone too: no field label, consent or name can push the column past the screen.
  return <article className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8 pb-24 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-10 lg:pb-0" aria-labelledby="sign-room-title">
    <p className="sr-only" aria-live="polite">{progressText}</p>
    <header className="grid min-w-0 gap-2 lg:col-start-2 lg:row-start-1">
      {eyebrow && <p className="truncate text-[13px] text-muted-foreground">{eyebrow}</p>}
      <h2 id="sign-room-title" ref={headingRef} tabIndex={-1} className={cn('min-w-0 leading-[1.2] font-normal text-balance outline-none [overflow-wrap:anywhere]',
        longTitle ? 'text-[22px] tracking-[-0.015em] md:text-[24px]' : 'text-[26px] tracking-[-0.02em] md:text-[30px]')}>{breakable(title)}</h2>
      {deadline && <p className={cn('text-[13.5px]', deadline.tone)}>{deadline.text}</p>}
      {!noSignature && <div className="mt-2 grid gap-2 lg:hidden">{progress}</div>}
    </header>

    <div className="min-w-0 lg:col-start-1 lg:row-span-3 lg:row-start-1">
      <div ref={column} className="min-w-0 rounded-[18px] bg-muted p-2 sm:p-4" aria-busy={viewer.state === 'loading'}>
        {viewer.state === 'loading' && <div role="status" className="grid gap-3"><span className="sr-only">Abrindo o documento…</span>
          <div aria-hidden="true" className="aspect-[1/1.414] w-full rounded-md bg-card" /></div>}
        {viewer.state === 'error' && <div role="alert" className="grid justify-items-start gap-3 px-3 py-10">
          <p className="flex items-start gap-2 text-[15px] text-destructive"><WarningCircleIcon className="mt-0.5 size-4 shrink-0" />{viewer.message}</p>
          <Button variant="outline" onClick={() => { setViewer({ state: 'loading' }); setAttempt(value => value + 1); }}>Tentar novamente</Button>
        </div>}
        {viewer.state === 'frame' && <iframe src={viewer.blob} title={title} className="h-[75dvh] w-full rounded-md border-0 bg-white" />}
        {viewer.state === 'pages' && <div className="grid gap-3">
          {viewer.ratios.map((ratio, index) => {
            const number = index + 1;
            return <Page key={number} doc={viewer.doc} number={number} total={viewer.ratios.length} ratio={ratio} width={width - (width >= 600 ? 32 : 16)}>
              {ordered.filter(field => field.page === number).map(field => <FieldBox key={field.id} field={field} answer={answers.get(field.id)}
                index={ordered.indexOf(field)} total={ordered.length} current={current === field.id} onOpen={open} />)}
            </Page>;
          })}
          <div ref={end} aria-hidden="true" className="h-px" />
        </div>}
      </div>
      {blob && <a href={blob} target="_blank" rel="noopener noreferrer" className={cn(textAction, 'mt-3 w-fit gap-2 md:min-h-9')}>
        <ArrowSquareOutIcon aria-hidden="true" className="size-4" />Abrir em tela cheia<span className="sr-only"> (nova aba)</span>
      </a>}
      {viewer.state === 'frame' && ordered.length > 0 && <section aria-labelledby="sign-fields" className="mt-6 grid gap-2">
        <h3 id="sign-fields" className="text-[17px] font-normal">Seus campos</h3>
        <ul className="grid">
          {ordered.map((field, index) => {
            const state = fieldState(field, answers.get(field.id));
            return <li key={field.id}>
              <button type="button" data-field={field.id} onClick={() => open(field)} aria-label={`${fieldLabel[field.type]}, campo ${index + 1} de ${ordered.length}, página ${field.page}, ${state.text}`}
                className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-[10px] px-2 py-2 text-left outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring md:-mx-3 md:w-[calc(100%+1.5rem)] md:rounded-md md:px-3">
                <PencilLineIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <span className="grid min-w-0 flex-1 gap-0.5"><span className="text-[14.5px] font-medium">{fieldLabel[field.type]}</span><span className="text-[13px] text-muted-foreground">Página {field.page}</span></span>
                <span className={cn('text-[13px]', state.done ? 'font-medium text-success-ink' : state.needed ? 'font-medium text-brand-ink' : 'text-muted-foreground')}>{state.done ? 'Preenchido' : state.needed ? 'Falta' : 'Opcional'}</span>
              </button>
            </li>;
          })}
        </ul>
      </section>}
    </div>

    <form ref={form} id="assinar" onSubmit={sign} noValidate className="grid min-w-0 scroll-mt-6 gap-5 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-2">
      {!noSignature && <div className="hidden gap-3 border-b pb-5 lg:grid">
        {progress}
        <Button type="button" variant="outline" className="w-fit" onClick={next}>
          <ArrowDownIcon className="size-4" />{missing.length ? 'Próximo campo' : 'Ir para assinar'}
        </Button>
      </div>}
      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[14.5px] leading-relaxed">
        <input type="checkbox" className="mt-1 size-5 shrink-0 accent-foreground" checked={agree} onChange={event => { setAgree(event.target.checked); setError(''); }} />
        <span>{consent}</span>
      </label>
      <Button type="submit" size="lg" className="w-full text-[15px]" disabled={!ready || Boolean(pending)} aria-describedby={hint ? 'sign-hint' : undefined}>
        {pending === 'sign' ? 'Assinando…' : 'Assinar'}
      </Button>
      {hint && <p id="sign-hint" className={cn('text-[13px]', noSignature ? 'text-destructive' : 'text-muted-foreground')} aria-live="polite">{hint}</p>}
      {error && <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon className="mt-0.5 size-4 shrink-0" />{error}</p>}
      <p className="text-[12.5px] leading-relaxed text-muted-foreground">Fica registrado: data e hora, IP, navegador e o SHA-256 do documento. Ao fim, a Justisia sela o PDF.</p>
      {/* An action of its own, so it has its edge at rest; the dialog asks for the reason before anything ends. */}
      <Button type="button" variant="outline" className="w-fit" disabled={Boolean(pending)} onClick={() => setDeclining(true)}>Recusar assinatura</Button>
    </form>

    {/* On a phone the way through the fields stays under the thumb. */}
    {!noSignature && viewer.state !== 'error' && <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
      <div className="mx-auto flex max-w-3xl items-center gap-3">
        <span className={cn('min-w-0 flex-1 text-[14px]', missing.length ? 'text-muted-foreground' : 'font-medium text-success-ink')}>{progressText}</span>
        {/* Ink while fields are missing; once they are filled, "Assinar" in the form is the one ink action. */}
        <Button type="button" variant={missing.length ? 'default' : 'outline'} onClick={next}>
          <ArrowDownIcon className="size-4" />{missing.length ? 'Próximo campo' : 'Ir para assinar'}
        </Button>
      </div>
    </div>}

    <MarkDialog field={editing && isMark(editing.type) ? editing : null} open={Boolean(editing && isMark(editing.type))} signerName={signerName}
      current={editingAnswer} onOpenChange={value => { if (!value) closeEditor(); }} onAdopt={adopt} onClosed={restoreFocus} />
    <ValueDialog field={editing && !isMark(editing.type) ? editing : null} open={Boolean(editing && !isMark(editing.type))} signerName={signerName}
      current={editingAnswer?.kind === 'text' ? editingAnswer.value : editing && serverAnswered(editing) ? editing.value : null}
      onOpenChange={value => { if (!value) closeEditor(); }} onSave={value => { if (editing) set(editing, { kind: 'text', value }); closeEditor(); }} onClosed={restoreFocus} />
    <DeclineDialog open={declining} onOpenChange={setDeclining} pending={pending === 'decline'} error={declineError}
      onDecline={reason => void run({ action: 'decline', reason }, 'decline')} />
  </article>;
}
