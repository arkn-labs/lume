'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { type PortalTask } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { Failure } from '@/components/honorarios/fields';
import { CameraIcon, CheckCircleIcon, CircleIcon, CircleNotchIcon, FileIcon, UploadSimpleIcon } from '@/components/ui/icons';
import { textAction } from '@/components/canvas/canvas-controls';
import { cn } from '@/lib/utils';
import { MAX_UPLOAD_BYTES, UPLOAD_ACCEPT, dueLabel, itemTitle, portalCall, portalPost, toneClass, useAction, whenLabel } from './client';

const extensions: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'application/pdf': '.pdf' };
/** A camera photo may come without an extension; the server reads the type from the name. */
function named(file: File) {
  if (/\.[a-z0-9]{2,5}$/i.test(file.name) || !extensions[file.type]) return file;
  return new File([file], `${file.name || 'foto'}${extensions[file.type]}`, { type: file.type });
}

/**
 * Sends files to the office in one step: "Tirar foto" opens the phone's camera, "Escolher arquivo"
 * the files. Each file keeps its own idempotency key until it is accepted, so a retry after a
 * failure sends only what is missing and never twice. `onSent` runs once everything arrived.
 */
export function Uploader({ base, taskId, itemId, installmentId, multiple = true, disabled, onSent, label = 'Escolher arquivo', target, lead = true }: {
  base: string; taskId?: string; itemId?: string; installmentId?: string; multiple?: boolean; disabled?: boolean;
  onSent: (count: number) => Promise<string | void> | string | void; label?: string;
  /** What the files are for, in the buttons' accessible names when there are several uploaders ("RG"). */
  target?: string;
  /**
   * Whether sending is the view's one ink action: "Tirar foto" on a phone, "Escolher arquivo" on a
   * computer. Off where something else leads (the boleto of a charge, an earlier item of a checklist).
   */
  lead?: boolean;
}) {
  const [queue, setQueue] = useState<{ file: File; key: string; sent: boolean }[]>([]);
  const [progress, setProgress] = useState('');
  const action = useAction();
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const hint = useId();

  async function send(items: { file: File; key: string; sent: boolean }[]) {
    const tooBig = items.find(item => item.file.size > MAX_UPLOAD_BYTES);
    if (tooBig) { action.setError(`${tooBig.file.name} passa de 20 MB. Escolha outro.`); return; }
    setQueue(items);
    await action.run(async () => {
      const total = items.length;
      for (const [index, item] of items.entries()) {
        if (item.sent) continue;
        setProgress(total > 1 ? `Enviando ${index + 1} de ${total}…` : 'Enviando…');
        const form = new FormData();
        form.set('file', item.file); form.set('idempotencyKey', item.key);
        if (taskId) form.set('taskId', taskId);
        if (itemId) form.set('itemId', itemId);
        if (installmentId) form.set('installmentId', installmentId);
        await portalCall(`${base}/files`, { method: 'POST', body: form });
        item.sent = true;
      }
      const done = await onSent(total);
      setQueue([]);
      return done;
    }).finally(() => setProgress(''));
  }

  function choose(list: FileList | null, input: HTMLInputElement | null) {
    const files = Array.from(list ?? []).map(named);
    if (input) input.value = '';
    if (files.length) void send(files.map(file => ({ file, key: crypto.randomUUID(), sent: false })));
  }

  const busy = disabled || action.pending;
  const left = queue.filter(item => !item.sent);
  return <div className="grid min-w-0 gap-3">
    <div className="flex flex-wrap gap-3">
      {/* `capture` opens the rear camera on a phone; a computer shows its file dialog. JPEG keeps iOS from sending HEIC. */}
      <input ref={camera} type="file" accept="image/jpeg,image/png" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={event => choose(event.target.files, event.target)} />
      <input ref={picker} type="file" accept={UPLOAD_ACCEPT} multiple={multiple} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={event => choose(event.target.files, event.target)} />
      <Button type="button" variant={lead ? 'default' : 'outline'} className="max-sm:flex-1 sm:hidden" disabled={busy} aria-describedby={hint} aria-label={target ? `Tirar foto: ${target}` : undefined} onClick={() => camera.current?.click()}>
        <CameraIcon aria-hidden="true" className="size-4" />Tirar foto
      </Button>
      {/* On a phone the camera leads and the files are the second way; on a computer the files lead. */}
      <Button type="button" variant="outline" className={cn('max-sm:flex-1', lead && 'sm:border-transparent sm:bg-primary sm:text-primary-foreground sm:hover:bg-primary/85 sm:active:bg-primary/75')} disabled={busy} aria-describedby={hint} aria-label={target ? `${label}: ${target}` : undefined} onClick={() => picker.current?.click()}>
        <UploadSimpleIcon aria-hidden="true" className="size-4" />{label}
      </Button>
    </div>
    <p id={hint} className="text-[13px] text-muted-foreground">PDF, DOCX, PNG ou JPG, até 20 MB{multiple ? '. Pode escolher vários.' : '.'}</p>
    {progress && <p role="status" className="flex items-center gap-2 text-[14px]"><CircleNotchIcon aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />{progress}</p>}
    <Failure message={action.error} />
    {action.error && left.length > 0 && <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" disabled={busy} onClick={() => void send(queue)}>Tentar de novo</Button>
      <span className="text-[13px] text-muted-foreground">{left.length === queue.length ? 'Nada foi enviado ainda.' : `Falta enviar ${left.length} de ${queue.length}.`}</span>
    </div>}
    {action.notice && <p role="status" className="flex items-center gap-2 text-[14px] text-success-ink"><CheckCircleIcon className="size-4" />{action.notice}</p>}
  </div>;
}

