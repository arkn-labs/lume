'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { portalManageDto, type PortalManage } from '@/lib/client-portal/contracts';
import { portalThreadDto, portalWorkDto, type PortalWork } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { StatusText } from '@/components/canvas/canvas-controls';
import { localDate } from '@/lib/calendar-days';
import { CanvasSection } from '@/components/canvas/canvas-page';
import { RowsLoading } from '@/components/agenda-rows';
import { useRouter, useSearchParams } from '@/components/lume/canvas-navigation';
import { envelopeNeedsSomeone } from '@/components/sign/envelope-list';
import { listEnvelopes, type EnvelopeSummary } from '@/components/sign/office-envelope';
import { newEnvelopeHref } from '@/lib/office-routes';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';
import { portalGet, portalPost } from './client';
import { AccessPanel } from './office-access';
import { portalCountLines, portalStateLine } from './office-status';
import { DocumentsPanel, type DocumentPreset } from './office-documents';
import { TasksPanel, type TaskHint } from './office-tasks';
import type { PortalCase } from './office-vault';
import { Thread } from './thread';
import type { PortalContact } from './whatsapp';

const tabs = [['acesso', 'Acesso'], ['documentos', 'Documentos'], ['mensagens', 'Mensagens'], ['pendencias', 'Pedidos']] as const;
type Tab = typeof tabs[number][0];
const asTab = (value: string | null): Tab | null => tabs.some(([id]) => id === value) ? value as Tab : null;
// The first field of the tab's form; the checkboxes and the file field are never where a request starts.
const firstField = 'form :is(input:not([type=hidden]):not([type=checkbox]):not([type=file]), select, textarea):not(:disabled)';

/**
 * The one place where a client's portal is managed, at the top of the client's page in Escritório:
 * one line with the portal's state, "Pedir assinatura" and "Pedir documento", then the access (turn
 * on, resend, turn off), the signature envelopes and documents, the conversation and the tasks.
 * "Pedir assinatura" opens the envelope page (`newEnvelopeHref`). `?portal=mensagens`
 * opens a tab, which is where a notification of the portal and Início's "Com clientes" lead; the
 * address can change while the page is open, and the tab follows it. A case or the Cofre adds
 * `caso=<id>`, `documento=<id>&nome=<arquivo>&assinar=nao` (Documentos, to publish) or `arquivo=1`
 * (Pendências), and the tab's form starts on them; an older address that asks to sign a document
 * (without `assinar=nao`) moves to the new envelope on it. `cases` are the client's own cases.
 */
