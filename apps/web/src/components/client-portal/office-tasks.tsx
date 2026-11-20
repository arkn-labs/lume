'use client';
import { useRef, useState } from 'react';
import { type PortalTask } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { CanvasRow } from '@/components/canvas/canvas-page';
import { EmptyRows } from '@/components/agenda-rows';
import { Failure, Field } from '@/components/honorarios/fields';
import { dateTime, dayLabel, portalLink, portalMutation, useAction } from './client';
import { WhatsAppButton, whatsappText, type PortalContact } from './whatsapp';

const stateWords = { open: 'Aberta', done: 'Feita pelo cliente', cancelled: 'Cancelada' } as const;

/** Tasks ("pendências") the lawyer asks of the client, with their state and the files the client attached. */
export function TasksPanel({ clientId, accessId, contact, tasks, reload }: { clientId: string; accessId: string | null; contact: PortalContact; tasks: PortalTask[]; reload: () => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueOn, setDueOn] = useState('');
  const [wantsFile, setWantsFile] = useState(false);
  const attempt = useRef(crypto.randomUUID());
  const create = useAction();
  const change = useAction();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    await create.run(async () => {
      await portalMutation('create-task', { clientId, title, description, ...(dueOn ? { dueOn } : {}), wantsFile, idempotencyKey: attempt.current });
      setTitle(''); setDescription(''); setDueOn(''); setWantsFile(false); attempt.current = crypto.randomUUID(); reload();
      return 'Pendência enviada ao cliente.';
    });
  }
  // A task's own link: the portal opens on it, after the code when the client is signed out.
  const taskLink = (task: PortalTask) => accessId && task.state === 'open' && typeof window !== 'undefined'
    ? `${window.location.origin}/client${portalLink(accessId, { kind: 'task', id: task.id })}` : null;
  const copy = (link: string) => void change.run(async () => { await navigator.clipboard.writeText(link); return 'Link copiado.'; });
  const move = (operation: 'cancel-task' | 'reopen-task', task: PortalTask, done: string) =>
    void change.run(async () => { await portalMutation(operation, { clientId, taskId: task.id, version: task.version }); reload(); return done; });

  return <div className="flex min-w-0 flex-col gap-8">
    <form className="flex max-w-2xl flex-col gap-4" onSubmit={event => void submit(event)}>
      <h3 className="text-[15px] font-medium">Pedir uma providência ao cliente</h3>
      <Field label="O que o cliente precisa fazer">{id => <Input id={id} className="max-md:h-11" required maxLength={160} placeholder="Ex.: enviar RG e comprovante de endereço" value={title} disabled={create.pending} onChange={event => setTitle(event.target.value)} />}</Field>
      <Field label="Detalhes (opcional)">{id => <Textarea id={id} rows={2} maxLength={2000} value={description} disabled={create.pending} onChange={event => setDescription(event.target.value)} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Prazo (opcional)">{id => <Input id={id} className="max-md:h-11" type="date" value={dueOn} disabled={create.pending} onChange={event => setDueOn(event.target.value)} />}</Field>
        <label className="flex min-h-11 cursor-pointer items-end gap-3 pb-1.5 text-[14.5px] md:text-sm">
          <input type="checkbox" className="mb-1 size-4 shrink-0 accent-foreground" checked={wantsFile} disabled={create.pending} onChange={event => setWantsFile(event.target.checked)} />
          <span>Pedir um arquivo anexado</span>
        </label>
      </div>
      <Button type="submit" className="self-start" disabled={create.pending || !title.trim()}>{create.pending ? 'Enviando…' : 'Enviar pendência'}</Button>
      <Failure message={create.error} />{create.notice && <p role="status" className="text-[13.5px]">{create.notice}</p>}
    </form>

    <section aria-label="Pendências do cliente" className="flex min-w-0 flex-col gap-2">
      <h3 className="text-[15px] font-medium">Pendências</h3>
      {tasks.length ? <div className="flex flex-col gap-1">{tasks.map(task => <div key={task.id} className="flex min-w-0 flex-col">
        <CanvasRow stacked title={task.title} urgent={task.overdue} meta={task.dueOn ? dayLabel(task.dueOn) : undefined}
          detail={task.description ?? (task.wantsFile ? 'Pede um arquivo anexado' : undefined)}
          status={task.state === 'open' && task.overdue ? 'Atrasada' : task.state === 'done' && task.doneAt ? `${stateWords.done} em ${dateTime(task.doneAt)}` : stateWords[task.state]} />
        {task.files.length > 0 && <p className="flex flex-wrap gap-x-4 pb-1 text-[13px]">{task.files.map(file => <a key={file.id} href={file.url} className="inline-flex min-h-11 items-center break-all underline decoration-border-strong underline-offset-4 md:min-h-7">{file.name}</a>)}</p>}
        <div className="flex flex-wrap gap-1 pb-2">
          <TaskShare link={taskLink(task)} contact={contact} title={task.title} disabled={change.pending} onCopy={copy} />
          {task.state === 'open' && <Button variant="ghost" size="sm" disabled={change.pending} onClick={() => move('cancel-task', task, 'Pendência cancelada.')}>Cancelar pendência</Button>}
          {task.state === 'done' && <Button variant="ghost" size="sm" disabled={change.pending} onClick={() => move('reopen-task', task, 'Pendência reaberta.')}>Reabrir</Button>}
          {task.state === 'cancelled' && <Button variant="ghost" size="sm" disabled={change.pending} onClick={() => move('reopen-task', task, 'Pendência reaberta.')}>Pedir de novo</Button>}
        </div>
      </div>)}</div> : <EmptyRows>Nenhuma pendência pedida a este cliente.</EmptyRows>}
      <Failure message={change.error} />{change.notice && <p role="status" className="text-[13.5px]">{change.notice}</p>}
    </section>
  </div>;
}

function TaskShare({ link, contact, title, disabled, onCopy }: { link: string | null; contact: PortalContact; title: string; disabled: boolean; onCopy: (link: string) => void }) {
  if (!link) return null;
  return <>
    <WhatsAppButton variant="ghost" size="sm" contact={contact} text={whatsappText.task(contact, title, link)} />
    <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onCopy(link)}>Copiar link</Button>
  </>;
}