type Item = PortalTask['items'][number];

/** A file the client sent: its name as a text action that downloads it. */
function FileLink({ file }: { file: { url: string; name: string } }) {
  return <a href={file.url} className={cn(textAction, 'min-h-11 max-w-full gap-2 text-[14.5px] font-normal md:min-h-9')}>
    <FileIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 [overflow-wrap:anywhere]">{file.name}</span>
  </a>;
}

/** An item as the client reads it, in its color. */
function itemState(item: Item, open: boolean): { text: string; tone: keyof typeof toneClass } {
  if (item.state === 'accepted') return { text: 'Conferido', tone: 'done' };
  if (item.state === 'submitted') return { text: 'Enviado', tone: 'done' };
  if (item.state === 'returned') return { text: item.returnReason ? `O escritório pediu de novo: ${item.returnReason}` : 'O escritório pediu de novo', tone: 'late' };
  return { text: open ? 'Falta enviar' : 'Não enviado', tone: open ? 'pending' : 'quiet' };
}

/**
 * One request of the office. A checklist sends a file per item, and the last item sent completes
 * the request on the server. Without one, sending the files completes it when it asks for a file,
 * and "Já fiz" otherwise. A request the office returned says why at the top, in red.
 */
export function TaskView({ base, task, reload, headingRef }: { base: string; task: PortalTask; reload: () => void; headingRef: React.Ref<HTMLHeadingElement> }) {
  const [justDone, setJustDone] = useState(false);
  const action = useAction();
  const doneRef = useRef<HTMLParagraphElement>(null);
  const due = task.dueOn ? dueLabel(task.dueOn) : null;
  const done = justDone || task.state === 'done';
  const open = task.state === 'open';
  const current = task.files.filter(file => file.currentSubmission);
  const firstSendable = open ? task.items.find(item => item.state === 'pending' || item.state === 'returned') : undefined;
  const returnedItems = task.items.filter(item => item.state === 'returned').length;
  const returned = open && task.reviewState === 'returned'
    ? task.returnReason ? `O escritório pediu de novo: ${task.returnReason}`
      : returnedItems ? `O escritório pediu de novo ${returnedItems === 1 ? '1 item' : `${returnedItems} itens`}.` : 'O escritório pediu de novo.'
    : null;
  // The last item's upload completes the request on the server: the view turns done after the reload.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) { setWasOpen(open); if (wasOpen && task.state === 'done') setJustDone(true); }
  useEffect(() => { if (justDone) doneRef.current?.focus(); }, [justDone]);
  // An item's uploader goes away once the item counts as sent; focus moves to that item's state, so the
  // keyboard does not fall back to the page. The request's own "done" line takes it when it was the last.
  const sentItem = useRef<string | null>(null);
  useEffect(() => {
    const id = sentItem.current;
    if (!id || justDone) return;
    const item = task.items.find(row => row.id === id);
    if (item && item.state !== 'pending' && item.state !== 'returned') {
      document.getElementById(`task-item-state-${id}`)?.focus();
      sentItem.current = null;
    }
  }, [task.items, justDone]);

  const complete = () => portalPost(`${base}/tasks/${encodeURIComponent(task.id)}`, {});
  async function afterUpload() {
    reload();
    if (!task.wantsFile) return 'Enviado ao escritório.';
    await complete();
    setJustDone(true); reload();
  }

  return <article className="grid min-w-0 gap-6" aria-labelledby={`task-${task.id}`}>
    <header className="grid gap-2">
      <h2 id={`task-${task.id}`} ref={headingRef} tabIndex={-1} className={itemTitle}>{task.title}</h2>
      {returned ? <p className={cn('max-w-[60ch] break-words text-[15px]', toneClass.late)}>{returned}</p>
        : done ? <p className={cn('text-[13.5px]', toneClass.done)}>{task.reviewState === 'accepted' ? 'Conferido pelo escritório' : `Feito${task.doneAt ? ` ${whenLabel(task.doneAt)}` : ''}`}</p>
        : due ? <p className={cn('text-[13.5px]', toneClass[due.tone])}>{due.text}</p> : null}
      {returned && due && <p className={cn('text-[13.5px]', toneClass[due.tone])}>{due.text}</p>}
    </header>
    {task.description && <p className="max-w-[60ch] break-words whitespace-pre-wrap text-[16px] leading-relaxed">{task.description}</p>}

    {task.items.length > 0 ? <ol className="grid gap-7" aria-label="Itens do pedido">
      {task.items.map(item => {
        const state = itemState(item, open);
        const sendable = open && (item.state === 'pending' || item.state === 'returned');
        // Only the first item still to send leads with ink; the others wait their turn in outline.
        const first = sendable && item.id === firstSendable?.id;
        const Mark = item.state === 'submitted' || item.state === 'accepted' ? CheckCircleIcon : CircleIcon;
        return <li key={item.id} className="grid min-w-0 gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <Mark aria-hidden="true" weight={item.state === 'submitted' || item.state === 'accepted' ? 'fill' : 'regular'}
              className={cn('mt-1 size-5 shrink-0', item.state === 'returned' ? 'text-destructive' : item.state === 'pending' ? 'text-muted-foreground' : 'text-success-ink')} />
            <div className="grid min-w-0 gap-0.5">
              <h3 className="break-words text-[17px] font-normal">{item.title}</h3>
              <p id={`task-item-state-${item.id}`} tabIndex={-1} className={cn('break-words text-[13.5px] outline-none', toneClass[state.tone])}>{state.text}</p>
            </div>
          </div>
          {item.files.some(file => file.currentSubmission) && <ul className="grid gap-1 pl-8" aria-label={`Arquivos de ${item.title}`}>
            {item.files.filter(file => file.currentSubmission).map(file => <li key={file.id}><FileLink file={file} /></li>)}
          </ul>}
          {sendable && <div className="pl-8"><Uploader base={base} taskId={task.id} itemId={item.id} target={item.title} lead={first} onSent={() => { sentItem.current = item.id; reload(); return 'Enviado.'; }} /></div>}
        </li>;
      })}
    </ol>
    : current.length > 0 && <ul className="grid gap-1" aria-label="Arquivos enviados">
      {current.map(file => <li key={file.id}><FileLink file={file} /></li>)}
    </ul>}

    {done ? <p ref={doneRef} tabIndex={-1} role="status" className="flex items-center gap-2 text-[17px] text-success-ink outline-none"><CheckCircleIcon className="size-5" weight="fill" />{task.reviewState === 'accepted' ? 'O escritório conferiu.' : 'Enviado. O escritório vai conferir.'}</p>
      : task.items.length > 0 ? null
      : task.wantsFile ? <div className="grid gap-5">
        <Uploader base={base} taskId={task.id} onSent={afterUpload} />
        {/* Files sent before (or a completion that failed): one button finishes the request. */}
        {current.length > 0 && <div className="grid gap-3">
          <Button variant="outline" className="w-fit" disabled={action.pending}
            onClick={() => void action.run(async () => { await complete(); setJustDone(true); reload(); })}>{action.pending ? 'Concluindo…' : 'Concluir com estes arquivos'}</Button>
          <Failure message={action.error} />
        </div>}
      </div>
      : <div className="grid gap-5">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" disabled={action.pending}
            onClick={() => void action.run(async () => { await complete(); setJustDone(true); reload(); })}>{action.pending ? 'Salvando…' : 'Já fiz'}</Button>
        </div>
        <Failure message={action.error} />
        <details className="group text-[14px]">
          <summary className={cn(textAction, 'w-fit cursor-pointer list-none text-[14px] md:min-h-9 [&::-webkit-details-marker]:hidden')}>Anexar um arquivo</summary>
          {/* "Já fiz" leads here; the files are a second way. */}
          <div className="pt-3"><Uploader base={base} taskId={task.id} lead={false} onSent={afterUpload} /></div>
        </details>
      </div>}
  </article>;
}
