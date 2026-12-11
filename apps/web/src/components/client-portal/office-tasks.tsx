'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { type PortalTask } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { EmptyRows } from '@/components/agenda-rows';
import { Failure, Field } from '@/components/honorarios/fields';
import { ArrowDownIcon, ArrowUpIcon, CheckCircleIcon, CircleIcon, FileIcon, PlusIcon, XIcon } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { dayLabel, portalLink, portalMutation, useAction, whenLabel } from './client';
import { CaseSelect, knownCase, SaveToVault, staleAware, type PortalCase } from './office-vault';
import { WhatsAppButton, whatsappText, type PortalContact } from './whatsapp';

const MAX_ITEMS = 20;
const MAX_REASON = 300;
type Task = PortalTask;
type Item = Task['items'][number];
type TaskFile = Task['files'][number];

/** What opened the form: "Pedir documento" asks for a file, a case page sets its case. `key` changes per request. */
export type TaskHint = { key: number; wantsFile: boolean; caseId: string | null };

/** A request's state as the lawyer reads it, in its color. */
function taskStatus(task: Task): { text: string; tone: StatusTone } {
  if (task.state === 'cancelled') return { text: 'Cancelado', tone: 'muted' };
  if (task.reviewState === 'accepted') return { text: 'Aceito', tone: 'success' };
  if (task.state === 'done') return { text: 'Enviado para revisão', tone: 'warning' };
  if (task.reviewState === 'returned') return { text: 'Devolvido', tone: 'danger' };
  if (task.overdue) return { text: 'Atrasado', tone: 'danger' };
  return { text: 'Com o cliente', tone: 'muted' };
}
function itemStatus(item: Item): { text: string; tone: StatusTone } {
  return item.state === 'accepted' ? { text: 'Aceito', tone: 'success' }
    : item.state === 'submitted' ? { text: 'Enviado para revisão', tone: 'warning' }
    : item.state === 'returned' ? { text: 'Devolvido', tone: 'danger' }
    : { text: 'Falta enviar', tone: 'muted' };
}