export function PortalManager({ clientId, clientName, clientPhone = '', initialEmail, cases = [] }: { clientId: string; clientName: string; clientPhone?: string; initialEmail: string; cases?: PortalCase[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const requested = asTab(params.get('portal'));
  const [chosen, setChosen] = useState<Tab | null>(requested);
  const [followed, setFollowed] = useState(requested);
  if (requested !== followed) { setFollowed(requested); if (requested) setChosen(requested); }
  // What the address asks the forms to start on; each new address is a new request.
  const address = params.toString();
  const [read, setRead] = useState<string | null>(null);
  const [requests, setRequests] = useState(0);
  const [documentPreset, setDocumentPreset] = useState<DocumentPreset | null>(null);
  const [taskHint, setTaskHint] = useState<TaskHint | null>(null);
  if (address !== read) {
    setRead(address);
    const key = requests + 1; setRequests(key);
    const caseId = params.get('caso');
    if (requested === 'documentos' && (params.get('documento') || caseId))
      setDocumentPreset({ key, documentId: params.get('documento'), name: params.get('nome'), caseId });
    if (requested === 'pendencias' && (caseId || params.get('arquivo')))
      setTaskHint({ key, wantsFile: params.get('arquivo') === '1', caseId });
  }
  const onlyCase = cases.length === 1 ? cases[0].id : null;
  // Asking to sign a Cofre PDF (old links, saved addresses) now prepares an envelope on it.
  const signing = requested === 'documentos' && params.get('documento') && params.get('assinar') !== 'nao'
    ? newEnvelopeHref(clientId, { documento: params.get('documento') ?? '', nome: params.get('nome') ?? '', caso: params.get('caso') ?? '' }) : null;
  useEffect(() => { if (signing) router.push(signing); }, [signing, router]);
  const [data, setData] = useState<PortalManage | null>(null);
  // The office's name comes with the portal's data; until it loads the messages speak in the lawyer's voice.
  const contact: PortalContact = { clientName, phone: clientPhone, officeName: data?.officeName };
  const [work, setWork] = useState<PortalWork | null>(null);
  const [envelopes, setEnvelopes] = useState<{ items: EnvelopeSummary[] | null; error: string }>({ items: null, error: '' });
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  const base = `/api/client-portal/manage/${encodeURIComponent(clientId)}`;

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([portalGet(`/api/client-portal/manage?clientId=${encodeURIComponent(clientId)}`, portalManageDto, controller.signal), portalGet(`${base}/work`, portalWorkDto, controller.signal)])
      .then(([manage, extra]) => { setData(manage); setWork(extra); setError(''); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar o portal.'); });
    // The envelopes load on their own: a refusal there leaves the rest of the portal working.
    void listEnvelopes(clientId, controller.signal)
      .then(list => setEnvelopes({ items: list.items, error: '' }))
      .catch(cause => { if (!controller.signal.aborted) setEnvelopes({ items: [], error: cause instanceof Error ? cause.message : 'Não foi possível carregar os envelopes.' }); });
    return () => controller.abort();
  }, [clientId, base, revision]);

  const pendingSignatures = (work?.signatures.filter(item => item.state === 'pending').length ?? 0) + (envelopes.items?.filter(envelopeNeedsSomeone).length ?? 0);
  const openTasks = work?.tasks.filter(item => item.state === 'open').length ?? 0;
  const unread = work?.messages.unread ?? 0;
  const today = localDate(new Date());
  const overdueTasks = work?.tasks.filter(item => item.state === 'open' && item.dueOn && item.dueOn < today).length ?? 0;
  // With no tab asked for, the portal opens where there is something: new messages, the documents of
  // an active portal, or the access while there is none.
  const tab: Tab | null = chosen ?? (!data || !work ? null : unread ? 'mensagens' : data.access?.state === 'active' ? 'documentos' : 'acesso');
  const state = data ? portalStateLine(data.access?.state ?? 'none', data.access?.lastAccessAt ?? null, { long: true }) : null;
  const lines = work ? portalCountLines({ overdueTasks, unreadMessages: unread, pendingSignatures }) : [];
  const noAccess = data !== null && (!data.access || data.access.state === 'revoked');

  // "Pedir assinatura" and "Pedir documento" open their tab and put the cursor in its form, once it is there.
  const panel = useRef<HTMLDivElement>(null);
  const focusing = useRef<Tab | null>(null);
  const request = (next: Tab) => {
    focusing.current = next; setChosen(next);
    // "Pedir documento" asks for a file; with one case, both forms start on it.
    const key = requests + 1; setRequests(key);
    if (next === 'pendencias') setTaskHint({ key, wantsFile: true, caseId: onlyCase });
  };
  useEffect(() => {
    if (!focusing.current || focusing.current !== tab || !data || !work) return;
    const field = panel.current?.querySelector<HTMLElement>(firstField);
    if (!field) return;
    focusing.current = null;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [tab, data, work]);
  const counts: Record<Tab, string | null> = { acesso: null, documentos: pendingSignatures ? `${pendingSignatures} para assinar` : null, mensagens: unread ? `${unread} ${unread === 1 ? 'nova' : 'novas'}` : null, pendencias: openTasks ? `${openTasks} ${openTasks === 1 ? 'aberto' : 'abertos'}` : null };

  const loadThread = useCallback((signal: AbortSignal) => portalGet(`${base}/messages`, portalThreadDto, signal), [base]);
  const send = useCallback((body: string, idempotencyKey: string) => portalPost('/api/client-portal/manage', { operation: 'send-message', data: { clientId, body, idempotencyKey } }), [clientId]);
  const markRead = useCallback(() => portalPost('/api/client-portal/manage', { operation: 'mark-read', data: { clientId } }), [clientId]);
  const clearUnread = useCallback(() => setWork(current => current && current.messages.unread ? { ...current, messages: { ...current.messages, unread: 0 } } : current), []);

  return <CanvasSection title="Portal do cliente" label="Portal do cliente" action={<Button variant="outline" size="sm" onClick={reload}>Atualizar portal</Button>}>
    <div className="-mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <p aria-live="polite" className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px]">
        {!data && !error ? <span aria-hidden="true" className="h-4 w-52 rounded bg-muted/60" />
          : <>
            {state && <StatusText tone={state.tone}>{state.text}</StatusText>}
            {lines.map(line => <StatusText key={line.text} tone={line.tone}>{line.text}</StatusText>)}
            {noAccess && <button type="button" className="rounded-sm font-medium text-brand-ink outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11" onClick={() => request('acesso')}>Liberar portal</button>}
          </>}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => router.push(newEnvelopeHref(clientId, onlyCase ? { caso: onlyCase } : {}))}>Pedir assinatura</Button>
        <Button variant="outline" onClick={() => request('pendencias')}>Pedir documento</Button>
      </div>
    </div>
    <div role="tablist" aria-label="Seções do portal do cliente" className={sectionTabRow}>
      {tabs.map(([id, label]) => <button key={id} type="button" role="tab" id={`portal-tab-${id}`} aria-selected={tab === id} aria-controls={`portal-panel-${id}`} className={sectionTab(tab === id)} onClick={() => setChosen(id)}>
        {label}{counts[id] && <span className="ml-2 font-mono text-[12px] text-muted-foreground">{counts[id]}</span>}
        {id === 'mensagens' && unread > 0 && <span aria-hidden="true" className="ml-1.5 size-1.5 rounded-full bg-brand" />}
      </button>)}
    </div>
    <div ref={panel} role="tabpanel" id={tab ? `portal-panel-${tab}` : undefined} aria-labelledby={tab ? `portal-tab-${tab}` : undefined} className="pt-4">
      {error ? <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">{error}</p><Button variant="outline" onClick={reload}>Tentar novamente</Button></div>
        : !data || !work || !tab ? <RowsLoading label="Carregando o portal" rows={2} />
        : tab === 'acesso' ? <AccessPanel clientId={clientId} initialEmail={initialEmail} contact={contact} data={data} onData={next => { setData(next); reload(); }} />
        : tab === 'documentos' ? <DocumentsPanel clientId={clientId} contact={contact} data={data} work={work} cases={cases} preset={documentPreset} envelopes={envelopes} reload={reload} />
        : tab === 'pendencias' ? <TasksPanel clientId={clientId} accessId={data.access && data.access.state !== 'revoked' ? data.access.id : null} contact={contact} tasks={work.tasks} cases={cases} hint={taskHint} reload={reload} />
        : <Thread mine="office" otherName={clientName} load={loadThread} url={`${base}/messages`} send={send} markRead={markRead} onUnread={clearUnread} />}
    </div>
  </CanvasSection>;
}
