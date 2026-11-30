'use client';
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { cn } from '@/lib/utils';
import type { SignFieldType } from './fields';
import { clampBox, defaultSize, envelopeUrl, MIN_SIZE, typeLabel, type DraftField, type SignerHue } from './office-envelope';
import { loadPdfjs } from './pdfjs';
import { Page } from './signing-room';

/*
 * The office places an envelope's fields on its PDF. pdf.js draws each page at the column's width
 * (`Page`, shared with the signing room); the fields sit over it in page-relative fractions, so they
 * keep their spot at any width. With a signer and a type chosen, a click on the page puts a field of
 * the type's size there and a drag draws its box. A field moves by dragging, grows from its corner,
 * and from the keyboard: arrows move it, Alt + arrows resize it, Delete removes it. Everything stays
 * inside the page.
 */

export type PdfState =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; doc: PDFDocumentProxy; ratios: number[] };

/** The draft's original PDF, read once through the office's download route and drawn with pdf.js. */
export function useEnvelopePdf(envelopeId: string) {
  const [pdf, setPdf] = useState<PdfState>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let task: PDFDocumentLoadingTask | null = null;
    void (async () => {
      const response = await fetch(envelopeUrl(envelopeId, '/downloads/source'), { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Não foi possível abrir o PDF do envelope.');
      const bytes = new Uint8Array(await response.arrayBuffer());
      const pdfjs = await loadPdfjs();
      task = pdfjs.getDocument({ data: bytes });
      const doc = await task.promise;
      const ratios = await Promise.all(Array.from({ length: doc.numPages }, (_, index) => doc.getPage(index + 1)
        .then(page => { const view = page.getViewport({ scale: 1 }); return view.height / view.width; })));
      if (!controller.signal.aborted) setPdf({ state: 'ready', doc, ratios });
    })().catch(cause => {
      if (controller.signal.aborted) return;
      setPdf({ state: 'error', message: cause instanceof Error && cause.message.startsWith('Não') ? cause.message : 'Não foi possível desenhar o PDF neste navegador.' });
    });
    return () => { controller.abort(); void task?.destroy(); };
  }, [envelopeId, attempt]);
  return { pdf, retry: () => { setPdf({ state: 'loading' }); setAttempt(value => value + 1); } };
}

type SignerLook = { id: string; name: string; hue: SignerHue };

export type FieldPlacerProps = {
  doc: PDFDocumentProxy;
  ratios: number[];
  fields: DraftField[];
  signers: SignerLook[];
  /** The type to put on the next click, with the signer it belongs to; null while only selecting. */
  armed: { type: SignFieldType; signerId: string } | null;
  selectedId: string | null;
  onAdd: (field: DraftField) => void;
  onChange: (id: string, box: Pick<DraftField, 'x' | 'y' | 'width' | 'height'>) => void;
  onSelect: (id: string | null) => void;
  onRemove: (id: string) => void;
};

type Drag =
  | { kind: 'draw'; page: number; startX: number; startY: number; x: number; y: number; pointer: number }
  | { kind: 'move'; id: string; offsetX: number; offsetY: number; pointer: number; moved: boolean }
  | { kind: 'resize'; id: string; pointer: number };

const point = (event: React.PointerEvent, element: Element) => {
  const rect = element.getBoundingClientRect();
  return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
};

