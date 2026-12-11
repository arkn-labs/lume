'use client';

import Link from 'next/link';
import { useCallback, useMemo } from 'react';
import { InitialsAvatar, StatusText } from '@/components/canvas/canvas-controls';
import { CanvasPage, CanvasRow, viewTitle } from '@/components/canvas/canvas-page';
import { portalGet, portalPost } from '@/components/client-portal/client';
import { portalStateLine } from '@/components/client-portal/office-status';
import { Thread } from '@/components/client-portal/thread';
import { BackLink } from '@/components/agenda-detail';
import { Button } from '@/components/ui/button';
import { portalClientStatusesDto, type PortalClientStatus } from '@/lib/client-portal/overview-contracts';
import { portalThreadDto } from '@/lib/client-portal/work-contracts';
import { officeHref } from '@/lib/office-routes';
import { invalidateWorkspaceData, queryErrorMessage, useCapabilityQuery, useWorkspaceQuery } from '@/lib/query/workspace-query';
import { cn } from '@/lib/utils';

export const clientThreadsHref = '/app/messages?aba=clientes';
export const clientThreadHref = (clientId: string) => `/app/messages?cliente=${encodeURIComponent(clientId)}`;

/**
 * The office's conversations with its clients, in Mensagens. A client is listed once they can read
 * what is written: with the portal open, invited, or with a message still unread.
 */
export function ClientThreads() {
  const clients = useCapabilityQuery('k5_crm_list_clients', { limit: 100, offset: 0 });
  const rows = useMemo(() => clients.data?.clients ?? [], [clients.data]);
  const ids = rows.map(client => client.id).join(',');
  const statusQuery = useWorkspaceQuery<unknown>(['client-portal-statuses', ids], ids ? `/api/client-portal/overview/clients?ids=${encodeURIComponent(ids)}` : null);
  const statuses = useMemo(() => {
    const parsed = statusQuery.data === undefined ? null : portalClientStatusesDto.safeParse(statusQuery.data);
    return new Map<string, PortalClientStatus>(parsed?.success ? parsed.data.clients.map(status => [status.clientId, status]) : []);
  }, [statusQuery.data]);
  const loading = !clients.data || (Boolean(ids) && statusQuery.data === undefined && !statusQuery.error);
  const error = (!clients.data && clients.error) || (!statuses.size && statusQuery.error);
  const reachable = rows
    .map(client => ({ client, status: statuses.get(client.id) }))
    .filter(row => row.status && (row.status.unreadMessages > 0 || row.status.portalState === 'active' || row.status.portalState === 'invited'))
    .sort((a, b) => (b.status!.unreadMessages - a.status!.unreadMessages) || a.client.name.localeCompare(b.client.name, 'pt-BR'));
  const muted = 'text-[13.5px] text-muted-foreground';

  if (error) return <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">{queryErrorMessage(error, 'Não foi possível carregar as conversas com clientes.')}</p><Button variant="outline" onClick={invalidateWorkspaceData}>Tentar novamente</Button></div>;
  if (loading) return <p role="status" className={muted}>Carregando conversas com clientes…</p>;
  if (!reachable.length) return <div className="flex flex-col items-start gap-3">
    <p className={cn(muted, 'max-w-[56ch] leading-relaxed')}>Nenhum cliente com o portal liberado. A conversa com um cliente começa quando ele tem acesso ao portal.</p>
    <Button asChild variant="outline"><Link href={officeHref('clients')}>Abrir Clientes</Link></Button>
  </div>;
  return <div role="list" aria-label="Conversas com clientes" className="flex flex-col gap-0.5">
    {reachable.map(({ client, status }) => {
      const state = portalStateLine(status!.portalState, status!.lastAccessAt, { long: false });
      const unread = status!.unreadMessages;
      return <div role="listitem" key={client.id}>
        <CanvasRow stacked href={clientThreadHref(client.id)} icon={<InitialsAvatar name={client.name} />} title={client.name} detail={state?.text}
          status={unread ? <StatusText tone="lume">{unread === 1 ? '1 nova' : `${unread} novas`}</StatusText> : undefined} />
      </div>;
    })}
  </div>;
}

/** One client's conversation, filling the canvas like the other conversations of Mensagens. */
export function ClientConversation({ clientId }: { clientId: string }) {
  const detail = useCapabilityQuery('k5_crm_get_client', { clientId });
  const client = detail.data?.client ?? null;
  const base = `/api/client-portal/manage/${encodeURIComponent(clientId)}`;
  const load = useCallback((signal: AbortSignal) => portalGet(`${base}/messages`, portalThreadDto, signal), [base]);
  const send = useCallback((body: string, idempotencyKey: string) => portalPost('/api/client-portal/manage', { operation: 'send-message', data: { clientId, body, idempotencyKey } }), [clientId]);
  const markRead = useCallback(() => portalPost('/api/client-portal/manage', { operation: 'mark-read', data: { clientId } }), [clientId]);
  const back = <BackLink href={clientThreadsHref}>Clientes</BackLink>;
  if (!client) return <CanvasPage className="gap-5 md:gap-5">{back}
    {detail.error ? <p role="alert" className="text-[13.5px] text-destructive">{queryErrorMessage(detail.error, 'Não foi possível abrir a conversa.')}</p>
      : <p role="status" className="text-[13.5px] text-muted-foreground">Abrindo conversa…</p>}
  </CanvasPage>;
  // The page is as tall as the canvas, so the messages scroll and the field stays at the bottom.
  return <section aria-label={`Conversa com ${client.name}`} className="messaging-workspace flex min-h-0 min-w-0 flex-1 flex-col"><div className="mx-auto flex min-h-0 w-full max-w-[860px] flex-1 flex-col gap-4 px-5 pt-6 pb-5 md:px-10 md:pt-8">
    <div className="flex shrink-0 flex-col gap-2">
      {back}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={cn(viewTitle, 'min-w-0 break-words md:text-[30px]')}>{client.name}</h1>
        <Button asChild variant="outline"><Link href={`/app/office/clients/${encodeURIComponent(clientId)}`}>Abrir cliente</Link></Button>
      </div>
    </div>
    <div className="min-h-0 flex-1"><Thread fill mine="office" otherName={client.name} load={load} url={`${base}/messages`} send={send} markRead={markRead} /></div>
  </div></section>;
}
