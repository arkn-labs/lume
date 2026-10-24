'use client';
import { useRef, useState } from 'react';
import { type PortalTask } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Failure, Field } from '@/components/honorarios/fields';
import { dateTime, dayLabel, portalCall, portalPost, useAction } from './client';

/** What the office asked of the client. The client marks a task as done and may attach files to it. */
export function PortalTasks({ accessId, tasks, reload, className }: { accessId: string; tasks: PortalTask[]; reload: () => void; className: string }) {
  const open = tasks.filter(task => task.state === 'open');
  const done = tasks.filter(task => task.state === 'done');
  return <section aria-labelledby="portal-tasks" className={className}>
    <h2 id="portal-tasks" className="border-b pb-4 text-[19px] font-medium tracking-[-0.015em]">Pendências</h2>
    {open.length ? <div className="divide-y">{open.map(task => <TaskItem key={task.id} accessId={accessId} task={task} reload={reload} />)}</div>
      : <p className="py-6 text-sm text-muted-foreground">Nenhuma pendência no momento. Quando o escritório pedir algo, aparece aqui.</p>}
    {done.length > 0 && <div className="border-t pt-4">
      <h3 className="pb-1 text-[15px] font-medium">Concluídas</h3>
      <div className="divide-y">{done.map(task => <div key={task.id} className="min-w-0 py-3"><p className="break-words text-[15px]">{task.title}</p>
        <p className="text-xs text-muted-foreground">Marcada como feita em {task.doneAt ? dateTime(task.doneAt) : ''}{task.files.length ? ` · ${task.files.length} ${task.files.length === 1 ? 'arquivo' : 'arquivos'}` : ''}</p></div>)}</div>
    </div>}
  </section>;
}

function TaskItem({ accessId, task, reload }: { accessId: string; task: PortalTask; reload: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const attempt = useRef(crypto.randomUUID());
  const input = useRef<HTMLInputElement>(null);
  const action = useAction();
  const base = `/api/client-portal/${encodeURIComponent(accessId)}`;
  async function attach(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    await action.run(async () => {
      const form = new FormData(); form.set('file', file); form.set('idempotencyKey', attempt.current); form.set('taskId', task.id);
      await portalCall(`${base}/files`, { method: 'POST', body: form });
      setFile(null); if (input.current) input.current.value = ''; attempt.current = crypto.randomUUID(); reload();
      return 'Arquivo enviado ao escritório.';
    });
  }
  return <div className="grid min-w-0 gap-3 py-5">
    <div className="min-w-0">
      <h3 className="break-words text-[15px] font-medium">{task.title}</h3>
      <p className={task.overdue ? 'text-xs font-medium' : 'text-xs text-muted-foreground'}>{task.dueOn ? `${task.overdue ? 'Venceu em' : 'Prazo:'} ${dayLabel(task.dueOn)}` : 'Sem prazo'}{task.wantsFile ? ' · pede um arquivo anexado' : ''}</p>
      {task.description && <p className="mt-2 break-words whitespace-pre-wrap text-sm text-muted-foreground">{task.description}</p>}
    </div>
    {task.files.length > 0 && <p className="flex flex-wrap gap-x-4 text-sm">{task.files.map(item => <a key={item.id} href={item.url} className="inline-flex min-h-11 items-center break-all underline underline-offset-4">{item.name}</a>)}</p>}
    <form onSubmit={event => void attach(event)} className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <Field label="Anexar arquivo (PDF, DOCX, PNG ou JPG, até 20 MB)">{id => <Input id={id} ref={input} className="min-h-11" type="file" accept=".pdf,.docx,.png,.jpg,.jpeg" disabled={action.pending}
        onChange={event => { setFile(event.target.files?.[0] ?? null); attempt.current = crypto.randomUUID(); }} />}</Field>
      <Button type="submit" variant="outline" className="min-h-11 rounded-full" disabled={action.pending || !file}>{action.pending ? 'Enviando…' : 'Enviar arquivo'}</Button>
    </form>
    <div>
      <Button className="min-h-11 rounded-full" disabled={action.pending || (task.wantsFile && !task.files.length)}
        onClick={() => void action.run(async () => { await portalPost(`${base}/tasks/${encodeURIComponent(task.id)}`, {}); reload(); return 'Pendência marcada como feita.'; })}>Marcar como feita</Button>
      {task.wantsFile && !task.files.length && <p className="mt-2 text-xs text-muted-foreground">Anexe o arquivo pedido para poder marcar como feita.</p>}
    </div>
    <Failure message={action.error} />{action.notice && <p role="status" className="text-sm">{action.notice}</p>}
  </div>;
}
