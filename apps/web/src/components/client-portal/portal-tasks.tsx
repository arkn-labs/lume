'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { type PortalTask } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { Failure } from '@/components/honorarios/fields';
import { CameraIcon, CheckCircleIcon, CircleNotchIcon, FileIcon, UploadSimpleIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { MAX_UPLOAD_BYTES, UPLOAD_ACCEPT, dueLabel, portalCall, portalPost, toneClass, useAction, whenLabel } from './client';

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
export function Uploader({ base, taskId, installmentId, multiple = true, disabled, onSent, label = 'Escolher arquivo' }: {
  base: string; taskId?: string; installmentId?: string; multiple?: boolean; disabled?: boolean;
  onSent: (count: number) => Promise<string | void> | string | void; label?: string;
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
      <Button type="button" className="min-h-11 rounded-full sm:hidden" disabled={busy} aria-describedby={hint} onClick={() => camera.current?.click()}>
        <CameraIcon className="size-4" />Tirar foto
      </Button>
      <Button type="button" variant="outline" className="min-h-11 rounded-full max-sm:flex-1 sm:bg-primary sm:text-primary-foreground sm:hover:bg-primary/90" disabled={busy} aria-describedby={hint} onClick={() => picker.current?.click()}>
        <UploadSimpleIcon className="size-4" />{label}
      </Button>
    </div>
    <p id={hint} className="text-[13px] text-muted-foreground">PDF, DOCX, PNG ou JPG, até 20 MB{multiple ? '. Pode escolher vários.' : '.'}</p>
    {progress && <p role="status" className="flex items-center gap-2 text-[14px]"><CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" />{progress}</p>}
    <Failure message={action.error} />
    {action.error && left.length > 0 && <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={busy} onClick={() => void send(queue)}>Tentar de novo</Button>
      <span className="text-[13px] text-muted-foreground">{left.length === queue.length ? 'Nada foi enviado ainda.' : `Falta enviar ${left.length} de ${queue.length}.`}</span>
    </div>}
    {action.notice && <p role="status" className="flex items-center gap-2 text-[14px] text-success-ink"><CheckCircleIcon className="size-4" />{action.notice}</p>}
  </div>;
}

/**
 * One request of the office. When it asks for a file, sending the files completes it: the client
 * never has to remember a second button. Otherwise "Já fiz" completes it.
 */
export function TaskView({ base, task, reload, headingRef }: { base: string; task: PortalTask; reload: () => void; headingRef: React.Ref<HTMLHeadingElement> }) {
  const [justDone, setJustDone] = useState(false);
  const action = useAction();
  const doneRef = useRef<HTMLParagraphElement>(null);
  const due = task.dueOn ? dueLabel(task.dueOn) : null;
  const done = justDone || task.state === 'done';
  useEffect(() => { if (justDone) doneRef.current?.focus(); }, [justDone]);

  const complete = () => portalPost(`${base}/tasks/${encodeURIComponent(task.id)}`, {});
  async function afterUpload() {
    reload();
    if (!task.wantsFile) return 'Enviado ao escritório.';
    await complete();
    setJustDone(true); reload();
  }

  return <article className="grid min-w-0 gap-6" aria-labelledby={`task-${task.id}`}>
    <header className="grid gap-2">
      <h2 id={`task-${task.id}`} ref={headingRef} tabIndex={-1} className="break-words text-[26px] leading-tight font-normal tracking-[-0.02em] outline-none md:text-[30px]">{task.title}</h2>
      {done ? <p className={cn('text-[13.5px]', toneClass.done)}>Feito{task.doneAt ? ` ${whenLabel(task.doneAt)}` : ''}</p>
        : due ? <p className={cn('text-[13.5px]', toneClass[due.tone])}>{due.text}</p> : null}
    </header>
    {task.description && <p className="max-w-[60ch] break-words whitespace-pre-wrap text-[16px] leading-relaxed">{task.description}</p>}
    {task.files.length > 0 && <ul className="grid gap-1" aria-label="Arquivos enviados">
      {task.files.map(file => <li key={file.id}><a href={file.url} className="inline-flex min-h-11 items-center gap-2 break-all text-[15px] underline-offset-4 hover:underline"><FileIcon className="size-4 shrink-0 text-muted-foreground" />{file.name}</a></li>)}
    </ul>}
    {done ? <p ref={doneRef} tabIndex={-1} role="status" className="flex items-center gap-2 text-[17px] text-success-ink outline-none"><CheckCircleIcon className="size-5" weight="fill" />Enviado. O escritório vai conferir.</p>
      : task.wantsFile ? <div className="grid gap-5">
        <Uploader base={base} taskId={task.id} onSent={afterUpload} />
        {/* Files sent before (or a completion that failed): one button finishes the request. */}
        {task.files.length > 0 && <div className="grid gap-3">
          <Button variant="outline" className="min-h-11 w-fit rounded-full" disabled={action.pending}
            onClick={() => void action.run(async () => { await complete(); setJustDone(true); reload(); })}>{action.pending ? 'Concluindo…' : 'Concluir com estes arquivos'}</Button>
          <Failure message={action.error} />
        </div>}
      </div>
      : <div className="grid gap-5">
        <div className="flex flex-wrap items-center gap-3">
          <Button className="min-h-11 rounded-full" disabled={action.pending}
            onClick={() => void action.run(async () => { await complete(); setJustDone(true); reload(); })}>{action.pending ? 'Salvando…' : 'Já fiz'}</Button>
        </div>
        <Failure message={action.error} />
        <details className="group text-[14px]">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground underline-offset-4 hover:underline">Anexar um arquivo</summary>
          <div className="pt-3"><Uploader base={base} taskId={task.id} onSent={afterUpload} /></div>
        </details>
      </div>}
  </article>;
}
