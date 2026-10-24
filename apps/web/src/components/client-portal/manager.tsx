'use client';
import { useCallback, useEffect, useState } from 'react';
import { portalManageDto, type PortalManage } from '@/lib/client-portal/contracts';
import { portalThreadDto, portalWorkDto, type PortalWork } from '@/lib/client-portal/work-contracts';
import { Button } from '@/components/ui/button';
import { CanvasSection } from '@/components/canvas/canvas-page';
import { RowsLoading } from '@/components/agenda-rows';
import { useSearchParams } from '@/components/lume/canvas-navigation';
import { sectionTab, sectionTabRow } from '@/components/section-tabs';
import { portalGet, portalPost } from './client';
import { AccessPanel } from './office-access';
import { DocumentsPanel } from './office-documents';
import { TasksPanel } from './office-tasks';
import { Thread } from './thread';

const tabs = [['acesso', 'Acesso'], ['documentos', 'Documentos'], ['mensagens', 'Mensagens'], ['pendencias', 'Pendências']] as const;
type Tab = typeof tabs[number][0];

/**
 * The one place where a client's portal is managed, on the client's page in Escritório: the
 * access (turn on, resend, turn off), the documents to sign, the conversation and the tasks.
 * `?portal=mensagens` opens a tab, which is where a notification of the portal leads.
 */
export function PortalManager({ clientId, clientName, initialEmail }: { clientId: string; clientName: string; initialEmail: string }) {
  const requested = useSearchParams().get('portal');
  const [tab, setTab] = useState<Tab>(tabs.some(([id]) => id === requested) ? requested as Tab : 'acesso');
  const [data, setData] = useState<PortalManage | null>(null);
  const [work, setWork] = useState<PortalWork | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  const base = `/api/client-portal/manage/${encodeURIComponent(clientId)}`;

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([portalGet(`/api/client-portal/manage?clientId=${encodeURIComponent(clientId)}`, portalManageDto, controller.signal), portalGet(`${base}/work`, portalWorkDto, controller.signal)])
      .then(([manage, extra]) => { setData(manage); setWork(extra); setError(''); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar o portal.'); });
    return () => controller.abort();
  }, [clientId, base, revision]);

  const pendingSignatures = work?.signatures.filter(item => item.state === 'pending').length ?? 0;
  const openTasks = work?.tasks.filter(item => item.state === 'open').length ?? 0;
  const unread = work?.messages.unread ?? 0;
  const counts: Record<Tab, string | null> = { acesso: null, documentos: pendingSignatures ? `${pendingSignatures} para assinar` : null, mensagens: unread ? `${unread} ${unread === 1 ? 'nova' : 'novas'}` : null, pendencias: openTasks ? `${openTasks} ${openTasks === 1 ? 'aberta' : 'abertas'}` : null };

  const loadThread = useCallback((signal: AbortSignal) => portalGet(`${base}/messages`, portalThreadDto, signal), [base]);
  const send = useCallback((body: string, idempotencyKey: string) => portalPost('/api/client-portal/manage', { operation: 'send-message', data: { clientId, body, idempotencyKey } }), [clientId]);
  const markRead = useCallback(() => portalPost('/api/client-portal/manage', { operation: 'mark-read', data: { clientId } }), [clientId]);
  const clearUnread = useCallback(() => setWork(current => current && current.messages.unread ? { ...current, messages: { ...current.messages, unread: 0 } } : current), []);

  return <CanvasSection title="Portal do cliente" label="Portal do cliente" action={<Button variant="ghost" className="max-md:h-11" onClick={reload}>Atualizar portal</Button>}>
    <div role="tablist" aria-label="Seções do portal do cliente" className={sectionTabRow}>
      {tabs.map(([id, label]) => <button key={id} type="button" role="tab" id={`portal-tab-${id}`} aria-selected={tab === id} aria-controls={`portal-panel-${id}`} className={sectionTab(tab === id)} onClick={() => setTab(id)}>
        {label}{counts[id] && <span className="ml-2 font-mono text-[12px] text-muted-foreground">{counts[id]}</span>}
        {id === 'mensagens' && unread > 0 && <span aria-hidden="true" className="ml-1.5 size-1.5 rounded-full bg-brand" />}
      </button>)}
    </div>
    <div role="tabpanel" id={`portal-panel-${tab}`} aria-labelledby={`portal-tab-${tab}`} className="pt-4">
      {error ? <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">{error}</p><Button variant="outline" onClick={reload}>Tentar novamente</Button></div>
        : !data || !work ? <RowsLoading label="Carregando o portal" rows={2} />
        : tab === 'acesso' ? <AccessPanel clientId={clientId} initialEmail={initialEmail} data={data} onData={next => { setData(next); reload(); }} />
        : tab === 'documentos' ? <DocumentsPanel clientId={clientId} data={data} work={work} reload={reload} />
        : tab === 'pendencias' ? <TasksPanel clientId={clientId} tasks={work.tasks} reload={reload} />
        : <Thread mine="office" otherName={clientName} load={loadThread} send={send} markRead={markRead} onUnread={clearUnread} />}
    </div>
  </CanvasSection>;
}