/** Requests ("pendências") the lawyer makes of the client: the form, then each request with its review. */
export function TasksPanel({ clientId, accessId, contact, tasks, cases, hint, reload }: {
  clientId: string; accessId: string | null; contact: PortalContact; tasks: Task[]; cases: PortalCase[]; hint: TaskHint | null; reload: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueOn, setDueOn] = useState('');
  const [wantsFile, setWantsFile] = useState(hint?.wantsFile ?? false);
  const [caseId, setCaseId] = useState(knownCase(cases, hint?.caseId));
  const [items, setItems] = useState<{ key: string; title: string }[]>([]);
  const [followed, setFollowed] = useState(hint?.key);
  if (hint && hint.key !== followed) { setFollowed(hint.key); setWantsFile(hint.wantsFile); if (hint.caseId) setCaseId(knownCase(cases, hint.caseId)); }
  const attempt = useRef(crypto.randomUUID());
  const itemList = useRef<HTMLOListElement>(null);
  const focusItem = useRef<number | null>(null);
  const create = useAction();
  const checklistId = useId();

  useEffect(() => {
    if (focusItem.current === null) return;
    itemList.current?.querySelectorAll<HTMLInputElement>('input')[focusItem.current]?.focus();
    focusItem.current = null;
  }, [items]);

  const addItem = () => { if (items.length >= MAX_ITEMS) return; focusItem.current = items.length; setItems(list => [...list, { key: crypto.randomUUID(), title: '' }]); };
  const removeItem = (index: number) => { focusItem.current = Math.max(0, Math.min(index, items.length - 2)); setItems(list => list.filter((_, at) => at !== index)); };
  const moveItem = (index: number, by: -1 | 1) => {
    const to = index + by;
    if (to < 0 || to >= items.length) return;
    focusItem.current = to;
    setItems(list => { const next = [...list]; [next[index], next[to]] = [next[to], next[index]]; return next; });
  };

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    const checklist = items.map(item => ({ title: item.title.trim() })).filter(item => item.title);
    await create.run(async () => {
      await portalMutation('create-task', { clientId, title, description, ...(dueOn ? { dueOn } : {}), wantsFile: checklist.length > 0 || wantsFile,
        idempotencyKey: attempt.current, ...(caseId ? { caseId } : {}), items: checklist });
      setTitle(''); setDescription(''); setDueOn(''); setItems([]); setWantsFile(false); attempt.current = crypto.randomUUID(); reload();
      return 'Pedido enviado ao cliente.';
    });
  }

  const link = (task: Task) => accessId && task.state === 'open' && typeof window !== 'undefined'
    ? `${window.location.origin}/client${portalLink(accessId, { kind: 'task', id: task.id })}` : null;
  const caseName = (id: string | null) => id ? cases.find(item => item.id === id)?.name ?? null : null;

  return <div className="flex min-w-0 flex-col gap-10">
    <form className="flex max-w-2xl flex-col gap-4" onSubmit={event => void submit(event)}>
      <h3 className="text-[15px] font-medium">Pedir ao cliente</h3>
      <Field label="O que o cliente precisa fazer">{id => <Input id={id} className="max-md:h-11" required maxLength={160} placeholder="Ex.: documentos para a inicial" value={title} disabled={create.pending} onChange={event => setTitle(event.target.value)} />}</Field>

      <div className="grid gap-2" role="group" aria-labelledby={checklistId}>
        <span id={checklistId} className="text-xs text-muted-foreground">Itens, um arquivo para cada (opcional)</span>
        {items.length > 0 && <ol ref={itemList} className="grid gap-2">{items.map((item, index) => <li key={item.key} className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden="true" className="w-5 shrink-0 text-right text-[13px] tabular-nums text-muted-foreground">{index + 1}</span>
          <Input aria-label={`Item ${index + 1}`} className="min-w-0 flex-1 max-md:h-11" maxLength={160} placeholder={index === 0 ? 'Ex.: RG' : index === 1 ? 'Ex.: comprovante de endereço' : ''}
            value={item.title} disabled={create.pending}
            onChange={event => setItems(list => list.map(entry => entry.key === item.key ? { ...entry, title: event.target.value } : entry))}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addItem(); } }} />
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Subir item ${index + 1}`} disabled={create.pending || index === 0} onClick={() => moveItem(index, -1)}><ArrowUpIcon aria-hidden="true" /></Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Descer item ${index + 1}`} disabled={create.pending || index === items.length - 1} onClick={() => moveItem(index, 1)}><ArrowDownIcon aria-hidden="true" /></Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Tirar item ${index + 1}`} disabled={create.pending} onClick={() => removeItem(index)}><XIcon aria-hidden="true" /></Button>
        </li>)}</ol>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="ghost" size="sm" className="-ml-2" disabled={create.pending || items.length >= MAX_ITEMS} onClick={addItem}><PlusIcon aria-hidden="true" />Adicionar item</Button>
          {items.length > 0 && <span className="text-[12.5px] tabular-nums text-muted-foreground">{items.length} de {MAX_ITEMS}</span>}
        </div>
      </div>

      <Field label="Detalhes (opcional)">{id => <Textarea id={id} rows={2} maxLength={2000} value={description} disabled={create.pending} onChange={event => setDescription(event.target.value)} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Prazo (opcional)">{id => <Input id={id} className="max-md:h-11" type="date" value={dueOn} disabled={create.pending} onChange={event => setDueOn(event.target.value)} />}</Field>
        {cases.length > 0 && <Field label="Caso (opcional)">{id => <CaseSelect id={id} cases={cases} value={caseId} disabled={create.pending} onChange={setCaseId} />}</Field>}
      </div>
      {items.length === 0 && <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14.5px] md:min-h-0 md:text-sm">
        <input type="checkbox" className="size-4 shrink-0 accent-foreground" checked={wantsFile} disabled={create.pending} onChange={event => setWantsFile(event.target.checked)} />
        <span>Pede arquivo</span>
      </label>}
      <Button type="submit" className="self-start" disabled={create.pending || !title.trim()}>{create.pending ? 'Enviando…' : 'Enviar pedido'}</Button>
      <Failure message={create.error} />{create.notice && <p role="status" className="text-[13.5px] text-success-ink">{create.notice}</p>}
    </form>

    <section aria-label="Pedidos ao cliente" className="flex min-w-0 flex-col gap-3">
      <h3 className="text-[15px] font-medium">Pedidos</h3>
      {tasks.length ? <ul className="flex flex-col gap-6">{tasks.map(task => <TaskReview key={task.id} clientId={clientId} task={task} cases={cases}
        caseName={caseName(task.caseId)} link={link(task)} contact={contact} reload={reload} />)}</ul>
        : <EmptyRows>Nenhum pedido a este cliente.</EmptyRows>}
    </section>
  </div>;
}

/** One request: what was asked, its state in color, the files, and the review once the client sent it. */
function TaskReview({ clientId, task, cases, caseName, link, contact, reload }: {
  clientId: string; task: Task; cases: PortalCase[]; caseName: string | null; link: string | null; contact: PortalContact; reload: () => void;
}) {
  const status = taskStatus(task);
  const action = useAction();
  const statusRef = useRef<HTMLParagraphElement>(null);
  const reviewing = task.state === 'done' && task.reviewState !== 'accepted';
  const when = task.state === 'done' && task.doneAt ? `enviado ${whenLabel(task.doneAt)}` : task.dueOn ? `até ${dayLabel(task.dueOn)}` : `pedido ${whenLabel(task.createdAt)}`;

  // Each review bumps the version; the reload that brings it back may still be on its way when the
  // lawyer reviews the next item, so the answer's version is kept and used for the next call.
  const version = useRef(task.version);
  useEffect(() => { version.current = Math.max(version.current, task.version); }, [task.version]);
  const review = (decision: 'accept' | 'return', itemId?: string, reason?: string) => action.run(async () => {
    try {
      const result = await portalMutation('review-task', { clientId, taskId: task.id, version: version.current, ...(itemId ? { itemId } : {}), decision, ...(reason ? { reason } : {}) });
      const next = (result as { version?: unknown } | null)?.version;
      if (typeof next === 'number') version.current = next;
    }
    catch (error) { staleAware(error, reload); }
    reload();
    return decision === 'accept' ? (itemId ? 'Item aceito.' : 'Pedido aceito.') : 'Devolvido ao cliente com o motivo.';
  }).then(ok => { if (ok) statusRef.current?.focus(); return ok; });
  const move = (operation: 'cancel-task' | 'reopen-task', done: string) => void action.run(async () => {
    try { await portalMutation(operation, { clientId, taskId: task.id, version: version.current }); }
    catch (error) { staleAware(error, reload); }
    reload(); return done;
  });
  const copy = (value: string) => void action.run(async () => { await navigator.clipboard.writeText(value); return 'Link copiado.'; });

  return <li className="flex min-w-0 flex-col gap-2" aria-labelledby={`office-task-${task.id}`}>
    <div className="flex min-w-0 flex-col gap-0.5">
      <h4 id={`office-task-${task.id}`} className="break-words text-[15px] font-medium">{task.title}</h4>
      <p ref={statusRef} tabIndex={-1} className="flex flex-wrap gap-x-2 text-[13px] text-muted-foreground outline-none">
        <StatusText tone={status.tone} className="font-medium">{status.text}</StatusText><span>{when}</span>{caseName && <span>{caseName}</span>}
      </p>
      {task.reviewState === 'returned' && task.returnReason && <p className="break-words text-[13px] text-destructive">Motivo: {task.returnReason}</p>}
      {task.description && <p className="max-w-[60ch] break-words whitespace-pre-wrap text-[13.5px] text-muted-foreground">{task.description}</p>}
    </div>

    {task.items.length > 0
      ? <ol className="flex flex-col gap-3">{task.items.map(item => <ItemReview key={item.id} clientId={clientId} item={item} cases={cases} defaultCaseId={task.caseId}
          canReview={reviewing && item.state === 'submitted'} pending={action.pending} onReview={review} />)}</ol>
      : <FileList clientId={clientId} files={task.files} cases={cases} defaultCaseId={task.caseId} />}

    {reviewing && <Decision label={task.items.length ? 'Aceitar tudo' : 'Aceitar'} target={task.title} pending={action.pending} onReview={(decision, reason) => review(decision, undefined, reason)} />}

    <div className="flex flex-wrap gap-2">
      {link && <><WhatsAppButton variant="outline" size="sm" contact={contact} text={whatsappText.task(contact, task.title, link)} />
        <Button variant="outline" size="sm" disabled={action.pending} onClick={() => copy(link)}>Copiar link</Button></>}
      {task.state === 'open' && <Button variant="outline" size="sm" disabled={action.pending} onClick={() => move('cancel-task', 'Pedido cancelado.')}>Cancelar pedido</Button>}
      {task.state === 'cancelled' && <Button variant="outline" size="sm" disabled={action.pending} onClick={() => move('reopen-task', 'Pedido reaberto.')}>Pedir de novo</Button>}
      {task.state === 'done' && task.reviewState === 'accepted' && <Button variant="outline" size="sm" disabled={action.pending} onClick={() => move('reopen-task', 'Pedido reaberto.')}>Reabrir</Button>}
    </div>
    <Failure message={action.error} />{action.notice && <p role="status" className="text-[13px] text-success-ink">{action.notice}</p>}
  </li>;
}

function ItemReview({ clientId, item, cases, defaultCaseId, canReview, pending, onReview }: {
  clientId: string; item: Item; cases: PortalCase[]; defaultCaseId: string | null; canReview: boolean; pending: boolean;
  onReview: (decision: 'accept' | 'return', itemId?: string, reason?: string) => Promise<boolean>;
}) {
  const status = itemStatus(item);
  const Mark = item.state === 'submitted' || item.state === 'accepted' ? CheckCircleIcon : CircleIcon;
  return <li className="flex min-w-0 flex-col gap-1">
    <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-[14px]">
      <Mark aria-hidden="true" weight={item.state === 'accepted' ? 'fill' : 'regular'} className={cn('size-4 shrink-0', item.state === 'accepted' ? 'text-success-ink' : item.state === 'returned' ? 'text-destructive' : 'text-muted-foreground')} />
      <span className="min-w-0 break-words">{item.title}</span>
      <StatusText tone={status.tone} className="text-[13px] font-medium">{status.text}</StatusText>
    </p>
    {item.state === 'returned' && item.returnReason && <p className="break-words pl-6 text-[13px] text-destructive">Motivo: {item.returnReason}</p>}
    <div className="pl-6"><FileList clientId={clientId} files={item.files} cases={cases} defaultCaseId={defaultCaseId} /></div>
    {canReview && <div className="pl-6"><Decision label="Aceitar" target={item.title} small pending={pending} onReview={(decision, reason) => onReview(decision, item.id, reason)} /></div>}
  </li>;
}

/** The files of a request or item: the current ones first, each with "Salvar no Cofre"; files sent before a return are muted. */
function FileList({ clientId, files, cases, defaultCaseId }: { clientId: string; files: TaskFile[]; cases: PortalCase[]; defaultCaseId: string | null }) {
  if (!files.length) return null;
  const ordered = [...files.filter(file => file.currentSubmission), ...files.filter(file => !file.currentSubmission)];
  return <ul className="flex flex-col">{ordered.map(file => <li key={file.id} className="flex min-w-0 flex-wrap items-center gap-x-3">
    <a href={file.url} className={cn('inline-flex min-h-11 min-w-0 items-center gap-2 break-all text-[13.5px] underline decoration-border-strong underline-offset-4 hover:decoration-current md:min-h-8', !file.currentSubmission && 'text-muted-foreground')}>
      <FileIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />{file.name}
    </a>
    {file.currentSubmission ? <SaveToVault clientId={clientId} fileId={file.id} fileName={file.name} cases={cases} defaultCaseId={file.caseId ?? defaultCaseId} />
      : <span className="text-[12.5px] text-muted-foreground">envio anterior</span>}
  </li>)}</ul>;
}

/** "Aceitar" and "Devolver"; returning asks for the reason the client will read (up to 300 characters). */
function Decision({ label, target, small = false, pending, onReview }: {
  label: string; target: string; small?: boolean; pending: boolean; onReview: (decision: 'accept' | 'return', reason?: string) => Promise<boolean>;
}) {
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => { if (returning) field.current?.focus(); }, [returning]);
  const size = small ? 'sm' : 'default';
  const close = () => { setReturning(false); setReason(''); requestAnimationFrame(() => opener.current?.focus()); };

  if (!returning) return <div className="flex flex-wrap gap-2">
    <Button size={size} disabled={pending} aria-label={`${label}: ${target}`} onClick={() => void onReview('accept')}>{label}</Button>
    <Button ref={opener} size={size} variant="outline" disabled={pending} aria-label={`Devolver: ${target}`} onClick={() => setReturning(true)}>Devolver</Button>
  </div>;
  const left = MAX_REASON - reason.length;
  return <form className="flex max-w-xl flex-col gap-2" onSubmit={event => { event.preventDefault(); if (reason.trim()) void onReview('return', reason.trim()).then(ok => { if (ok) setReason(''); }); }}>
    <label htmlFor={id} className="text-xs text-muted-foreground">O que o cliente precisa refazer</label>
    <Textarea ref={field} id={id} rows={2} required maxLength={MAX_REASON} value={reason} disabled={pending} aria-describedby={`${id}-count`}
      placeholder="Ex.: a foto do RG está cortada" onChange={event => setReason(event.target.value)}
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close(); } }} />
    <span id={`${id}-count`} className={cn('text-[12px] tabular-nums', left < 20 ? 'text-warning-ink' : 'text-muted-foreground')}>{reason.length} de {MAX_REASON}</span>
    <div className="flex flex-wrap gap-2">
      <Button type="submit" size={size} disabled={pending || !reason.trim()}>{pending ? 'Devolvendo…' : 'Devolver ao cliente'}</Button>
      <Button type="button" size={size} variant="ghost" disabled={pending} onClick={close}>Cancelar</Button>
    </div>
  </form>;
}
