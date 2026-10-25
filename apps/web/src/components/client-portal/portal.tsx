'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { portalViewDto, type PortalView } from '@/lib/client-portal/contracts';
import { clientWorkDto, portalThreadDto, type ClientWork } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { controlClass, Failure, Field } from '@/components/honorarios/fields';
import { money, dateLabel } from '@/components/honorarios/editor';
import { portalGet, portalCall, portalPost, dayLabel } from './client';
import { PortalSignOut } from './auth-form';
import { PortalSignatures } from './portal-signatures';
import { PortalTasks } from './portal-tasks';
import { Thread } from './thread';
import Link from 'next/link';
import { sans } from '@/components/landing/fonts';
import { LumeMark } from '@/components/lume-mark';
import { cn } from '@/lib/utils';

const tabs = [['inicio', 'Início'], ['documentos', 'Documentos'], ['mensagens', 'Mensagens'], ['pendencias', 'Pendências'], ['pagamentos', 'Pagamentos']] as const;
type Tab = typeof tabs[number][0];
const card = 'min-w-0 rounded-[24px] bg-card p-5 shadow-(--shadow-float) md:p-7';
const heading = 'border-b pb-4 text-[19px] font-medium tracking-[-0.015em]';

export function ClientPortal({ accesses }: { accesses: { id: string; officeName: string; clientName: string }[] }) {
  const [accessId, setAccessId] = useState(accesses[0]?.id ?? '');
  const [tab, setTab] = useState<Tab>('inicio');
  const [data, setData] = useState<PortalView | null>(null);
  const [work, setWork] = useState<ClientWork | null>(null);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [installmentId, setInstallmentId] = useState('');
  const [pending, setPending] = useState(false);
  const attempt = useRef(crypto.randomUUID());
  const running = useRef(false);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!accessId) return;
    const controller = new AbortController();
    const base = `/api/client-portal/${encodeURIComponent(accessId)}`;
    void Promise.all([portalGet(base, portalViewDto, controller.signal), portalGet(`${base}/work`, clientWorkDto, controller.signal)])
      .then(([view, extra]) => { setData(view); setWork(extra); setLoadError(''); })
      .catch(cause => { if (!controller.signal.aborted) { setData(null); setWork(null); setLoadError(cause instanceof Error ? cause.message : 'Não foi possível carregar o portal.'); } });
    return () => controller.abort();
  }, [accessId, revision]);
  // Coming back from the document that was opened in another tab: the "opened" mark is already there.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [reload]);

  const base = `/api/client-portal/${encodeURIComponent(accessId)}`;
  const loadThread = useCallback((signal: AbortSignal) => portalGet(`${base}/messages`, portalThreadDto, signal), [base]);
  const send = useCallback((body: string, idempotencyKey: string) => portalPost(`${base}/messages`, { body, idempotencyKey }), [base]);
  const markRead = useCallback(() => portalPost(`${base}/messages`, {}, 'PUT'), [base]);
  const clearUnread = useCallback(() => setWork(current => current && current.unreadMessages ? { ...current, unreadMessages: 0 } : current), []);

  async function upload(event: React.FormEvent) {
    event.preventDefault(); if (!file || running.current) return;
    running.current = true; setPending(true); setError(''); setNotice('');
    try {
      const form = new FormData(); form.set('file', file); form.set('idempotencyKey', attempt.current); if (installmentId) form.set('installmentId', installmentId);
      await portalCall(`${base}/files`, { method: 'POST', body: form });
      setFile(null); attempt.current = crypto.randomUUID(); reload();
      setNotice(installmentId ? 'Comprovante enviado. O escritório fará a conferência do pagamento.' : 'Arquivo enviado ao escritório.');
    } catch (cause) { setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Não foi possível enviar. Tente novamente.'); }
    finally { running.current = false; setPending(false); }
  }

  const access = accesses.find(item => item.id === accessId);
  const toSign = work?.signatures.filter(item => item.state === 'pending').length ?? 0;
  const openTasks = work?.tasks.filter(item => item.state === 'open') ?? [];
  const unread = work?.unreadMessages ?? 0;
  const dueCharges = data?.charges.filter(charge => charge.status === 'pending' || charge.status === 'partial') ?? [];
  const badge: Record<Tab, number> = { inicio: 0, documentos: toSign, mensagens: unread, pendencias: openTasks.length, pagamentos: dueCharges.length };

  return <div className={cn(sans.className, 'min-h-dvh bg-[#F1F5FA] text-foreground')}>
    {/* The portal's band: the landing's sky, the mark, the title and the way out. */}
    <header className="relative isolate overflow-hidden bg-linear-to-b from-[#0D5093] to-[#1F6FCC] text-white">
      <div aria-hidden="true" className="sky-lines pointer-events-none absolute top-0 left-0 -z-10 h-full w-[min(100%,720px)]" />
      <div className="mx-auto w-full max-w-6xl px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-16 md:px-10 md:pb-20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/client" className="-ml-2 inline-flex min-h-11 items-center gap-2.5 rounded-full px-2 text-[17px] font-medium tracking-[-0.01em] outline-none focus-visible:ring-2 focus-visible:ring-white">
            <LumeMark width={24} height={24} aria-hidden="true" />Lume<span className="text-white/70">· Portal do cliente</span>
          </Link>
          <PortalSignOut className="text-white hover:bg-white/10 hover:text-white" />
        </div>
        <div className="mt-10 flex flex-wrap items-end justify-between gap-4 md:mt-14">
          <div className="grid gap-2">
            <h1 className="text-[36px] leading-[1.05] font-medium tracking-[-0.035em] md:text-[48px]">Portal do cliente</h1>
            <p className="text-[16px] text-white/80">{data ? `${data.officeName} · ${data.clientName}` : access ? `${access.officeName} · ${access.clientName}` : 'Documentos, assinaturas, mensagens e pendências com o seu escritório.'}</p>
          </div>
        </div>
      </div>
    </header>
    <main className="mx-auto -mt-8 w-full max-w-6xl min-w-0 px-5 pb-[calc(3rem+env(safe-area-inset-bottom))] md:px-10">
      {!accesses.length ? <section className={card}><h2 className="text-[19px] font-medium">Nenhum acesso ativo</h2><p className="mt-2 text-[15px] text-muted-foreground">Seu acesso pode ter sido desativado pelo escritório, ou o convite ainda não foi aceito. Peça um novo convite ao escritório e use o link que chegar por e-mail.</p></section> : <div className="grid min-w-0 gap-5">
        {accesses.length > 1 && <section className={card}><div className="max-w-lg"><Field label="Escritório e cliente">{id => <select id={id} className={controlClass} disabled={pending} value={accessId} onChange={event => { setData(null); setWork(null); setInstallmentId(''); setFile(null); setTab('inicio'); setAccessId(event.target.value); }}>{accesses.map(item => <option key={item.id} value={item.id}>{item.officeName} · {item.clientName}</option>)}</select>}</Field></div></section>}
        <nav aria-label="Seções do portal" className={cn(card, 'p-2 md:p-2')}>
          <div role="tablist" className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
            {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} aria-controls={`client-panel-${id}`} id={`client-tab-${id}`} onClick={() => setTab(id)}
              className={cn('inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[15px] outline-none transition-colors duration-150 ease-(--ease) focus-visible:ring-2 focus-visible:ring-ring', tab === id ? 'bg-foreground font-medium text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
              {label}{badge[id] > 0 && <span className={cn('inline-flex min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[12px]', tab === id ? 'bg-background/20' : 'bg-muted')}><span aria-hidden="true">{badge[id]}</span><span className="sr-only"> {id === 'mensagens' ? 'novas' : id === 'documentos' ? 'para assinar' : 'em aberto'}</span></span>}
            </button>)}
          </div>
        </nav>
        {loadError ? <section className={card}><p role="alert" className="text-sm text-destructive">{loadError}</p><Button variant="outline" className="mt-4 rounded-full" onClick={reload}>Tentar novamente</Button></section>
          : !data || !work ? <section className={card}><p role="status">Carregando o portal…</p></section>
          : <div role="tabpanel" id={`client-panel-${tab}`} aria-labelledby={`client-tab-${tab}`} className="grid min-w-0 gap-5">
            {tab === 'inicio' && <>
              <section aria-label="Resumo" className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {([['documentos', 'Para assinar', toSign], ['pendencias', 'Pendências abertas', openTasks.length], ['mensagens', 'Mensagens novas', unread], ['pagamentos', 'Pagamentos em aberto', dueCharges.length]] as const).map(([target, label, count]) =>
                  <button key={target} type="button" onClick={() => setTab(target)} className={cn(card, 'min-h-28 text-left outline-none transition-colors duration-150 ease-(--ease) hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}>
                    <span className="block text-sm text-muted-foreground">{label}</span><span className="mt-2 block font-mono text-[32px] leading-none">{count}</span>
                  </button>)}
              </section>
              <section className={card}><h2 className={heading}>Precisa da sua atenção</h2>
                {toSign || openTasks.length || unread ? <div className="divide-y">
                  {work.signatures.filter(item => item.state === 'pending').map(item => <button key={item.id} type="button" onClick={() => setTab('documentos')} className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 py-3 text-left"><span className="min-w-0 break-words text-[15px]">Assinar: {item.title}</span><span className="shrink-0 text-xs text-muted-foreground">Documento</span></button>)}
                  {openTasks.map(task => <button key={task.id} type="button" onClick={() => setTab('pendencias')} className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 py-3 text-left"><span className="min-w-0 break-words text-[15px]">{task.title}</span><span className={cn('shrink-0 text-xs', task.overdue ? 'font-medium' : 'text-muted-foreground')}>{task.dueOn ? `${task.overdue ? 'Venceu' : 'Até'} ${dayLabel(task.dueOn)}` : 'Pendência'}</span></button>)}
                  {unread > 0 && <button type="button" onClick={() => setTab('mensagens')} className="flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left"><span className="text-[15px]">{unread === 1 ? 'Uma mensagem nova do escritório' : `${unread} mensagens novas do escritório`}</span><span className="shrink-0 text-xs text-muted-foreground">Mensagens</span></button>}
                </div> : <p className="py-6 text-sm text-muted-foreground">Tudo em dia. Nada espera por você agora.</p>}
              </section>
            </>}
            {tab === 'documentos' && <>
              <PortalSignatures accessId={accessId} signatures={work.signatures} reload={reload} className={card} />
              <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <section className={card}><h2 className={heading}>Documentos e arquivos</h2>{data.files.length ? <div className="divide-y">{data.files.map(row => <div key={row.id} className="min-w-0 py-4"><a className="inline-flex min-h-11 items-center break-all text-[15px] underline underline-offset-4" href={row.url}>{row.name}</a><p className="text-xs text-muted-foreground">{row.kind === 'published' ? 'Recebido do escritório' : row.kind === 'proof' ? 'Comprovante enviado para conferência' : row.taskId ? 'Anexo de uma pendência' : 'Arquivo enviado'} · {new Date(row.createdAt).toLocaleString('pt-BR')}</p></div>)}</div> : <p className="py-6 text-sm text-muted-foreground">Nenhum documento compartilhado ainda.</p>}</section>
                <section id="portal-upload" className={cn(card, 'scroll-mt-6 self-start')}><h2 className={heading}>Enviar ao escritório</h2><p className="py-4 text-sm text-muted-foreground">Envie documentos ou comprovantes em PDF, DOCX, PNG ou JPG, de até 20 MB. Para anexar a uma pendência, use a aba Pendências.</p>
                  <form onSubmit={event => void upload(event)} className="grid min-w-0 gap-4"><fieldset className="grid min-w-0 gap-4" disabled={pending}><Field label="Tipo de envio">{id => <select id={id} className={controlClass} value={installmentId} onChange={event => { setInstallmentId(event.target.value); attempt.current = crypto.randomUUID(); }}><option value="">Documento para o escritório</option>{data.charges.filter(charge => charge.pdfUrl).map(charge => <option key={charge.id} value={charge.id}>Comprovante: {charge.title}, parcela {charge.number}</option>)}</select>}</Field><Field label="Arquivo para enviar">{id => <Input id={id} className="min-h-11" type="file" accept=".pdf,.docx,.png,.jpg,.jpeg" onChange={event => { setFile(event.target.files?.[0] ?? null); attempt.current = crypto.randomUUID(); }} />}</Field><Button className="w-full rounded-full" type="submit" disabled={!file}>{pending ? 'Enviando…' : 'Enviar arquivo ao escritório'}</Button></fieldset></form>
                </section>
              </div>
            </>}
            {tab === 'mensagens' && <section className={card}><h2 className={heading}>Mensagens com o escritório</h2>
              <div className="pt-5"><Thread mine="client" otherName={data.officeName} load={loadThread} send={send} markRead={markRead} onUnread={clearUnread} /></div></section>}
            {tab === 'pendencias' && <PortalTasks accessId={accessId} tasks={work.tasks} reload={reload} className={card} />}
            {tab === 'pagamentos' && <section className={card}><h2 className={heading}>Pagamentos</h2>{data.charges.length ? <div className="divide-y">{data.charges.map(charge => <div key={charge.id} className="grid gap-2 py-5"><h3 className="break-words text-[15px] font-medium">{charge.title} · Parcela {charge.number}</h3><p className="text-sm">{charge.status === 'received' ? 'Pagamento confirmado pelo escritório' : charge.status === 'cancelled' ? 'Cobrança cancelada' : `Saldo a pagar: ${money(charge.pendingCents)}`} · {dateLabel(charge.dueOn)}</p>{charge.pdfUrl && <><p className="whitespace-pre-wrap break-words py-2 text-sm text-muted-foreground">{charge.message}</p><div className="flex flex-wrap gap-3"><a className="inline-flex min-h-11 items-center text-sm underline underline-offset-4" href={charge.pdfUrl}>Baixar cobrança em PDF</a>{charge.boletoUrl && <a className="inline-flex min-h-11 items-center text-sm underline underline-offset-4" href={charge.boletoUrl}>Baixar boleto</a>}<Button variant="outline" className="rounded-full" disabled={pending} onClick={() => { setInstallmentId(charge.id); setTab('documentos'); window.setTimeout(() => document.getElementById('portal-upload')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); }}>Enviar comprovante desta parcela</Button></div></>}</div>)}</div> : <p className="py-6 text-sm text-muted-foreground">Nenhuma cobrança publicada para você.</p>}</section>}
          </div>}
        <Failure message={error} />{notice && <p role="status" className="text-sm">{notice}</p>}
      </div>}
    </main>
  </div>;
}
