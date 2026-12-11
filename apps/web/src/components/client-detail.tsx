'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from '@/components/lume/canvas-navigation';
import { sectionTab, sectionTabRow } from './section-tabs';
import { ClientHonorarios } from './honorarios/client-tab';
import dynamic from 'next/dynamic';
import { ChatCircleIcon, PlusIcon } from '@/components/ui/icons';
import { MoreButton } from '@/components/ui/more-button';
import { folderStatus } from '@/components/drive/drive-model';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { DriveListing } from '@/lib/drive';
import { StatusText, textAction } from '@/components/canvas/canvas-controls';
import { CanvasHeader, CanvasPage, CanvasSection, CanvasSectionLink, viewTitle } from '@/components/canvas/canvas-page';
import { CanvasMeta } from '@/components/shell/shell-context';
import { capabilityQuery, invalidateWorkspaceData, queryErrorMessage, useCapabilityQuery, useWorkspaceQuery, WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { cn } from '@/lib/utils';
import { localDate } from '@/lib/calendar-days';
import { legalAreaLabels, type CrmClient } from '@/lib/capabilities/agenda';
import { Button } from './ui/button';
import { BreakableEmail } from './breakable-email';
import { PortalManager } from './client-portal/manager';
import { BackLink } from './agenda-detail';
import { AgendaRow, EmptyRows, RowsLoading, stageLabels } from './agenda-rows';
import { calendarHref, clientHref, newEnvelopeHref, officeHref } from '@/lib/office-routes';
import { clientThreadHref } from '@/components/messaging/client-threads';

const AgendaEditor = dynamic(() => import('./agenda-forms').then(module => module.AgendaEditor));

const PAGE = 20;
const linkClass = 'underline decoration-border-strong underline-offset-4 hover:decoration-current';
const andList = new Intl.ListFormat('pt-BR', { type: 'conjunction' });

function address(client: CrmClient) {
  const place = [[client.city, client.state].filter(Boolean).join('/'), client.postalCode && `CEP ${client.postalCode}`].filter(Boolean).join(' · ');
  if (!client.addressLine && !place) return 'Não informado';
  return <>{client.addressLine && <span className="block">{client.addressLine}</span>}{place && <span className="block">{place}</span>}</>;
}

/** The client page's tabs; `?tab=honorarios` opens Honorários, anything else the overview. */
type ClientTab = 'overview' | 'portal' | 'honorarios';
const clientTabs: [ClientTab, string][] = [['overview', 'Visão geral'], ['portal', 'Portal do cliente'], ['honorarios', 'Honorários']];
// An address that names a part of the portal (`?portal=documentos`, from a case or a notification) opens the portal's tab.
const clientTabOf = (tab: string | null, portal: string | null): ClientTab => tab === 'honorarios' ? 'honorarios' : tab === 'portal' || portal ? 'portal' : 'overview';

/**
 * A client as a page of the canvas, in three tabs: Visão geral (cases, tasks and meetings in the
 * main column; contact and notes beside them), Portal do cliente (access, documents and requests)
 * and Honorários (how the client stands financially).
 */
export function ClientDetail({ clientId }: { clientId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const linkedTab = clientTabOf(params.get('tab'), params.get('portal'));
  const [tab, setTab] = useState<ClientTab>(linkedTab);
  const [tabSource, setTabSource] = useState(linkedTab);
  if (tabSource !== linkedTab) { setTabSource(linkedTab); setTab(linkedTab); }
  function show(next: ClientTab) {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === 'overview') url.searchParams.delete('tab'); else url.searchParams.set('tab', next);
    if (next !== 'portal') url.searchParams.delete('portal');
    window.history.replaceState(null, '', url);
  }
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState(false);
  const queryClient = useQueryClient();
  const detail = useQuery({
    ...capabilityQuery('k5_crm_get_client', { clientId }),
    // A client opened from the list shows at once with its row, then refreshes.
    placeholderData: () => {
      for (const [, list] of queryClient.getQueriesData<{ clients?: CrmClient[] }>({ queryKey: [...WORKSPACE_KEY, 'agenda-list'] })) {
        const client = list?.clients?.find(item => item.id === clientId);
        if (client) return { client };
      }
      return undefined;
    },
  });
  const vault = useCapabilityQuery('k5_vault_list_cases', {});
  const driveCases = useWorkspaceQuery<DriveListing>(['client-drive-cases'], '/api/drive?tab=casos');
  const agenda = useCapabilityQuery('k5_agenda_list_activities', { clientId, limit: PAGE, offset });
  const client = detail.data?.client ?? null;
  const cases = vault.data?.cases ?? [];
  const activities = agenda.data?.activities ?? [];
  const total = agenda.data?.total ?? 0;
  const loading = !agenda.data;
  const error = (!client && detail.error) || (!vault.data && vault.error) || (!agenda.data && agenda.error);
  const failure = error ? queryErrorMessage(error, 'Não foi possível carregar o cliente.') : '';

  const back = <BackLink href={officeHref('clients')}>Clientes</BackLink>;
  if (failure) return <CanvasPage className="gap-5 md:gap-5">{back}<CanvasHeader title="Cliente indisponível" />
    <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">{failure}</p><Button variant="outline" onClick={invalidateWorkspaceData}>Tentar novamente</Button></div></CanvasPage>;
  if (!client) return <CanvasPage className="gap-5 md:gap-5">{back}<RowsLoading label="Carregando cliente" /></CanvasPage>;

  const today = localDate(new Date());
  const areas = client.legalAreas.map(area => legalAreaLabels[area]);
  const place = address(client);
  const facts: [string, React.ReactNode][] = [
    ['E-mail', client.email ? <a className={linkClass} href={`mailto:${client.email}`}><BreakableEmail email={client.email} /></a> : null],
    ['Telefone', client.phone ? <a className={linkClass} href={`tel:${client.phone.replace(/[^+\d]/g, '')}`}>{client.phone}</a> : null],
    [client.document && client.document.length > 14 ? 'CNPJ' : 'CPF', client.document ? <span className="tabular-nums">{client.document}</span> : null],
    ['Endereço', place === 'Não informado' ? null : place],
    ['Áreas', areas.length ? andList.format(areas) : null],
  ];
  const onlyCase = client.caseIds.length === 1 ? client.caseIds[0] : null;
  return <CanvasPage width="wide" className="gap-8 md:gap-8">
    <CanvasMeta title={client.name} subject={{ kind: 'module', slug: 'office', title: client.name }} />
    <div className="flex flex-col gap-3">
      {back}
      <div className="flex items-start gap-1">
        <h1 className={cn(viewTitle, 'min-w-0 break-words')}>{client.name}</h1>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild><MoreButton label="Mais ações do cliente" className="mt-0.5 md:mt-1.5" /></DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => setEditing(true)}>Editar cliente</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
    <div className="-mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <StatusText tone={client.stage === 'active' ? 'success' : client.stage === 'prospect' ? 'warning' : 'muted'} className="text-[14px]">{stageLabels[client.stage]}</StatusText>
      <div className="flex flex-wrap gap-2">
        <Button asChild><Link href={newEnvelopeHref(clientId, onlyCase ? { caso: onlyCase } : {})}>Pedir assinatura</Link></Button>
        <Button asChild variant="outline"><Link href={`${clientHref(clientId)}?portal=pendencias&arquivo=1`}>Pedir documento</Link></Button>
        <Button asChild variant="outline"><Link href={clientThreadHref(clientId)}><ChatCircleIcon aria-hidden="true" />Mensagens</Link></Button>
      </div>
    </div>
    <div role="group" aria-label="Seção do cliente" className={cn(sectionTabRow, '-mb-2 md:-mb-4')}>
      {clientTabs.map(([value, label]) => <button key={value} type="button" className={sectionTab(tab === value)} aria-pressed={tab === value} onClick={() => show(value)}>{label}</button>)}
    </div>
    {tab === 'honorarios' ? <ClientHonorarios key={clientId} clientId={clientId} /> : tab === 'portal' ? <PortalManager clientId={clientId} clientName={client.name} clientPhone={client.phone ?? ''} initialEmail={client.email ?? ''}
      cases={client.caseIds.map(id => ({ id, name: driveCases.data?.folders.find(item => item.id === id)?.name ?? cases.find(item => item.id === id)?.name ?? 'Caso sem nome' }))} />
    : <div className="grid min-w-0 gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_300px]">
    <div className="flex min-w-0 flex-col gap-10">
    <CanvasSection title="Casos">
      {client.caseIds.length ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{client.caseIds.map(id => {
        const folder = driveCases.data?.folders.find(item => item.id === id);
        const status = folder ? folderStatus(folder, today) : null;
        return <Link key={id} href={folder?.href ?? `/app/vault/cases/${encodeURIComponent(id)}`} className="flex min-h-[68px] min-w-0 flex-col justify-center rounded-lg bg-canvas px-4 py-3 outline-none transition-colors duration-150 ease-(--ease) hover:bg-selected focus-visible:ring-2 focus-visible:ring-ring">
          <span className="truncate text-[15px] font-medium">{folder?.name ?? cases.find(item => item.id === id)?.name ?? 'Abrir caso'}</span>
          {status && <StatusText tone={status.tone} className="truncate text-[13px]">{status.text}</StatusText>}
        </Link>;
      })}</div>
        : <EmptyRows>Nenhum caso deste cliente.</EmptyRows>}
    </CanvasSection>
    <CanvasSection title={'Tarefas e reuniões'}
      action={<CanvasSectionLink href={calendarHref('calendar', { clientId })}>Ver na Agenda</CanvasSectionLink>}>
      <div aria-busy={loading || agenda.isFetching} className="flex flex-col gap-0.5">
        {loading ? <RowsLoading label="Carregando atividades" rows={2} /> : activities.length
          ? activities.map(activity => <AgendaRow key={activity.id} activity={activity} today={today} names={{ cases, clients: [], members: [] }}
            onOpen={meeting => router.push(calendarHref('calendar', { clientId, activityId: meeting.id }))} />)
          : <EmptyRows>Nenhuma tarefa ou reunião deste cliente.</EmptyRows>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="outline" className="[&_svg]:size-3.5"><Link href={calendarHref('tasks', { clientId, action: 'new' })}><PlusIcon aria-hidden="true" />Nova tarefa</Link></Button>
        {total > PAGE && <div className="flex items-center gap-1"><span className="mr-2 text-[13px] text-muted-foreground tabular-nums">{offset + 1}–{Math.min(offset + PAGE, total)} de {total}</span><Button variant="outline" disabled={!offset} onClick={() => setOffset(value => value - PAGE)}>Anterior</Button><Button variant="outline" disabled={offset + PAGE >= total} onClick={() => setOffset(value => value + PAGE)}>Próxima</Button></div>}
      </div>
    </CanvasSection>
    </div>
    <aside aria-label="Dados do cliente" className="flex min-w-0 flex-col gap-8 lg:border-l lg:border-border lg:pl-8">
      <section aria-labelledby="client-contact" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="client-contact" className="font-heading text-[17px] tracking-[-0.01em]">Contato</h2>
          <button type="button" className={textAction} onClick={() => setEditing(true)}>Editar</button>
        </div>
        <dl className="flex flex-col">
          {facts.map(([label, value]) => <div key={label} className="flex flex-col gap-0.5 border-t border-border py-2.5 first:border-t-0 first:pt-0">
            <dt className="text-[12px] text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-[14px] break-words">{value ?? <span className="text-muted-foreground">Não informado</span>}</dd>
          </div>)}
        </dl>
      </section>
      <section aria-labelledby="client-notes" className="flex flex-col gap-3">
        <h2 id="client-notes" className="font-heading text-[17px] tracking-[-0.01em]">Observações</h2>
        {client.notes ? <p className="text-[14px] leading-relaxed break-words whitespace-pre-wrap text-muted-foreground">{client.notes}</p>
          : <Button variant="outline" className="self-start" onClick={() => setEditing(true)}>Adicionar observação</Button>}
      </section>
    </aside>
    </div>}
    {editing && <AgendaEditor mode="client" client={client} cases={cases} clients={[client]} members={[]} day={today} clientId={clientId} caseId="" timeZone={Intl.DateTimeFormat().resolvedOptions().timeZone}
      close={() => setEditing(false)} saved={() => setEditing(false)} />}
  </CanvasPage>;
}