export function FieldPlacer({ doc, ratios, fields, signers, armed, selectedId, onAdd, onChange, onSelect, onRemove }: FieldPlacerProps) {
  const column = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  useEffect(() => {
    const element = column.current; if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.min(900, Math.floor(entry.contentRect.width / 8) * 8)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const look = new Map(signers.map(signer => [signer.id, signer]));

  // A new field takes the keyboard, so the arrows and Delete work on it at once.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (!focusNext.current) return;
    document.querySelector<HTMLElement>(`[data-place-field="${CSS.escape(focusNext.current)}"]`)?.focus({ preventScroll: true });
    focusNext.current = null;
  });

  function place(page: number, box: { x: number; y: number; width: number; height: number }) {
    if (!armed) return;
    const field = clampBox({ id: crypto.randomUUID(), signerId: armed.signerId, type: armed.type, page, required: true, ...box });
    focusNext.current = field.id;
    onAdd(field);
  }

  function surfaceDown(event: React.PointerEvent<HTMLDivElement>, page: number) {
    if (event.target !== event.currentTarget || event.button !== 0) return;
    if (!armed) { onSelect(null); return; }
    const at = point(event, event.currentTarget);
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ kind: 'draw', page, startX: at.x, startY: at.y, x: at.x, y: at.y, pointer: event.pointerId });
  }

  function surfaceMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!drag || drag.pointer !== event.pointerId) return;
    const at = point(event, event.currentTarget);
    if (drag.kind === 'draw') setDrag({ ...drag, x: Math.min(1, Math.max(0, at.x)), y: Math.min(1, Math.max(0, at.y)) });
    else if (drag.kind === 'move') {
      const field = fields.find(item => item.id === drag.id); if (!field) return;
      onChange(field.id, clampBox({ ...field, x: at.x - drag.offsetX, y: at.y - drag.offsetY }));
      if (!drag.moved) setDrag({ ...drag, moved: true });
    } else {
      const field = fields.find(item => item.id === drag.id); if (!field) return;
      onChange(field.id, clampBox({ ...field, width: Math.min(1 - field.x, at.x - field.x), height: Math.min(1 - field.y, at.y - field.y) }));
    }
  }

  function surfaceUp(event: React.PointerEvent<HTMLDivElement>) {
    if (!drag || drag.pointer !== event.pointerId) return;
    if (drag.kind === 'draw' && armed) {
      const ratio = ratios[drag.page - 1] ?? 1.414;
      const wide = Math.abs(drag.x - drag.startX), tall = Math.abs(drag.y - drag.startY);
      if (wide < 0.015 && tall < 0.015) {
        // A click: the type's own size, centered on the point.
        const size = defaultSize(armed.type, ratio);
        place(drag.page, { ...size, x: drag.startX - size.width / 2, y: drag.startY - size.height / 2 });
      } else {
        place(drag.page, { x: Math.min(drag.x, drag.startX), y: Math.min(drag.y, drag.startY), width: Math.max(MIN_SIZE, wide), height: Math.max(MIN_SIZE, tall) });
      }
    }
    setDrag(null);
  }

  function fieldDown(event: React.PointerEvent<HTMLElement>, field: DraftField, surface: Element | null) {
    if (event.button !== 0 || !surface) return;
    event.stopPropagation();
    onSelect(field.id);
    const at = point(event, surface);
    (surface as HTMLElement).setPointerCapture(event.pointerId);
    setDrag({ kind: 'move', id: field.id, offsetX: at.x - field.x, offsetY: at.y - field.y, pointer: event.pointerId, moved: false });
  }

  function handleDown(event: React.PointerEvent<HTMLElement>, field: DraftField, surface: Element | null) {
    if (event.button !== 0 || !surface) return;
    event.stopPropagation();
    onSelect(field.id);
    (surface as HTMLElement).setPointerCapture(event.pointerId);
    setDrag({ kind: 'resize', id: field.id, pointer: event.pointerId });
  }

  function keyDown(event: React.KeyboardEvent, field: DraftField) {
    const step = event.shiftKey ? 0.025 : 0.005;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (event.key in moves) {
      event.preventDefault();
      const [dx, dy] = moves[event.key];
      onChange(field.id, event.altKey
        ? clampBox({ ...field, width: Math.min(1 - field.x, field.width + dx), height: Math.min(1 - field.y, field.height + dy) })
        : clampBox({ ...field, x: field.x + dx, y: field.y + dy }));
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault(); onRemove(field.id);
    } else if (event.key === 'Escape') {
      event.preventDefault(); onSelect(null); (event.currentTarget as HTMLElement).blur();
    }
  }

  return <div ref={column} className="flex min-w-0 flex-col gap-4">
    {ratios.map((ratio, index) => {
      const number = index + 1;
      const onPage = fields.filter(field => field.page === number);
      return <div key={number} className="flex flex-col gap-1.5">
        <Page doc={doc} number={number} total={ratios.length} width={width} ratio={ratio}>
          <div data-surface={number} onPointerDown={event => surfaceDown(event, number)} onPointerMove={surfaceMove} onPointerUp={surfaceUp} onPointerCancel={() => setDrag(null)}
            className={cn('absolute inset-0 rounded-md', armed ? 'cursor-crosshair touch-none' : 'cursor-default')}>
            {onPage.map(field => {
              const signer = look.get(field.signerId);
              const selected = field.id === selectedId;
              const surface = () => document.querySelector(`[data-surface="${number}"]`);
              return <div key={field.id} style={{ left: `${field.x * 100}%`, top: `${field.y * 100}%`, width: `${field.width * 100}%`, height: `${field.height * 100}%` }}
                className="absolute">
                <button type="button" data-place-field={field.id}
                  aria-label={`${typeLabel[field.type]} de ${signer?.name || 'signatário'}, página ${number}${field.required ? '' : ', opcional'}`}
                  aria-pressed={selected}
                  onPointerDown={event => fieldDown(event, field, surface())} onKeyDown={event => keyDown(event, field)} onFocus={() => onSelect(field.id)}
                  className={cn('flex size-full touch-none items-center justify-center overflow-hidden rounded-[3px] border-[1.5px] outline-none [container-type:size]',
                    signer?.hue.border ?? 'border-border-strong', signer?.hue.fill ?? 'bg-muted', field.required ? 'border-solid' : 'border-dashed',
                    selected ? 'cursor-move ring-2 ring-ring ring-offset-1' : 'cursor-pointer',
                    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1')}>
                  <span className={cn('block max-w-full truncate px-[3cqh] text-[min(46cqh,12.5px)] leading-none font-medium', signer?.hue.text)}>
                    {field.type === 'checkbox' ? '' : typeLabel[field.type]}
                  </span>
                </button>
                {selected && <span aria-hidden="true" onPointerDown={event => handleDown(event, field, surface())}
                  className={cn('absolute -right-1.5 -bottom-1.5 size-3.5 cursor-nwse-resize touch-none rounded-full border-2 border-background max-md:-right-2.5 max-md:-bottom-2.5 max-md:size-5', signer?.hue.dot ?? 'bg-foreground')} />}
              </div>;
            })}
            {drag?.kind === 'draw' && drag.page === number && armed && (Math.abs(drag.x - drag.startX) > 0.015 || Math.abs(drag.y - drag.startY) > 0.015) && <div aria-hidden="true"
              style={{ left: `${Math.min(drag.x, drag.startX) * 100}%`, top: `${Math.min(drag.y, drag.startY) * 100}%`, width: `${Math.abs(drag.x - drag.startX) * 100}%`, height: `${Math.abs(drag.y - drag.startY) * 100}%` }}
              className={cn('pointer-events-none absolute rounded-[3px] border-[1.5px] border-dashed', look.get(armed.signerId)?.hue.border, look.get(armed.signerId)?.hue.fill)} />}
          </div>
        </Page>
        <p className="text-center text-[12.5px] text-muted-foreground tabular-nums">Página {number} de {ratios.length}{onPage.length ? `, ${onPage.length} ${onPage.length === 1 ? 'campo' : 'campos'}` : ''}</p>
      </div>;
    })}
  </div>;
}
