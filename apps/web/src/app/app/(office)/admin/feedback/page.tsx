import { notFound } from 'next/navigation';
import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { requirePlatformPage } from '@/lib/platform';
import { platformTickets } from '@/lib/feedback-tickets';
import {
  kindLabels, moduleLabels, priorityLabels, statusLabels, ticketKinds, ticketModules, ticketPriorities, ticketStatuses, type TicketPriority, type TicketStatus,
} from '@/lib/feedback-tickets-contract';
import { DataTable, StatusText, type StatusTone } from '@/components/canvas/canvas-controls';
import { AdminBar, AdminBlock, AdminGrid, AdminPages, AdminPanel, AdminStat, AdminStats } from '@/components/admin/admin-blocks';
import { AdminFilterChip, AdminFilterMenu, AdminSearchInput } from '@/components/admin/admin-filters';
import { adminHref } from '@/components/admin/admin-href';
import { AdminMeta } from '@/components/admin/admin-meta';

export const metadata = { title: 'Suporte · Administração' };

const PAGE_SIZE = 50;
const priorityTones: Record<TicketPriority, StatusTone> = { p0: 'danger', p1: 'warning', p2: 'muted', p3: 'muted' };
const statusTones: Record<TicketStatus, StatusTone> = { new: 'warning', in_progress: 'muted', resolved: 'success', dismissed: 'muted' };
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';
const count = (value: number) => value.toLocaleString('pt-BR');

type Choice = { value: string; label: string };
const choices = <T extends string>(values: readonly T[], labels: Record<T, string>): Choice[] => values.map(value => ({ value, label: labels[value] }));

async function PlatformFeedbackPage({ searchParams }: PageProps<'/app/admin/feedback'>) {
  const context = await requirePlatformPage();
  if (!context) notFound();
  const params = await searchParams;
  const filters = {
    status: one(params.status),
    kind: one(params.kind),
    module: one(params.module),
    priority: one(params.priority),
    officeId: one(params.officeId),
    review: one(params.review),
    query: one(params.q).slice(0, 120),
    page: Number(one(params.page)) || 0,
  };
  const data = await platformTickets(context.user.id, filters, context.db);
  const current = {
    status: filters.status || undefined,
    kind: filters.kind || undefined,
    module: filters.module || undefined,
    priority: filters.priority || undefined,
    officeId: filters.officeId || undefined,
    review: filters.review || undefined,
    q: filters.query || undefined,
  };
  const href = (patch: Record<string, string | number | undefined>) => adminHref('/app/admin/feedback', { ...current, page: undefined, ...patch });

  const menu = (key: 'status' | 'kind' | 'module' | 'priority' | 'officeId', name: string, options: Choice[], defaultValue = '') => {
    const selected = options.find(option => option.value === filters[key]) ?? options[0];
    return <AdminFilterMenu key={key} label={selected.value === defaultValue ? name : `${name}: ${selected.label}`} active={selected.value !== defaultValue}
      options={options.map(option => ({ label: option.label, href: href({ [key]: option.value || undefined }), selected: option === selected }))} />;
  };

  const pages = Math.ceil(data.total / PAGE_SIZE);
  const hasFilters = Boolean(filters.status || filters.kind || filters.module || filters.priority || filters.officeId || filters.review || filters.query);

  return <>
    <AdminMeta title="Suporte" />
    <AdminGrid>
      <AdminPanel label="Resumo de tickets">
        <AdminStats>
          <AdminStat label="Novos" value={count(data.counts.new)} tone={data.counts.new > 0 ? 'warning' : undefined} />
          <AdminStat label="Em andamento" value={count(data.counts.in_progress)} />
          <AdminStat label="P0 em aberto" value={count(data.p0Open)} tone={data.p0Open > 0 ? 'danger' : undefined}
            detail={data.securityOpen > 0 ? `${count(data.securityOpen)} com alerta de segurança` : undefined} />
          <AdminStat label="Resolvidos" value={count(data.counts.resolved)} tone={data.counts.resolved > 0 ? 'success' : undefined} />
        </AdminStats>
      </AdminPanel>

      <AdminBlock label="Tickets">
        <AdminBar label="Filtrar tickets" actions={
          <AdminSearchInput basePath="/app/admin/feedback" params={current} initialValue={filters.query} label="Procurar relato, #número ou cliente" />
        }>
          {menu('status', 'Situação', [{ value: '', label: 'Abertos' }, ...choices(ticketStatuses, statusLabels), { value: 'all', label: 'Todos' }], '')}
          {menu('priority', 'Prioridade', [{ value: '', label: 'Todas as prioridades' }, ...choices(ticketPriorities, priorityLabels)])}
          {menu('kind', 'Tipo', [{ value: '', label: 'Todos os tipos' }, ...choices(ticketKinds, kindLabels)])}
          {menu('module', 'Módulo', [{ value: '', label: 'Todos os módulos' }, ...choices(ticketModules, moduleLabels)])}
          {menu('officeId', 'Cliente', [{ value: '', label: 'Todos os clientes' }, ...data.offices.map(office => ({ value: office.id, label: office.name }))])}
          <AdminFilterChip pressed={filters.review === '1'} href={href({ review: filters.review === '1' ? undefined : '1' })}>A revisar</AdminFilterChip>
        </AdminBar>
        <DataTable label="Tickets de suporte" tall rows={data.tickets} rowKey={ticket => ticket.id} rowHref={ticket => `/app/admin/feedback/${ticket.id}`}
          empty={hasFilters ? 'Nenhum ticket encontrado com esses filtros.' : 'Nenhum ticket aberto.'} columns={[
            { header: 'Número', width: '56px', cell: ticket => `#${ticket.number}` },
            { header: 'Prioridade', width: '92px', cell: ticket => <StatusText tone={priorityTones[ticket.priority]}>{priorityLabels[ticket.priority]}</StatusText> },
            { header: 'Relato', width: 'minmax(0, 1fr)', cell: ticket => ticket.excerpt, sub: ticket => [
              ticket.officeName, ticket.userName ?? 'Usuário removido', dateFormat.format(new Date(ticket.createdAt)),
              ticket.securityFlag && 'Possível incidente de segurança', ticket.personalDataFlag && 'Contém dados pessoais',
              ticket.classificationStatus === 'pending' || ticket.classificationStatus === 'running' ? 'Classificando' : ticket.needsReview && 'Revisar classificação',
            ].filter(Boolean).join(' · ') },
            { header: 'Tipo', width: '96px', cell: ticket => ticket.kind ? kindLabels[ticket.kind] : 'A classificar' },
            { header: 'Módulo', width: '132px', cell: ticket => ticket.module ? moduleLabels[ticket.module] : 'A classificar' },
            { header: 'Situação', width: '96px', cell: ticket => <StatusText tone={statusTones[ticket.status]}>{statusLabels[ticket.status]}</StatusText> },
          ]} />
        {pages > 1 && <AdminPages label="Páginas de tickets" page={data.page + 1} pages={pages} summary={`${count(data.total)} tickets`}
          href={page => href({ page: page > 1 ? page - 1 : undefined })} />}
      </AdminBlock>
    </AdminGrid>
  </>;
}

export default officePage('/app/admin/feedback', PlatformFeedbackPage, AdminCanvas);
