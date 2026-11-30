'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EraserIcon, PencilLineIcon, TextBIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { checkTyped, dayToIso, fieldLabel, isoToDay, maskCpfCnpj, todayLabel, type FieldAnswer, type SignField } from './fields';
import { script } from './fonts';

/** Server limits for a drawn mark (`decodeSignaturePng`): a PNG up to 1 MiB and 2048 px a side. */
const MAX_PNG_BYTES = 1024 * 1024;
const MAX_PNG_SIDE = 2048;

const initialsOf = (name: string) => name.trim().split(/\s+/).filter(word => word.length > 2 || /^[A-ZÀ-Ý]/.test(word)).slice(0, 3).map(word => word[0]?.toUpperCase()).join('');

/** A drawn mark as the server takes it: the strokes cropped, scaled to fit 2048 px and a 1 MiB PNG. */
async function exportStrokes(canvas: HTMLCanvasElement, bounds: { minX: number; minY: number; maxX: number; maxY: number }) {
  const pad = 12;
  const sx = Math.max(0, Math.floor(bounds.minX - pad)), sy = Math.max(0, Math.floor(bounds.minY - pad));
  const sw = Math.min(canvas.width - sx, Math.ceil(bounds.maxX - bounds.minX + pad * 2));
  const sh = Math.min(canvas.height - sy, Math.ceil(bounds.maxY - bounds.minY + pad * 2));
  let scale = Math.min(1, MAX_PNG_SIDE / Math.max(sw, sh));
  for (let attempt = 0; attempt < 4; attempt++) {
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(sw * scale)); out.height = Math.max(1, Math.round(sh * scale));
    out.getContext('2d')?.drawImage(canvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
    const blob = await new Promise<Blob | null>(resolve => out.toBlob(resolve, 'image/png'));
    if (blob && blob.size <= MAX_PNG_BYTES) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
      return { pngBase64: btoa(binary), preview: out.toDataURL('image/png') };
    }
    scale /= 2;
  }
  throw new Error('A assinatura desenhada ficou grande demais. Desenhe de novo, com menos traços.');
}

/** A canvas the person draws on with a finger, a pen or the mouse. */
function DrawPad({ onChange, label }: { onChange: (canvas: HTMLCanvasElement | null, bounds: { minX: number; minY: number; maxX: number; maxY: number } | null) => void; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<{ x: number; y: number } | null>(null);
  const bounds = useRef<{ minX: number; minY: number; maxX: number; maxY: number } | null>(null);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const element = canvas.current; if (!element) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = element.getBoundingClientRect();
    element.width = Math.round(width * ratio); element.height = Math.round(height * ratio);
    const context = element.getContext('2d');
    // Ink on a white pad; the PNG keeps a transparent ground around the strokes.
    if (context) { context.lineCap = 'round'; context.lineJoin = 'round'; context.lineWidth = 2.6 * ratio; context.strokeStyle = '#121A26'; context.fillStyle = '#121A26'; }
  }, []);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const element = event.currentTarget, rect = element.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * (element.width / rect.width), y: (event.clientY - rect.top) * (element.height / rect.height) };
  };
  const grow = (x: number, y: number) => {
    const b = bounds.current;
    bounds.current = b ? { minX: Math.min(b.minX, x), minY: Math.min(b.minY, y), maxX: Math.max(b.maxX, x), maxY: Math.max(b.maxY, y) } : { minX: x, minY: y, maxX: x, maxY: y };
  };
  const clear = () => {
    const element = canvas.current; if (!element) return;
    element.getContext('2d')?.clearRect(0, 0, element.width, element.height);
    bounds.current = null; setEmpty(true); onChange(null, null);
  };

  return <div className="grid gap-2">
    <div className="relative">
      <canvas ref={canvas} role="img" aria-label={empty ? `${label}: área para desenhar, vazia` : `${label} desenhada`}
        className="block h-44 w-full touch-none rounded-lg border border-input bg-white sm:h-48"
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId);
          const p = point(event); drawing.current = p; grow(p.x, p.y);
          const context = event.currentTarget.getContext('2d');
          context?.beginPath(); context?.arc(p.x, p.y, context.lineWidth / 2, 0, Math.PI * 2); context?.fill();
        }}
        onPointerMove={event => {
          const from = drawing.current; if (!from) return;
          const to = point(event), context = event.currentTarget.getContext('2d');
          if (!context) return;
          context.beginPath(); context.moveTo(from.x, from.y); context.lineTo(to.x, to.y); context.stroke();
          drawing.current = to; grow(to.x, to.y);
        }}
        onPointerUp={event => {
          if (!drawing.current) return;
          drawing.current = null; setEmpty(false); onChange(event.currentTarget, bounds.current);
        }}
        onPointerCancel={() => { drawing.current = null; }} />
      {empty && <span aria-hidden="true" className="pointer-events-none absolute inset-x-6 bottom-10 border-b border-dashed border-border-strong" />}
      {empty && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-[13px] text-subtle-foreground">Desenhe aqui com o dedo ou o mouse</span>}
    </div>
    <Button type="button" variant="ghost" className="min-h-11 w-fit rounded-full text-muted-foreground" onClick={clear} disabled={empty}><EraserIcon className="size-4" />Limpar</Button>
  </div>;
}

/**
 * Adopting a signature or initials: typed (the name in the script the PDF uses) or drawn. Typing
 * comes first, so the keyboard alone completes it; drawing is one tab away.
 */
export function MarkDialog({ field, open, signerName, current, onOpenChange, onAdopt, onClosed }: {
  field: SignField | null; open: boolean; signerName: string; current?: FieldAnswer;
  onOpenChange: (open: boolean) => void; onAdopt: (answer: FieldAnswer) => void; onClosed?: () => void;
}) {
  // The content mounts on each opening, so the form starts from the field's current answer.
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-[560px]" onCloseAutoFocus={event => { if (onClosed) { event.preventDefault(); onClosed(); } }}>
      {field && <MarkForm field={field} signerName={signerName} current={current} onCancel={() => onOpenChange(false)} onAdopt={onAdopt} />}
    </DialogContent>
  </Dialog>;
}

function MarkForm({ field, signerName, current, onCancel, onAdopt }: {
  field: SignField; signerName: string; current?: FieldAnswer; onCancel: () => void; onAdopt: (answer: FieldAnswer) => void;
}) {
  const initials = field.type === 'initials';
  const label = initials ? 'Rubrica' : 'Assinatura';
  const [mode, setMode] = useState<'typed' | 'drawn'>(current?.kind === 'drawn' ? 'drawn' : 'typed');
  const [typed, setTyped] = useState(current?.kind === 'text' ? current.value : initials ? initialsOf(signerName) : signerName);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const drawn = useRef<{ canvas: HTMLCanvasElement; bounds: { minX: number; minY: number; maxX: number; maxY: number } } | null>(null);
  const [hasDrawing, setHasDrawing] = useState(false);
  const inputId = useId();

  async function adopt(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (mode === 'typed') {
      const checked = checkTyped(field.type, typed);
      if (!checked.ok) { setError(checked.message); return; }
      onAdopt({ kind: 'text', value: checked.value });
      return;
    }
    if (!drawn.current) { setError(`Desenhe a ${label.toLowerCase()} na área acima.`); return; }
    setBusy(true);
    try { onAdopt({ kind: 'drawn', ...await exportStrokes(drawn.current.canvas, drawn.current.bounds) }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível usar o desenho.'); }
    finally { setBusy(false); }
  }

  return <form onSubmit={event => void adopt(event)} className="grid gap-5" noValidate>
    <DialogHeader>
      <DialogTitle>Sua {label.toLowerCase()}</DialogTitle>
      <DialogDescription>Vale para todos os campos de {label.toLowerCase()} deste documento.</DialogDescription>
    </DialogHeader>
    <div role="radiogroup" aria-label="Como assinar" className="flex gap-2">
      {([['typed', 'Digitar', TextBIcon], ['drawn', 'Desenhar', PencilLineIcon]] as const).map(([value, text, Icon]) =>
        <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => { setMode(value); setError(''); }}
          className={cn('inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[14px] outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring',
            mode === value ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground hover:bg-selected')}>
          <Icon className="size-4" />{text}
        </button>)}
    </div>
    {mode === 'typed' ? <div className="grid gap-3">
      <label htmlFor={inputId} className="text-xs text-muted-foreground">{initials ? 'Suas iniciais' : 'Seu nome completo'}</label>
      <Input id={inputId} autoFocus className="min-h-11 text-[16px]" autoComplete={initials ? 'off' : 'name'} autoCapitalize="words" maxLength={initials ? 8 : 160}
        value={typed} onChange={event => setTyped(event.target.value)} aria-invalid={Boolean(error) || undefined} />
      <div aria-hidden="true" className="grid min-h-28 place-items-center overflow-hidden rounded-lg border border-dashed border-border-strong bg-white px-4">
        <span className={cn(script.className, 'max-w-full truncate text-[44px] leading-tight text-foreground sm:text-[52px]')}>{typed.trim() || ' '}</span>
      </div>
    </div>
      : <DrawPad label={label} onChange={(canvas, bounds) => { drawn.current = canvas && bounds ? { canvas, bounds } : null; setHasDrawing(Boolean(canvas)); setError(''); }} />}
    {error && <p role="alert" className="text-[13.5px] text-destructive">{error}</p>}
    <DialogFooter className="gap-2 sm:justify-start">
      <Button type="submit" className="min-h-11 rounded-full" disabled={busy || (mode === 'drawn' && !hasDrawing)}>{busy ? 'Preparando…' : `Usar esta ${label.toLowerCase()}`}</Button>
      <Button type="button" variant="ghost" className="min-h-11 rounded-full" onClick={onCancel}>Cancelar</Button>
    </DialogFooter>
  </form>;
}

const placeholders: Partial<Record<SignField['type'], string>> = { cpf_cnpj: '000.000.000-00', oab: '123456/PE', number: '0', date: 'dd/mm/aaaa' };

/** The other typed fields: a 44px input with the right keyboard, mask and check, outside the small box on the page. */
export function ValueDialog({ field, open, signerName, current, onOpenChange, onSave, onClosed }: {
  field: SignField | null; open: boolean; signerName: string; current?: string | null;
  onOpenChange: (open: boolean) => void; onSave: (value: string) => void; onClosed?: () => void;
}) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-[480px]" onCloseAutoFocus={event => { if (onClosed) { event.preventDefault(); onClosed(); } }}>
      {field && <ValueForm field={field} signerName={signerName} current={current} onCancel={() => onOpenChange(false)} onSave={onSave} />}
    </DialogContent>
  </Dialog>;
}

function ValueForm({ field, signerName, current, onCancel, onSave }: {
  field: SignField; signerName: string; current?: string | null; onCancel: () => void; onSave: (value: string) => void;
}) {
  const type = field.type;
  const [value, setValue] = useState(current ?? (type === 'name' ? signerName : type === 'date' ? todayLabel() : ''));
  const [error, setError] = useState('');
  const inputId = useId();

  function save(event: React.FormEvent) {
    event.preventDefault();
    const checked = checkTyped(type, value);
    if (!checked.ok) { setError(checked.message); return; }
    onSave(checked.value);
  }

  const label = fieldLabel[type];
  const common = { id: inputId, autoFocus: true, className: 'min-h-11 text-[16px]', 'aria-invalid': Boolean(error) || undefined, 'aria-describedby': error ? `${inputId}-error` : undefined };
  return <form onSubmit={save} className="grid gap-5" noValidate>
    <DialogHeader>
      <DialogTitle>{label}</DialogTitle>
      <DialogDescription>{field.required ? 'Campo obrigatório.' : 'Campo opcional.'}</DialogDescription>
    </DialogHeader>
    <div className="grid gap-1.5">
      <label htmlFor={inputId} className="text-xs text-muted-foreground">{label}</label>
      {type === 'date' ? <Input {...common} type="date" value={dayToIso(value)} onChange={event => setValue(isoToDay(event.target.value))} />
        : type === 'text' || type === 'dropdown' ? <Textarea {...common} className="min-h-24 text-[16px]" maxLength={300} value={value} onChange={event => setValue(event.target.value)} />
        : <Input {...common} placeholder={placeholders[type]} maxLength={type === 'cpf_cnpj' ? 18 : type === 'name' ? 160 : 40}
          inputMode={type === 'cpf_cnpj' ? 'numeric' : type === 'number' ? 'decimal' : 'text'}
          autoComplete={type === 'name' ? 'name' : 'off'} autoCapitalize={type === 'name' ? 'words' : type === 'oab' ? 'characters' : 'off'}
          value={value} onChange={event => setValue(type === 'cpf_cnpj' ? maskCpfCnpj(event.target.value) : event.target.value)} />}
      {error && <p id={`${inputId}-error`} role="alert" className="text-[13.5px] text-destructive">{error}</p>}
    </div>
    <DialogFooter className="gap-2 sm:justify-start">
      <Button type="submit" className="min-h-11 rounded-full">Salvar</Button>
      <Button type="button" variant="ghost" className="min-h-11 rounded-full" onClick={onCancel}>Cancelar</Button>
    </DialogFooter>
  </form>;
}

/** Declining asks why, in up to 300 characters; the office reads the reason. */
export function DeclineDialog({ open, onOpenChange, onDecline, pending, error }: {
  open: boolean; onOpenChange: (open: boolean) => void; onDecline: (reason: string) => void; pending: boolean; error: string;
}) {
  return <Dialog open={open} onOpenChange={next => { if (!pending) onOpenChange(next); }}>
    <DialogContent className="sm:max-w-[480px]">
      <DeclineForm pending={pending} error={error} onDecline={onDecline} onCancel={() => onOpenChange(false)} />
    </DialogContent>
  </Dialog>;
}

function DeclineForm({ pending, error, onDecline, onCancel }: { pending: boolean; error: string; onDecline: (reason: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  const id = useId();
  const trimmed = reason.trim();
  return <form onSubmit={event => { event.preventDefault(); if (trimmed) onDecline(trimmed); }} className="grid gap-5">
    <DialogHeader>
      <DialogTitle>Recusar assinatura</DialogTitle>
      <DialogDescription>O documento fica encerrado e o escritório recebe o motivo.</DialogDescription>
    </DialogHeader>
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs text-muted-foreground">Motivo</label>
      <Textarea id={id} autoFocus required maxLength={300} className="min-h-24 text-[16px]" value={reason} onChange={event => setReason(event.target.value)} />
      <span className="text-right text-[12.5px] text-muted-foreground tabular-nums" aria-live="polite">{reason.length}/300</span>
    </div>
    {error && <p role="alert" className="text-[13.5px] text-destructive">{error}</p>}
    <DialogFooter className="gap-2 sm:justify-start">
      <Button type="submit" variant="destructive" className="min-h-11 rounded-full" disabled={!trimmed || pending}>{pending ? 'Recusando…' : 'Recusar'}</Button>
      <Button type="button" variant="ghost" className="min-h-11 rounded-full" disabled={pending} onClick={onCancel}>Voltar</Button>
    </DialogFooter>
  </form>;
}
